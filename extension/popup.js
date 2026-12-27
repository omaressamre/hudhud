import { platformReady, currentOs, installer, IS_FIREFOX } from './lib/platform.js';
import { initI18n, applyI18n, applyTheme, t, tn, fmtNum, getLang } from './lib/i18n.js';
import { CONFIG, openReleaseAsset, bugReportUrl } from './lib/config.js';
import { icon, iconEl, mascot } from './ui/icons.js';
import { friendlyError } from './lib/errors.js';
import { fmtSize, pickQuality, quickRange } from './lib/format.js';
export { fmtSize };

const $ = (s) => document.querySelector(s);
function el(tag, props = {}, children = []) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else if (k === 'html') n.innerHTML = v;
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) n.setAttribute(k, v === true ? '' : v);
  }
  for (const c of [].concat(children)) if (c != null && c !== false) n.append(c);
  return n;
}
const btn = (kind, label, onclick, extra = {}) => el('button', { class: `btn btn-${kind}`, onclick, ...extra }, [label]);

export function fmtDur(s) {
  if (!s) return '';
  s = Math.round(s);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(sec).padStart(2, '0');
}
async function send(msg) {
  const r = await chrome.runtime.sendMessage(msg);
  if (!r?.ok) throw new Error(r?.error || t('errGeneric'));
  return r.data;
}
const basename = (p) => String(p || '').split(/[\\/]/).pop();

let tabId = null;
let state = null;       // getState
let jobs = [];
let local = {};         // stats, helperUpdate, dismissed
const names = new Map();     // edited file names
const picked = new Map();    // chosen quality per item
const openOpts = new Set();  // items with options expanded
const thumbAsked = new Set();
const probeAsked = new Set();
let scanning = false, scanError = '';
let playlistChecked = new Map();
const keys = {};

const hasNative = () => !!state?.engines.some((e) => e.id === 'native' && e.available);
const OS_LABEL = { win: 'Windows', mac: 'macOS', linux: 'Linux' };
let osPick = null;

// ───────── banners: support, update, helper ─────────
function renderBanners() {
  const out = [];
  const st = local.stats || {};
  const doneCount = st.completed || 0;
  const nextAt = st.nextSupportAt || CONFIG.supportAfter;
  if (doneCount >= nextAt) {
    out.push(banner('support', 'heart', tn('supportTitle', doneCount), t('supportBody'),
      btn('primary', t('support'), () => openSupport()),
      () => chrome.storage.local.set({ stats: { ...st, nextSupportAt: doneCount + 50 } })));
  }
  if (justUpdated) out.push(banner('info', 'check', t(justUpdatedHelper ? 'helperUpdatedTo' : 'updatedTo', justUpdated), null, whatsNew(justUpdatedNotes), () => { justUpdated = ''; renderBanners(); }));
  const up = local.helperUpdate;
  if (up && up.latest && !up.managed && !managedChecked) {
    managedChecked = true;
    send({ type: 'refreshManaged' }).catch(() => {});
  }
  // No update yet, but Chrome loads Hudhud from another folder than the installer's: say so now,
  // so the next update is one click (dismissible).
  if (!(up && up.latest) && install && !install.managed && install.extDir && !local.dismissedMove) {
    out.push(banner('info', 'refresh', t('moveTitle'), t('moveBody'),
      el('div', { class: 'copy-row' }, [el('bdi', { class: 'path', text: install.extDir }),
        btn('secondary', t('copyPath'), (e) => { navigator.clipboard.writeText(install.extDir); e.currentTarget.textContent = '✓'; })]),
      () => chrome.storage.local.set({ dismissedMove: true })));
  }
  if (up && up.latest && up.latest !== local.dismissedUpdate) {
    // installed with the installer, but Chrome loads the extension from another folder
    if (!up.managed && up.extDir) {
      out.push(banner('info', 'refresh', t('updateTitle', up.latest), t('updateMoveBody'),
        el('div', { class: 'copy-row' }, [el('bdi', { class: 'path', text: up.extDir }),
          btn('secondary', t('copyPath'), (e) => { navigator.clipboard.writeText(up.extDir); e.currentTarget.textContent = '✓'; })]),
        () => chrome.storage.local.set({ dismissedUpdate: up.latest })));
    } else {
    const action = up.managed
      ? btn('primary', updating ? t('updating') : t('updateNow'), (e) => runSelfUpdate(e.currentTarget), updating ? { class: 'btn btn-primary', disabled: true } : undefined)
      : btn('primary', t('updateCta'), () => openReleaseAsset(currentOs()));
    out.push(banner('info', 'refresh', t(up.helperOnly ? 'updateHelperTitle' : 'updateTitle', up.latest), t(up.managed ? 'updateBodyManaged' : 'updateBody'),
      el('div', { class: 'with-notes' }, [whatsNew(up.notes), action]),
      updating ? null : () => chrome.storage.local.set({ dismissedUpdate: up.latest })));
    }
  }
  const needHelper = state && !hasNative() && state.items.some((i) => i.kind === 'page' || (!i.engines.length && !i.drm));
  if (needHelper) out.push(helperBanner());
  const k = JSON.stringify([doneCount, nextAt, up, updating, justUpdated, install, local.dismissedMove, local.dismissedUpdate, needHelper, osPick, state?.items.find((i) => i.kind === 'page')?.site]);
  if (k === keys.banners) return;
  keys.banners = k;
  $('#banners').replaceChildren(...out);
}
/** "What's new" points from the release notes (Arabic UI → Arabic, otherwise English) + a link */
function whatsNew(notes) {
  const list = notes ? (getLang() === 'ar' ? notes.ar : notes.en) || [] : [];
  if (!list.length) return null;
  return el('div', { class: 'notes' }, [
    el('b', { text: t('whatsNew') }),
    el('ul', {}, list.map((n) => el('li', { text: n, dir: 'auto' }))),
    notes.url ? el('a', { href: notes.url, target: '_blank', rel: 'noopener', text: t('releaseNotes') }) : null,
  ]);
}
function banner(kind, ic, title, body, action, onClose) {
  return el('div', { class: `banner ${kind}` }, [
    el('span', { class: 'ic', html: icon(ic) }),
    el('div', { class: 'txt' }, [el('b', { text: title }), body ? el('p', { text: body }) : null, action]),
    onClose ? el('button', { class: 'close', title: t('dismiss'), html: icon('x'), onclick: onClose }) : null,
  ]);
}
function helperBanner() {
  const page = state.items.find((i) => i.kind === 'page');
  const os = osPick || currentOs();
  const wrap = el('div', { class: 'list' });
  wrap.append(el('div', { class: 'block helper' }, [
    mascot('sleepy', 84),
    el('h3', { text: page ? t('helperTitle', page.site || 'YouTube') : t('helperHeroTitle') }),
    el('p', { text: t('helperHeroBody') }),
  ]));
  const cap = (ic, txt) => el('div', { class: 'cap' }, [iconEl(ic), el('span', { text: txt })]);
  wrap.append(el('div', { class: 'compare' }, [
    el('div', {}, [el('small', { text: t('helperNow') }), cap('check', t('capDirect')), cap('check', t('capHls'))]),
    el('div', { class: 'on' }, [el('small', { text: t('helperWith') }), cap('plus', t('capSites')), cap('plus', t('capMp3')), cap('plus', t('capHd'))]),
  ]));
  const picker = el('div', { class: 'os' });
  for (const id of ['win', 'mac', 'linux']) {
    picker.append(el('button', { class: id === os ? 'on' : '', onclick: () => { osPick = id; renderBanners(); } }, [
      iconEl(id), OS_LABEL[id], el('small', { text: id === currentOs() ? t('yourSystem') : '' }),
    ]));
  }
  wrap.append(picker);
  wrap.append(btn('primary', t('helperDownload', OS_LABEL[os]), () => openReleaseAsset(os), { class: 'btn btn-primary wide' }));
  const file = os === 'mac' ? 'install.command' : os === 'win' ? 'install.bat' : 'install.sh';
  wrap.append(el('p', { class: 'hint', text: t('helperHint', file) }));
  return wrap;
}
let updating = false;
let justUpdated = '';
let justUpdatedNotes = null;
let managedChecked = false;
let install = null; // { managed, extDir } from the background, once per popup
send({ type: 'installStatus' }).then((s) => { install = s; renderBanners(); }).catch(() => {});
let justUpdatedHelper = false;
async function runSelfUpdate() {
  updating = true; renderBanners();
  try {
    const res = await send({ type: 'selfUpdate' });
    // Chrome: the extension reloads itself in a moment, which closes this popup.
    // Firefox: only the helper was replaced; show the result here.
    if (res?.helperOnly) { updating = false; justUpdated = res.version; justUpdatedHelper = true; justUpdatedNotes = local.helperUpdate?.notes || null; renderBanners(); }
  } catch (e) {
    updating = false; renderBanners();
    flash(t('updateFailed', e.message), true);
  }
}
function openSupport() { chrome.tabs.create({ url: chrome.runtime.getURL('options.html#about') }); }

// ───────── outcome block: done / error (last finished job, when nothing is running) ─────────
function renderOutcome() {
  const running = jobs.some((j) => j.state === 'in_progress');
  const last = jobs.filter((j) => j.endedAt).sort((a, b) => b.endedAt - a.endedAt)[0];
  const fresh = last && Date.now() - last.endedAt < 90_000 && !local.ackOutcome?.includes(last.jobId);
  let node = null;
  // a slim strip, so the videos stay at the top of the popup
  const ack = () => { local.ackOutcome = [...(local.ackOutcome || []), last.jobId].slice(-20); chrome.storage.local.set({ ackOutcome: local.ackOutcome }); keys.outcome = ''; renderOutcome(); renderEmpty(); };
  const close = () => el('button', { class: 'x', title: t('dismiss'), html: icon('x'), onclick: ack });
  if (!running && fresh && last.state === 'complete') {
    const n = jobs.filter((j) => j.state === 'complete' && Date.now() - j.endedAt < 90_000).length;
    // "everything is saved" only when nothing stopped in the same batch
    const failed = jobs.some((j) => j.state === 'interrupted' && j.error !== 'CANCELED' && Date.now() - (j.endedAt || 0) < 90_000);
    node = el('div', { class: 'strip done' }, [
      mascot('done', 34),
      el('div', { class: 'txt' }, [
        el('b', { text: failed ? t('doneSome') : n > 1 ? `${t('doneTitle')} · ${tn('filesN', n)}` : t('doneTitle') }),
        el('div', { class: 'acts' }, [el('button', { class: 'link', text: t('openDownloads'), onclick: () => send({ type: 'openFolder' }).catch(() => {}) })]),
      ]),
      close(),
    ]);
  } else if (!running && fresh && last.state === 'interrupted' && last.error !== 'CANCELED') {
    const acts = [];
    if (last.req) acts.push(el('button', { class: 'link', text: t('retry'), onclick: () => retry(last.jobId) }));
    if (last.req && last.engine === 'browser' && hasNative()) acts.push(el('button', { class: 'link', text: t('useHelper'), onclick: () => retry(last.jobId, 'native') }));
    acts.push(el('button', { class: 'link muted', text: t('reportProblem'), onclick: reportProblem }));
    node = el('div', { class: 'strip error' }, [
      mascot('error', 34),
      el('div', { class: 'txt' }, [el('b', { text: t('errorTitle') + '. ' }), el('span', { text: jobError(last), title: last.error || '' }), el('div', { class: 'acts' }, acts)]),
      close(),
    ]);
  }
  const k = node ? last.jobId + last.state + running : '';
  if (k === keys.outcome) return;
  keys.outcome = k;
  $('#outcome').replaceChildren(...(node ? [node] : []));
}
async function clearFinished() {
  await send({ type: 'clearJobs' }).catch(() => {});
  await loadJobs();
}
async function retry(jobId, engine) {
  try { await send({ type: 'retryJob', jobId, engine }); } catch (e) { flash(e.message, true); }
  await loadJobs();
}
/** copy the diagnostics (backup) and open a GitHub bug report with them filled in */
async function reportProblem() {
  let text = '';
  try { text = await send({ type: 'diagnostics' }); await navigator.clipboard.writeText(text); } catch {}
  chrome.tabs.create({ url: bugReportUrl(text) });
}
// play a finished file: Chrome opens browser downloads itself (needs a click), the helper opens the rest
function canPlay(j) {
  if (j.playlist || j.files > 1) return false;
  if (j.engine === 'browser' && j.downloadId != null && !IS_FIREFOX && chrome.downloads.open) return true;
  return !!j.file && hasNative();
}
function playJob(j) {
  if (j.engine === 'browser' && j.downloadId != null && !IS_FIREFOX && chrome.downloads.open) {
    try { chrome.downloads.open(j.downloadId); } catch (e) { flash(e.message, true); }
    return;
  }
  send({ type: 'openJob', jobId: j.jobId }).catch((e) => flash(e.message, true));
}
function jobError(j) {
  if (j.error === 'CANCELED') return t('jobCanceled');
  return friendlyError(j.error, t, installer());
}

// ───────── status line ─────────
function renderStatus() {
  const s = $('#status');
  if (!state) { s.hidden = true; return; }
  const page = state.items.find((i) => i.kind === 'page');
  const running = jobs.filter((j) => j.state === 'in_progress').length;
  let text = '', busy = false;
  if (scanning) { text = t('scanning'); busy = true; }
  else if (page) text = page.isPlaylist ? t('playlistOnly', fmtNum(page.playlistCount)) : (page.probed || !hasNative() ? t('pageReady', page.site || 'YouTube') : t('pageProbing', page.site || 'YouTube'));
  else if (state.items.length) text = tn('found', state.items.length);
  else if (running) { text = tn('running', running); busy = true; }
  s.hidden = !text;
  s.classList.toggle('busy', busy);
  s.querySelector('span').textContent = text;
}

// ───────── quality menu ─────────
let menuAnchor = null;
function openMenu(anchor, options, current, onPick) {
  const m = $('#menu');
  m.setAttribute('role', 'menu');
  m.replaceChildren(...options.map((o) => o === '-' ? el('hr', { role: 'separator' }) : el('button', { class: o.value === current ? 'on' : '', role: 'menuitemradio', 'aria-checked': String(o.value === current), onclick: () => { closeMenu(); onPick(o.value); } }, [
    el('span', { class: 'l' }, [o.value === current ? iconEl('check') : null, o.label]),
    el('span', { class: 'r', text: o.hint || '', dir: 'ltr' }),
  ])));
  m.hidden = false;
  menuAnchor = anchor;
  anchor.setAttribute('aria-expanded', 'true');
  const r = anchor.getBoundingClientRect();
  const h = m.offsetHeight, w = m.offsetWidth;
  const top = r.top - h - 6 > 8 ? r.top - h - 6 : Math.min(r.bottom + 6, innerHeight - h - 8);
  const rtl = document.dir === 'rtl';
  m.style.top = Math.max(8, top) + 'px';
  m.style.left = Math.max(8, Math.min(innerWidth - w - 8, rtl ? r.right - w : r.left)) + 'px';
  // keyboard: focus the current choice; arrows move, Escape closes and goes back to the button
  (m.querySelector('button.on') || m.querySelector('button'))?.focus();
  setTimeout(() => addEventListener('click', closeMenu, { once: true }), 0);
}
function closeMenu() {
  const m = $('#menu');
  if (m.hidden) return;
  m.hidden = true;
  if (menuAnchor) { menuAnchor.setAttribute('aria-expanded', 'false'); if (m.contains(document.activeElement)) menuAnchor.focus(); }
  menuAnchor = null;
}
$('#menu').addEventListener('keydown', (e) => {
  const items = [...$('#menu').querySelectorAll('button')];
  const i = items.indexOf(document.activeElement);
  if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); closeMenu(); }
  else if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length]?.focus(); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length]?.focus(); }
  else if (e.key === 'Home') { e.preventDefault(); items[0]?.focus(); }
  else if (e.key === 'End') { e.preventDefault(); items.at(-1)?.focus(); }
});

/** estimated file size for the quality menu: "≈ 52 MB" (approx) or "52 MB" (exact) */
export function sizeHint(bytes, approx = true) {
  const s = fmtSize(bytes);
  return s ? (approx ? '≈ ' : '') + s : '';
}
const maxHeight = (it) => Math.max(0, ...(it.variants || []).map((x) => x.height || 0).filter((h) => h <= 1080));
function pageOptions(it) {
  const a = it.audioSizes || {};
  const opts = (it.variants?.length ? it.variants : [{ height: 0, label: t('bestQuality') }])
    .map((v) => ({ value: 'v' + (v.height || 0), label: v.height ? `${v.height}p` + (v.height >= 2160 ? ' · 4K' : '') : t('bestQuality'), hint: sizeHint(v.size?.bytes, v.size?.approx), bytes: v.size?.bytes || 0 }));
  if (it.hasAudio !== false) opts.push('-', { value: 'mp3', label: t('audioMp3'), hint: sizeHint(a.mp3), bytes: a.mp3 || 0 }, { value: 'm4a', label: t('audioM4a'), hint: sizeHint(a.m4a, a.approx), bytes: a.m4a || 0 });
  // ready to send: an MP4 any phone plays, small enough for WhatsApp; or upright 9:16 for Reels / TikTok
  if (canExport(it)) opts.push('-', { value: 'x:whatsapp', label: t('exportWhatsapp'), hint: t('exportWhatsappHint') }, { value: 'x:reels', label: t('exportReels'), hint: '9:16' });
  return opts;
}

// ───────── subtitles on the page card ─────────
const subPick = new Map(); // item id → language code or 'none'
const langName = (code) => {
  const base = code.replace(/-orig$/, '');
  try { return new Intl.DisplayNames([document.documentElement.lang || 'en'], { type: 'language' }).of(base) || base; } catch { return base; }
};
function subChoice(it) {
  if (!subPick.has(it.id)) {
    // default: none, unless subtitles are on in the settings and one of those languages is here
    const want = state.settings.subs ? (state.settings.subLangs || 'ar,en').split(',') : [];
    const hit = (it.subs || []).find((x) => want.includes(x.lang.replace(/-orig$/, '')));
    subPick.set(it.id, hit ? hit.lang : 'none');
  }
  return { lang: subPick.get(it.id), mode: local.subMode || 'embed' };
}
function subsButton(it) {
  if (!it.subs?.length || !hasNative() || it.live) return null;
  const { lang, mode } = subChoice(it);
  const b = el('button', { class: 'qsel cc' + (lang !== 'none' ? ' on' : ''), title: t('subtitles'), 'aria-label': t('subtitles'), 'aria-haspopup': 'menu', 'aria-expanded': 'false', onclick: (e) => {
    e.stopPropagation();
    const modes = [['embed', t('subModeEmbed')], ['srt', t('subModeSrt')], ['burn', t('subModeBurn')]];
    openMenu(b, [
      { value: 'none', label: t('subsNone') },
      ...it.subs.map((x) => ({ value: x.lang, label: langName(x.lang), hint: x.auto ? t('subsAuto') : '' })),
      '-',
      ...modes.map(([v, l]) => ({ value: 'mode:' + v, label: l, hint: v === mode ? '✓' : '' })),
    ], lang, (v) => {
      if (v.startsWith('mode:')) { local.subMode = v.slice(5); chrome.storage.local.set({ subMode: local.subMode }); }
      else subPick.set(it.id, v);
      keys.page = ''; renderPage();
    });
  } }, ['CC', lang !== 'none' ? el('span', { class: 'qsize', text: langName(lang) }) : null]);
  return b;
}

// ───────── clip: download only a part of the video ─────────
const trimOpen = new Set();
const clips = new Map(); // page item id → { start, end } in seconds (0.1 s steps)
let trimDragging = false;
const r10 = (x) => Math.round(x * 10) / 10;
const clk = (s) => (s >= 0.5 ? fmtDur(s) : '0:00');
/** m:ss, with tenths when there are any (1:05.5) */
const clkT = (s) => { s = r10(Math.max(0, s)); const w = Math.floor(s), d = Math.round((s - w) * 10); return clk(w) + (d ? '.' + d : ''); };
/** "1:05", "1:05.5", "65", "١:٠٥" → seconds; NaN when it isn't a time */
const parseClock = (v) => {
  const txt = String(v).trim().replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/[٫,]/g, '.');
  if (!txt) return NaN;
  const p = txt.split(':');
  if (p.length > 3 || !p.every((x, i) => (i === p.length - 1 ? /^\d+(\.\d+)?$/ : /^\d+$/).test(x))) return NaN;
  return p.map(Number).reduce((acc, x) => acc * 60 + x, 0);
};
/** the page's own video (top frame); null when the page has no Hudhud script yet (opened before install/update) */
const pageVideo = (m) => chrome.tabs.sendMessage(tabId, { type: 'video', ...m }, { frameId: 0 }).catch(() => null);
const clipOf = (it) => (trimOpen.has(it.id) ? clips.get(it.id) : null);
const canExport = (it) => hasNative() && (state?.helperFeatures || []).includes('export') && it.probed && !it.live && !it.isPlaylist;
const canClip = (it) => hasNative() && (state?.helperFeatures || []).includes('clip') && it.probed && !it.live && !it.isPlaylist && it.duration > 2 && !playlistChecked.get(it.id);
// the page's video is this one: same YouTube id when there is one, and the same length
const samePageVideo = (it, r) => {
  if (!r?.ok || Math.abs((r.d || 0) - it.duration) > 1.5) return false;
  const want = ytId(it.url), have = ytId(r.href);
  return !want || want === have;
};
const ytId = (u) => { try { const x = new URL(u); return x.searchParams.get('v') || (/^\/shorts\/([\w-]+)/.exec(x.pathname) || [])[1] || ''; } catch { return ''; } };

let trimPort = null;
/** hold a line to the page while the panel is open: when the popup closes, the page puts its video back */
function armRestore() {
  if (trimPort) return;
  try {
    trimPort = chrome.tabs.connect(tabId, { name: 'hh-trim', frameId: 0 });
    trimPort.onDisconnect.addListener(() => { trimPort = null; });
    trimPort.postMessage({ arm: true });
  } catch { trimPort = null; }
}
function saveTrim(it) {
  const c = clips.get(it.id);
  try { chrome.storage.session.set({ ['trim:' + tabId]: c ? { id: it.id, url: it.url, start: c.start, end: c.end, open: trimOpen.has(it.id) } : null }); } catch {}
}
/** the clip picked before the popup was closed, for the same video */
async function loadTrim() {
  try {
    const saved = (await chrome.storage.session.get('trim:' + tabId))['trim:' + tabId];
    const it = state?.items.find((i) => i.kind === 'page');
    if (!saved || !it || saved.id !== it.id || saved.url !== it.url) return;
    clips.set(it.id, { start: saved.start, end: saved.end });
    if (saved.open) { trimOpen.add(it.id); armRestore(); }
    keys.page = ''; renderPage();
  } catch {}
}

async function openTrim(it) {
  const r = await pageVideo({ op: 'get' });
  const same = samePageVideo(it, r);
  armRestore(); // always: the page's video may only show up (or become this one) later
  if (!clips.has(it.id)) {
    const D = r10(it.duration);
    const start = Math.max(0, Math.min(same ? Math.floor(r.t * 10) / 10 : 0, D - 30));
    clips.set(it.id, { start, end: Math.min(D, start + 30) });
  }
  trimOpen.add(it.id);
  saveTrim(it);
  keys.page = ''; renderPage();
}
function closeTrim(it) {
  trimOpen.delete(it.id);
  // the page's video goes back to where the person left it
  if (trimPort) { try { trimPort.postMessage({ restore: true }); trimPort.disconnect(); } catch {} trimPort = null; }
  saveTrim(it);
  keys.page = ''; renderPage();
}

function trimPanel(it, fullBytes) {
  const D = r10(it.duration), c = clips.get(it.id);
  const pc = (x) => (x / D) * 100 + '%';
  const strip = el('div', { class: 'film', dir: 'ltr' });
  const fs = it.filmstrip;
  if (fs?.tiles?.length && fs.cols > 0 && fs.w > 0 && fs.h > 0) {
    // each tile shows one frame at its own shape (cropped at the sides), never stretched
    const H = 52, W = Math.round((H * fs.w) / fs.h);
    for (const tl of fs.tiles) {
      if (!/^https:\/\/[^"'()\s\\]+$/.test(tl.url)) continue;
      const rows = tl.rows || fs.rows;
      strip.append(el('span', { class: 'tile' }, [el('i', { style: `width:${W}px;margin-left:${-W / 2}px;background-image:url("${tl.url}");background-size:${fs.cols * W}px ${rows * H}px;background-position:${-tl.x * W}px ${-tl.y * H}px` })]));
    }
  }
  const dimL = el('i', { class: 'dim l' }), dimR = el('i', { class: 'dim r' }), sel = el('i', { class: 'sel' });
  const handle = (key, label) => el('b', { class: 'h', role: 'slider', tabindex: '0', 'aria-label': label,
    onkeydown: (e) => {
      const to = { ArrowLeft: c[key] - 1, ArrowDown: c[key] - 1, ArrowRight: c[key] + 1, ArrowUp: c[key] + 1, PageDown: c[key] - 10, PageUp: c[key] + 10, Home: 0, End: D }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      set(key, e.shiftKey && e.key.startsWith('Arrow') ? c[key] + (to - c[key]) * 10 : to);
    } });
  const hs = handle('start', t('trimStart')), he = handle('end', t('trimEnd'));
  const head = el('i', { class: 'head', hidden: true });
  strip.append(dimL, dimR, sel, hs, he, head);
  const nowTick = el('span', { class: 'now' });
  const ticks = el('div', { class: 'ticks' }, [el('span', { text: '0:00' }), nowTick, el('span', { text: clk(D) })]);

  // what the preview can do: 'ok' · 'reload' (no Hudhud script in the page yet) · 'none' (no video in the page) · 'other' (another video is playing, an ad…) · 'blocked'
  let pv = null;
  function set(key, v) {
    v = r10(v);
    if (!Number.isFinite(v)) return update();
    if (key === 'start') {
      // a start typed past the end moves the end along (keeping the clip's length), rather than refusing it
      const len = c.end - c.start;
      c.start = Math.max(0, Math.min(v, r10(D - 1)));
      if (c.end <= c.start) c.end = Math.min(D, r10(c.start + Math.max(1, len)));
    } else c.end = Math.min(D, Math.max(v, r10(c.start + 1)));
    update();
  }

  const field = (key, label) => {
    const inp = el('input', { class: 'tval', dir: 'ltr', inputmode: 'decimal', 'aria-label': label });
    inp.addEventListener('change', () => set(key, parseClock(inp.value)));
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') inp.blur(); });
    const step = (d) => el('button', { class: 'step', type: 'button', 'aria-label': d < 0 ? t('trimLess') : t('trimMore'), text: d < 0 ? '−' : '+', onclick: () => set(key, c[key] + d) });
    return { inp, box: el('label', { class: 'tfield' }, [el('span', { text: label }), el('span', { class: 'tbox' }, [step(-1), inp, step(1)])]) };
  };
  const fS = field('start', t('trimStart')), fE = field('end', t('trimEnd'));

  let blockedUntil = 0; // "the browser blocked playback" stays up long enough to read and act on
  const look = (r) => {
    if (r?.blocked) blockedUntil = Date.now() + 8000;
    pv = r == null ? 'reload' : !r.ok ? 'none' : samePageVideo(it, r) ? (Date.now() < blockedUntil ? 'blocked' : 'ok') : 'other';
    return pv === 'ok' || pv === 'blocked';
  };
  const fromPage = async (fn) => { const r = await pageVideo({ op: 'get' }); if (look(r)) fn(r.t); update(); };
  const mark = (key, label) => el('button', { class: 'mark', type: 'button', text: label, onclick: () => fromPage((x) => set(key, key === 'start' ? Math.floor(x * 10) / 10 : Math.ceil(x * 10) / 10)) });
  const chip = (n, label) => el('button', { class: 'chip', type: 'button', text: label, onclick: () => fromPage((x) => {
    const s0 = Math.max(0, Math.min(Math.floor(x * 10) / 10, D - n));
    c.start = s0; c.end = Math.min(D, r10(s0 + n)); update();
  }) });
  const play = async (from, to) => { blockedUntil = 0; look(await pageVideo({ op: 'play', from, to })); update(); };
  const pvRow = el('div', { class: 'prev' }, [
    el('button', { class: 'pbtn main', type: 'button', onclick: () => play(c.start, c.end) }, [iconEl('play'), t('trimPlay')]),
    el('button', { class: 'pbtn', type: 'button', onclick: () => play(c.start, Math.min(c.end, c.start + 2)) }, [t('trimPlayStart')]),
    el('button', { class: 'pbtn', type: 'button', onclick: () => play(Math.max(c.start, c.end - 2), c.end) }, [t('trimPlayEnd')]),
  ]);
  const nopv = el('div', { class: 'nopv', role: 'status' });
  const sumL = el('b'), sumR = el('span', { class: 'det' });

  function update() {
    dimL.style.width = pc(c.start);
    dimR.style.left = pc(c.end);
    sel.style.left = pc(c.start); sel.style.width = pc(c.end - c.start);
    hs.style.left = `calc(${pc(c.start)} - 6px)`; he.style.left = `calc(${pc(c.end)} - 6px)`;
    for (const [h, v, lo, hi] of [[hs, c.start, 0, c.end - 1], [he, c.end, c.start + 1, D]]) {
      h.setAttribute('aria-valuenow', v); h.setAttribute('aria-valuetext', clkT(v)); h.setAttribute('aria-valuemin', r10(lo)); h.setAttribute('aria-valuemax', r10(hi));
    }
    if (document.activeElement !== fS.inp) fS.inp.value = clkT(c.start);
    if (document.activeElement !== fE.inp) fE.inp.value = clkT(c.end);
    const len = c.end - c.start;
    sumL.textContent = t('trimSummary', clkT(len));
    sumR.textContent = fullBytes > 0 ? '~' + fmtSize((fullBytes * len) / D) : '';
    pvRow.hidden = pv === 'reload' || pv === 'other' || pv === 'none';
    clearTimeout(update.save); update.save = setTimeout(() => saveTrim(it), 300);
    const msg = { reload: t('trimReload'), other: t('trimOtherVideo'), none: t('trimNoVideo'), blocked: t('trimBlocked') }[pv] || '';
    if (nopv.textContent !== msg) nopv.textContent = msg;
    nopv.hidden = !msg;
  }

  // dragging on the strip: the nearer handle follows the pointer, and only then does the page's video
  // move along to show that moment (put back where it was when the panel closes)
  let dragging = null, seekAt = 0, seekTimer = 0;
  const seek = (x, final) => {
    if (pv !== 'ok' && pv !== 'blocked') return;
    clearTimeout(seekTimer);
    const go = () => { seekAt = Date.now(); pageVideo({ op: 'seek', t: x, pause: true }); };
    if (final || Date.now() - seekAt > 120) go(); else seekTimer = setTimeout(go, 120);
  };
  const at = (e) => { const r = strip.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * D; };
  strip.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return; // a right or middle click doesn't move the handles
    const x = at(e);
    dragging = e.target === hs ? 'start' : e.target === he ? 'end' : Math.abs(x - c.start) <= Math.abs(x - c.end) ? 'start' : 'end';
    trimDragging = true;
    strip.setPointerCapture(e.pointerId);
    set(dragging, x); seek(c[dragging]);
  });
  strip.addEventListener('pointermove', (e) => { if (dragging) { set(dragging, at(e)); seek(c[dragging]); } });
  const stop = () => { if (dragging) seek(c[dragging], true); dragging = null; trimDragging = false; };
  strip.addEventListener('pointerup', stop); strip.addEventListener('pointercancel', stop);

  // where the page's video is now
  let shown = false;
  const poll = async () => {
    if (!strip.isConnected) { if (shown) clearInterval(timer); return; } // not on screen yet, or replaced
    shown = true;
    const r = await pageVideo({ op: 'get' });
    const ok = look(r);
    head.hidden = !ok;
    if (ok) { head.style.left = pc(Math.min(D, r.t)); nowTick.textContent = '▲ ' + clkT(r.t) + ' ' + t('trimNow'); } else nowTick.textContent = '';
    update();
  };
  const timer = setInterval(poll, 500);
  setTimeout(poll, 0);
  update();

  return el('div', { class: 'trimp' }, [
    el('div', { class: 'th' }, [el('span', {}, [iconEl('scissors'), t('trimClip')]), el('button', { class: 'link-btn', type: 'button', text: t('trimWhole'), onclick: () => closeTrim(it) })]),
    strip, ticks,
    el('div', { class: 'row2' }, [fS.box, fE.box]),
    el('div', { class: 'row2' }, [mark('start', t('trimMarkStart')), mark('end', t('trimMarkEnd'))]),
    el('div', { class: 'chips' }, [el('span', { text: t('trimFromNow') }), chip(15, t('trimSecs', '15')), chip(30, t('trimSecs', '30')), chip(60, t('trimMins', '1'))]),
    pvRow, nopv,
    el('div', { class: 'sum' }, [sumL, sumR]),
  ]);
}

const probeStarted = new Map(); // page item id → when the popup first saw it unprobed

// ───────── page card (YouTube & yt-dlp sites) ─────────
function renderPage() {
  if (trimDragging) { clearTimeout(renderPage.later); renderPage.later = setTimeout(renderPage, 250); return; }
  const it = state?.items.find((i) => i.kind === 'page');
  const k = it ? JSON.stringify([it.id, it.title, it.thumb, it.duration, it.variants?.length, it.variants?.[0]?.size, it.playlistCount, it.probed, it.probeError, hasNative(), picked.get(it.id), openOpts.has(it.id), playlistChecked.get(it.id), local.dismissedPlaylist?.includes(it.id), it.subs?.length, subPick.get(it.id), local.subMode, trimOpen.has(it?.id), canClip(it), Math.floor((Date.now() - (probeStarted.get(it?.id) || 0)) / 1000) < 13]) : '';
  if (k === keys.page) return;
  const box = $('#pageCard');
  if (busyIn(box)) { setTimeout(renderPage, 800); return; } // after they're done
  keys.page = k;
  if (!it) { box.replaceChildren(); return; }
  const out = [];
  if (it.playlistCount > 0 && !it.isPlaylist && !local.dismissedPlaylist?.includes(it.id)) {
    out.push(banner('info', 'info', t('playlistInfoTitle'), t('playlistInfoBody'), btn('secondary', t('gotIt'), () => dismissPlaylist(it.id))));
  }
  const opts = pageOptions(it);
  if (!picked.has(it.id) || !opts.some((o) => o.value === picked.get(it.id))) picked.set(it.id, pickQuality(opts, local.lastQuality));
  const cur = opts.find((o) => o.value === picked.get(it.id));
  // still fetching the qualities: say so, and hold the download a moment so it doesn't start in "best" by accident
  const waiting = hasNative() && !it.probed && !it.isPlaylist && Date.now() - (probeStarted.get(it.id) || Date.now()) < 12_000;
  if (waiting && !probeStarted.has(it.id)) probeStarted.set(it.id, Date.now());
  if (waiting) setTimeout(() => { keys.page = ''; renderPage(); }, 1000);
  const q = waiting ? el('button', { class: 'qsel loading', disabled: true }, [el('span', { class: 'spin' }), t('loadingQualities')]) : el('button', { class: 'qsel', 'aria-haspopup': 'menu', 'aria-expanded': 'false', onclick: (e) => { e.stopPropagation(); openMenu(q, opts, picked.get(it.id), (v) => { picked.set(it.id, v); local.lastQuality = v; chrome.storage.local.set({ lastQuality: v }); keys.page = ''; renderPage(); }); } }, [cur.label, cur.hint ? el('span', { class: 'qsize', text: cur.hint, dir: 'ltr' }) : null, iconEl('chevron')]);
  const name = el('input', { class: 'input name', placeholder: t('fileNameHint'), value: names.get(it.id) ?? '', title: t('fileName') });
  name.addEventListener('input', () => names.set(it.id, name.value));
  const note = el('div', { class: 'note' + (it.probeError ? ' err' : ''), text: it.probeError ? `${t('errQualities')}: ${it.probeError}` : it.live ? t('liveNote') : '' });
  const trim = !!clipOf(it) && canClip(it);
  const dlBtn = el('button', { class: 'btn btn-primary grow big', disabled: !hasNative() || waiting }, [iconEl('download'), trim ? t('downloadClip') : t('download')]);
  // resolves true when the download really started (Download all counts on it)
  const startPage = async () => {
    if (dlBtn.disabled) return null; // no helper, or already starting: not counted either way
    dlBtn.disabled = true;
    const v = picked.get(it.id);
    let ok = false;
    try {
      await send({
        type: 'downloadPage', tabId, url: it.url,
        baseName: name.value.trim(), title: it.title || '',
        expectBytes: (it.isPlaylist || playlistChecked.get(it.id)) ? 0 : Math.round((opts.find((o) => o.value === v)?.bytes || 0) * (trim ? (clipOf(it).end - clipOf(it).start) / it.duration : 1)),
        // ready to send: from at most 1080p, it's made smaller anyway
        height: v.startsWith('v') ? Number(v.slice(1)) : v.startsWith('x:') ? Math.min(1080, maxHeight(it) || 1080) : 0,
        ...(v.startsWith('x:') ? { exportAs: v.slice(2) } : {}),
        audioFormat: v === 'mp3' || v === 'm4a' ? v : '',
        playlist: it.isPlaylist || !!playlistChecked.get(it.id),
        ...(it.subs?.length && v.startsWith('v') && !trim ? { subLang: subChoice(it).lang, subMode: subChoice(it).mode } : {}),
        ...(trim ? { clip: { ...clipOf(it) } } : {}),
      });
      ok = true;
      flash(t('started'));
      loadJobs();
    } catch (e) { note.className = 'note err'; note.textContent = e.message; }
    setTimeout(() => { dlBtn.disabled = false; }, 1200);
    return ok;
  };
  dlBtn.addEventListener('click', () => { startPage(); });
  // one click: the same download as MP3 (the quality menu keeps M4A and the rest)
  const mp3 = it.hasAudio !== false && !it.live ? el('button', { class: 'qsel mp3', title: t('audioMp3'), disabled: !hasNative(), onclick: () => { const prev = picked.get(it.id); picked.set(it.id, 'mp3'); dlBtn.click(); picked.set(it.id, prev); } }, [iconEl('music'), 'MP3']) : null;
  const cover = el('div', { class: 'cover' + (it.short ? ' short' : '') }, [
    it.thumb ? el('img', { src: it.thumb, alt: '', referrerpolicy: 'no-referrer', onerror: (e) => e.target.remove() }) : null,
    it.duration ? el('span', { class: 'dur', text: fmtDur(it.duration) }) : null,
  ]);
  cardActs.set('page', {
    item: it, link: it.url,
    download: () => startPage(),
    audio: hasNative() && it.hasAudio !== false && !it.live ? (fmt) => { const prev = picked.get(it.id); picked.set(it.id, fmt); const r = startPage(); picked.set(it.id, prev); return r; } : null,
    rename: () => { openOpts.add(it.id); keys.page = ''; renderPage(); setTimeout(() => $('#pageCard input.name')?.focus(), 0); },
  });
  const scissors = canClip(it) ? el('button', { class: 'icon-btn' + (trim ? ' on' : ''), title: t('trimClip'), 'aria-label': t('trimClip'), 'aria-pressed': String(trim), html: icon('scissors'), onclick: () => (trim ? closeTrim(it) : openTrim(it)) }) : null;
  const card = el('div', { class: 'page' + (openOpts.has(it.id) ? ' open' : '') + (trim ? ' trim' : ''), 'data-card': 'page' }, [
    cover,
    el('div', { class: 'title', text: it.title || it.suggestedName || it.url }),
    el('div', { class: 'sub', text: [it.channel, it.site, it.short ? t('shorts') : ''].filter(Boolean).join(' · ') }),
    name,
    el('div', { class: 'acts' }, [q, mp3, trim ? null : subsButton(it), scissors, el('button', { class: 'icon-btn', title: t('more'), html: icon('more'), onclick: () => { openOpts.has(it.id) ? openOpts.delete(it.id) : openOpts.add(it.id); keys.page = ''; renderPage(); } })]),
    trim ? trimPanel(it, cur?.bytes || 0) : null,
    canClip(it) && !trim ? quickClipRow(it, () => picked.get(it.id), note) : null,
    dlBtn,
  ]);
  out.push(card);
  if (it.playlistCount > 0 && !it.isPlaylist) {
    const cb = el('input', { type: 'checkbox' });
    cb.checked = !!playlistChecked.get(it.id);
    cb.addEventListener('change', () => playlistChecked.set(it.id, cb.checked));
    out.push(el('div', { class: 'checkrow' }, [el('label', { class: 'check' }, [cb, t('playlistAll', fmtNum(it.playlistCount))])]));
  }
  out.push(note);
  box.replaceChildren(...out);
}
// ───────── quick clips: the last (or next) 15 / 30 / 60 s of the page's video, in one click ─────────
async function quickClip(it, mode, secs, quality, note) {
  const r = await pageVideo({ op: 'get' });
  if (!samePageVideo(it, r)) { flash(t(r?.ok ? 'trimOtherVideo' : 'trimNoVideo'), true); return false; }
  const clip = quickRange(mode, secs, r.t, it.duration);
  if (!clip) { flash(t(mode === 'next' ? 'quickAtEnd' : 'quickAtStart'), true); return false; }
  const v = quality || '';
  try {
    await send({
      type: 'downloadPage', tabId, url: it.url, baseName: '', title: it.title || '',
      height: v.startsWith('v') ? Number(v.slice(1)) : Math.min(1080, maxHeight(it) || 1080),
      ...(v.startsWith('x:') ? { exportAs: v.slice(2) } : {}),
      clip,
    });
    local.quickClip = { mode, secs };
    chrome.storage.local.set({ quickClip: local.quickClip });
    flash(t('quickStarted', quickLabel(Math.round(clip.end - clip.start))));
    loadJobs();
    return true;
  } catch (e) { if (note) { note.className = 'note err'; note.textContent = e.message; } return false; }
}
const quickLabel = (n) => n >= 60 && n % 60 === 0 ? tn('quickMin', n / 60) : tn('quickSec', n);
const quickShort = (n) => n >= 60 && n % 60 === 0 ? t('quickMinShort', n / 60) : t('quickSecShort', n);
function quickClipRow(it, quality, note) {
  const last = local.quickClip || { mode: 'last', secs: 30 };
  let mode = last.mode === 'next' ? 'next' : 'last';
  const durs = [15, 30, 60];
  const custom = Number(state.settings.quickClipCustom) || 0;
  if (custom > 0 && !durs.includes(custom)) durs.push(custom);
  const seg = (m, label) => el('button', { class: 'qc-mode' + (mode === m ? ' on' : ''), 'aria-pressed': String(mode === m), text: label,
    onclick: (e) => { mode = m; e.target.parentNode.querySelectorAll('.qc-mode').forEach((b) => { const on = b === e.target; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }); } });
  return el('div', { class: 'quick', role: 'group', 'aria-label': t('quickClip') }, [
    el('span', { class: 'qc-ico', html: icon('scissors'), title: t('quickClip') }),
    el('div', { class: 'qc-modes' }, [seg('last', t('quickLast')), seg('next', t('quickNext'))]),
    ...durs.map((n) => el('button', { class: 'qc-dur', text: quickShort(n), 'aria-label': quickLabel(n), title: t('quickClipTip'),
      onclick: async (e) => { const b = e.currentTarget; b.disabled = true; await quickClip(it, mode, n, quality(), note); setTimeout(() => { b.disabled = false; }, 1200); } })),
  ]);
}

async function dismissPlaylist(id) {
  const list = [...(local.dismissedPlaylist || []), id].slice(-50);
  await chrome.storage.local.set({ dismissedPlaylist: list });
  local.dismissedPlaylist = list;
  keys.page = '';
  renderPage();
}

// ───────── detected items ─────────
/** what the user cares about: quality · size (no stream types or hosts) */
function itemMeta(it) {
  const parts = [];
  if (it.live) parts.push(el('span', { class: 'chip live', text: t('live') }));
  if (it.audioOnly) parts.push(el('span', { text: t('audioOnly') }));
  const q = it.variants?.[0]?.label || (it.height ? it.height + 'p' : '');
  const size = !it.split ? fmtSize(it.size) : '';
  const txt = [q, size].filter(Boolean).join(' · '); // the length is already on the thumbnail
  if (txt) parts.push(el('bdi', { text: txt }));
  return parts;
}
/** the same video saved by the site in several sizes (e.g. 360.mp4, 720.mp4): one card with a quality choice */
export function groupItems(items) {
  const out = [], seen = new Map();
  for (const it of items) {
    const key = it.kind === 'direct' && !it.split && it.height && it.duration && (it.title || it.suggestedName)
      ? (it.title || it.suggestedName) + '|' + Math.round(it.duration) : null;
    const g = key && seen.get(key);
    if (g && !g.members.some((m) => m.height === it.height)) { g.members.push(it); continue; }
    const ng = { ...it, members: [it] };
    if (key) seen.set(key, ng);
    out.push(ng);
  }
  for (const g of out) g.members.sort((a, b) => (b.height || 0) - (a.height || 0));
  return out;
}
let othersOpen = false;
const enginePick = new Map(); // item id → the engine picked on its card (kept across redraws)
/** something is being typed or picked in this box: don't redraw it under the person's hands */
const busyIn = (box) => box.contains(document.activeElement) && document.activeElement.matches('input, select, textarea');

function renderItems() {
  const items = (state?.items || []).filter((i) => i.kind !== 'page');
  const k = JSON.stringify(items.map((i) => [i.id, i.variants?.length, i.size, i.thumb, i.title, i.engines, i.drm, i.height, i.duration, openOpts.has(i.id)])) + hasNative() + state?.settings.defaultEngine + othersOpen;
  if (k === keys.items) return;
  const box = $('#items');
  if (busyIn(box)) { setTimeout(renderItems, 800); return; } // after they're done
  keys.items = k;
  const nodes = [];
  const groups = groupItems(items);
  // on YouTube & co. the page's own video comes first; the rest wait behind one line
  if (groups.length && state.items.some((i) => i.kind === 'page')) {
    nodes.push(el('button', { class: 'others' + (othersOpen ? ' on' : ''), onclick: () => { othersOpen = !othersOpen; renderItems(); } }, [el('span', { text: t('otherVideos', fmtNum(groups.length)) }), iconEl('chevron')]));
    if (!othersOpen) { box.replaceChildren(...nodes); return; }
  }
  if (groups.length > 1) {
    // one line to take them all: as videos or as MP3
    const all = allTargets();
    nodes.push(el('div', { class: 'allrow' }, [
      el('span', { text: tn('videosFound', groups.length) }),
      all.audio ? el('button', { class: 'link-btn', text: t('allMp3'), onclick: () => downloadAll('mp3', false) }) : null,
      el('button', { class: 'link-btn', text: t('downloadAll'), onclick: () => downloadAll('', false) }),
    ]));
  }
  for (const g of groups) nodes.push(itemCard(g));
  box.replaceChildren(...nodes);
}

/** what "download all" takes: every video found (best quality of each), plus the page's own video */
function allTargets(withPage = true) {
  const groups = groupItems((state?.items || []).filter((i) => i.kind !== 'page' && !i.drm && !i.pending));
  const vids = groups.filter((g) => !g.live);
  const page = withPage ? cardActs.get('page') : null;
  return { vids, page, count: vids.length + (page ? 1 : 0), audio: hasNative() && vids.some((g) => g.engines.includes('native')) };
}
async function downloadAll(fmt = '', withPage = true) {
  const { vids, page, count } = allTargets(withPage);
  if (count > 8 && !confirm(t('confirmAll', fmtNum(count)))) return; // a page full of videos: ask once
  let n = 0, failed = 0;
  if (page && (fmt ? page.audio : page.download)) {
    const ok = await (fmt ? page.audio(fmt) : page.download());
    if (ok === true) n++; else if (ok === false) failed++;
  }
  for (const g of vids) {
    const it = g.members?.[0] || g;
    if (fmt && !(hasNative() && g.engines.includes('native') && g.hasAudio !== false)) continue;
    const def = state.settings.defaultEngine;
    try {
      await send({ type: 'download', tabId, itemId: it.id, baseName: names.get(g.id) || names.get(it.id) || g.suggestedName, engine: fmt ? 'native' : (enginePick.get(g.id) || (g.engines.includes(def) ? def : g.engines[0])), variant: 0, audioFormat: fmt });
      n++;
    } catch (e) { failed++; console.warn('[Hudhud] download all', e); }
  }
  const msg = n ? tn('startedN', n) + (failed ? ' · ' + t('someFailed', fmtNum(failed)) : '') : t('nothingToDownload');
  toast(msg, { kind: n && !failed ? 'ok' : 'err' });
  loadJobs();
}
function itemCard(it) {
  let host = '';
  try { host = new URL(it.url).hostname.replace(/^www\./, ''); } catch {}
  const thumb = el('div', { class: 'thumb' + (it.kind === 'hls' ? ' kind-hls' : it.split ? ' kind-split' : '') });
  if (it.thumb) {
    const img = el('img', { src: it.thumb, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' });
    img.addEventListener('error', () => img.remove());
    thumb.append(img);
  } else thumb.insertAdjacentHTML('beforeend', icon('play', 'ph'));
  if (it.live) thumb.append(el('span', { class: 'dur', text: '● ' + t('live') }));
  else if (it.duration) thumb.append(el('span', { class: 'dur', text: fmtDur(it.duration) }));

  const title = it.title || it.suggestedName || host;
  const merged = it.members?.length > 1;
  const note = el('div', { class: 'note' });
  let blocked = '';
  if (it.drm) blocked = t('drmBlocked');
  else if (!it.engines.length) blocked = t('errNeedsHelper', installer());
  if (blocked) { note.className = 'note err'; note.textContent = blocked; }

  // options: name, quality, engine
  const name = el('input', { class: 'input', value: names.get(it.id) ?? it.suggestedName, title: t('fileName') });
  name.addEventListener('input', () => names.set(it.id, name.value));
  let quality = null;
  let forceFmt = ''; // the MP3 button / right-click menu: this one download as audio
  // audio only (MP3/M4A) goes through the helper, for any video it can reach
  const canAudio = !blocked && !it.live && !it.audioOnly && it.engines.includes('native') && it.hasAudio !== false;
  if (merged || it.variants?.length > 1) {
    const vids = merged ? it.members.map((m, i) => el('option', { value: i, text: [m.height + 'p', fmtSize(m.size)].filter(Boolean).join(' · ') }))
      : it.variants?.length ? it.variants.map((v, i) => el('option', { value: i, text: v.label })) : [el('option', { value: 0, text: t('bestQuality') })];
    const aud = canAudio ? [el('option', { value: 'mp3', text: t('audioMp3') }), el('option', { value: 'm4a', text: t('audioM4a') })] : [];
    quality = el('select', { class: 'qsel', title: t('quality') }, [...vids, ...aud]);
    if (picked.has(it.id)) quality.value = picked.get(it.id);
    quality.addEventListener('change', () => { picked.set(it.id, quality.value); syncAudio(); });
  }
  let engine = null;
  if (it.engines.length > 1) {
    const want = enginePick.get(it.id) ?? state.settings.defaultEngine;
    engine = el('select', { class: 'select', title: t('engine') }, it.engines.map((e) => el('option', { value: e, text: t(e === 'native' ? 'helper' : 'browser'), selected: e === want })));
    engine.addEventListener('change', () => enginePick.set(it.id, engine.value));
  }
  const hint = () => {
    if (blocked) return;
    const eng = engine ? engine.value : it.engines[0];
    note.className = 'note';
    note.textContent = it.live ? t('liveNote') : eng === 'browser' && it.audio ? t('mergeNote') : eng === 'browser' && it.kind === 'hls' && !state.settings.hlsToMp4 ? t('tsNote') : '';
  };
  engine?.addEventListener('change', hint);
  const isAudio = () => !!forceFmt || (quality && (quality.value === 'mp3' || quality.value === 'm4a'));
  const audioFmt = () => forceFmt || quality.value;
  // audio only always uses the helper, so the engine choice doesn't apply
  function syncAudio() { if (engine) { engine.disabled = isAudio(); if (isAudio()) engine.value = 'native'; } hint(); }
  syncAudio();
  const copy = el('button', { class: 'icon-btn', title: t('copyLink'), html: icon('link') });
  copy.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(it.url); flash(t('copied')); } catch {}
  });

  const dl = el('button', { class: 'btn btn-primary grow', disabled: !!blocked }, [iconEl('download'), t('download')]);
  const mp3 = canAudio ? el('button', { class: 'qsel mp3', title: t('audioMp3'), onclick: () => { forceFmt = 'mp3'; dl.click(); forceFmt = ''; } }, [iconEl('music'), 'MP3']) : null;
  dl.addEventListener('click', async () => {
    dl.disabled = true;
    // merged card: the chosen quality is its own detected file
    const member = merged && quality && !isAudio() ? it.members[Number(quality.value)] : merged ? it.members[0] : it;
    try {
      await send({
        type: 'download', tabId, itemId: member.id,
        baseName: name.value.trim() || it.suggestedName,
        engine: isAudio() ? 'native' : engine ? engine.value : it.engines[0],
        variant: quality && !isAudio() && !merged ? Number(quality.value) : 0,
        audioFormat: isAudio() ? audioFmt() : '',
      });
      note.className = 'note ok';
      note.textContent = t('started');
      loadJobs();
    } catch (e) {
      note.className = 'note err';
      note.textContent = e.message;
    }
    setTimeout(() => { dl.disabled = !!blocked; }, 1200);
  });
  const card = el('div', { class: 'item' + (openOpts.has(it.id) ? ' open' : ''), 'data-card': it.id });
  cardActs.set(it.id, {
    item: it, link: it.url,
    download: blocked ? null : () => dl.click(),
    audio: canAudio ? (fmt) => { forceFmt = fmt; dl.click(); forceFmt = ''; } : null,
    rename: () => { card.classList.add('open'); openOpts.add(it.id); name.focus(); name.select(); },
  });
  const toggleOpts = () => {
    card.classList.toggle('open');
    const open = card.classList.contains('open');
    open ? openOpts.add(it.id) : openOpts.delete(it.id);
    info.setAttribute('aria-expanded', String(open));
  };
  // a button for the keyboard too: Enter or Space opens the card's options
  const info = el('div', { class: 'info', title: it.url, role: 'button', tabindex: '0', 'aria-expanded': String(openOpts.has(it.id)), onclick: toggleOpts,
    onkeydown: (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) { e.preventDefault(); toggleOpts(); } } }, [
    el('div', { class: 'title', text: title }),
    el('div', { class: 'meta' }, itemMeta(merged ? it.members[0] : it)),
  ]);
  card.append(
    el('div', { class: 'row' }, [thumb, info]),
    el('div', { class: 'acts' }, [quality, mp3, dl]),
    el('div', { class: 'opts' }, [name, engine, copy]),
    note,
  );
  return card;
}

// ───────── right-click menu ─────────
// what you right-click decides the options: a download, a video, or anywhere else
const cardActs = new Map();
const mi = (ic, label, run, extra = {}) => ({ ic, label, run, ...extra });
async function copyText(txt) {
  try { await navigator.clipboard.writeText(txt); flash(t('copied')); } catch (e) { flash(e.message, true); }
}
function jobMenu(j) {
  const src = j.pageUrl || j.url;
  const remove = mi('trash', t('removeFromList'), () => removeJobs([j], $(`.job[data-id="${j.jobId}"]`)), { danger: true });
  if (j.state === 'complete') return [
    canPlay(j) ? mi('play', t('openFile'), () => playJob(j)) : null,
    mi('folder', t('showInFolder'), () => send({ type: 'revealJob', jobId: j.jobId }).catch((e) => flash(e.message, true))),
    '-',
    src ? mi('copy', t('copySourceLink'), () => copyText(src)) : null,
    j.req ? mi('download', t('downloadAgain'), () => send({ type: 'redownload', jobId: j.jobId }).then(() => { flash(t('started')); loadJobs(); }).catch((e) => flash(e.message, true))) : null,
    '-', remove,
  ];
  if (j.state === 'interrupted') return [
    j.req && j.error !== 'CANCELED' ? mi('retry', t('retry'), () => retry(j.jobId)) : null,
    j.req && j.engine === 'browser' && hasNative() ? mi('plug', t('tryWithHelper'), () => retry(j.jobId, 'native')) : null,
    j.error && j.error !== 'CANCELED' ? mi('copy', t('copyErrorDetails'), () => copyText(`${j.error}${src ? '\n' + src : ''}`)) : null,
    '-', remove,
  ];
  const cancel = mi('x', t('cancelDownload'), () => send({ type: 'cancelJob', jobId: j.jobId }).catch((e) => flash(e.message, true)), { danger: true });
  if (j.state === 'paused') return [mi('play', t('resume'), () => send({ type: 'resumeJob', jobId: j.jobId }).then(loadJobs).catch((e) => flash(e.message, true))), '-', cancel];
  if (j.queued && j.engine === 'native') {
    const ids = [...$('#jobs').querySelectorAll('.job.waiting')].map((c) => c.dataset.id).filter((id) => id !== j.jobId);
    // the same order changes as dragging, for the keyboard and for people who don't drag
    const order = [...$('#jobs').querySelectorAll('.job.waiting')].map((c) => c.dataset.id);
    const at = order.indexOf(j.jobId);
    const move = (to) => { const o = order.filter((id) => id !== j.jobId); o.splice(to, 0, j.jobId); return send({ type: 'reorderQueue', jobIds: o }).then(loadJobs).catch((e) => flash(e.message, true)); };
    return [
      mi('download', t('startNext'), () => send({ type: 'reorderQueue', jobIds: [j.jobId, ...ids] }).then(loadJobs).catch((e) => flash(e.message, true))),
      at > 0 ? mi('chevron', t('moveUp'), () => move(at - 1)) : null,
      at >= 0 && at < order.length - 1 ? mi('chevron', t('moveDown'), () => move(at + 1)) : null,
      '-', cancel,
    ];
  }
  return [
    canPause(j) ? mi('pause', t('pause'), async () => {
      if (j.engine === 'browser') { const [d] = await chrome.downloads.search({ id: j.downloadId }); if (d?.paused) { await send({ type: 'resumeJob', jobId: j.jobId }); return setTimeout(loadJobs, 300); } }
      await send({ type: 'pauseJob', jobId: j.jobId }).catch((e) => flash(e.message, true)); setTimeout(loadJobs, 300);
    }) : null,
    cancel,
  ];
}
function videoMenu(a) {
  return [
    a.download ? mi('download', t('download'), a.download) : null,
    a.audio ? mi('music', t('downloadAsMp3'), () => a.audio('mp3')) : null,
    a.audio ? mi('music', t('downloadAsM4a'), () => a.audio('m4a')) : null,
    mi('pencil', t('renameFirst'), a.rename),
    '-',
    a.link ? mi('copy', t('copyVideoLink'), () => copyText(a.link)) : null,
    a.link && /^https?:/.test(a.link) ? mi('external', t('openInNewTab'), () => chrome.tabs.create({ url: a.link })) : null,
  ];
}
function generalMenu() {
  const all = allTargets();
  const done = jobs.filter((j) => j.state === 'complete'), failed = jobs.filter(isFailed), ended = jobs.filter((j) => j.state !== 'in_progress' && j.state !== 'paused'); // a paused one keeps its half-file
  return [
    all.count > 1 ? mi('download', t('downloadAllN', fmtNum(all.count)), () => downloadAll('')) : null,
    all.count > 1 && all.audio ? mi('music', t('downloadAllMp3'), () => downloadAll('mp3')) : null,
    '-',
    ended.length ? mi('select', t('selectDownloads'), startSelect) : null,
    done.length ? mi('check', t('clearFinished'), () => removeJobs(done, ...cardsOf(done))) : null,
    failed.length ? mi('alert', t('clearFailed'), () => removeJobs(failed, ...cardsOf(failed))) : null,
    ended.length ? mi('trash', t('clearAll'), () => removeJobs(ended, ...cardsOf(ended)), { danger: true }) : null,
    '-',
    mi('folder', t('openDownloads'), () => send({ type: 'openFolder' }).catch((e) => flash(e.message, true))),
    mi('refresh', t('checkUpdates'), checkUpdatesNow),
    mi('sliders', t('settings'), () => chrome.runtime.openOptionsPage()),
    mi('flag', t('reportProblem'), reportProblem),
  ];
}
const cardsOf = (list) => list.map((j) => $(`.job[data-id="${j.jobId}"]`)).filter(Boolean);
async function checkUpdatesNow() {
  toast(t('checkingUpdates'), { kind: 'busy', ms: 0 });
  let v = null;
  const minWait = new Promise((r) => setTimeout(r, 700)); // no spinner that blinks away unread
  try { v = await send({ type: 'checkUpdate' }); } catch {}
  await minWait;
  if (v) {
    // bring the banner back even if this version was dismissed before
    await chrome.storage.local.remove('dismissedUpdate');
    await loadJobs();
    toast(t('newVersionOut', v), { action: { label: t('showUpdate'), run: () => scrollTo({ top: 0, behavior: 'smooth' }) }, ms: 8000 });
  } else if (v === '') {
    toast(t('upToDateV', chrome.runtime.getManifest().version), { ms: 5000 });
  } else {
    toast(t('updateCheckFailed'), { kind: 'err', action: { label: t('retry'), run: checkUpdatesNow } });
  }
}
function openCtx(x, y, entries) {
  // tidy: no separators at the ends or twice in a row
  const list = entries.filter(Boolean).filter((e, i, a) => e !== '-' || (i > 0 && i < a.length - 1 && a[i - 1] !== '-'));
  if (!list.length) return;
  const m = $('#ctx');
  m.replaceChildren(...list.map((e) => e === '-' ? el('hr') : el('button', { role: 'menuitem', class: e.danger ? 'danger' : '', onclick: () => { closeCtx(); e.run(); } }, [iconEl(e.ic), el('span', { text: e.label })])));
  m.hidden = false;
  const w = m.offsetWidth, h = m.offsetHeight;
  m.style.left = Math.max(6, Math.min(innerWidth - w - 6, document.dir === 'rtl' ? x - w : x)) + 'px';
  m.style.top = Math.max(6, Math.min(innerHeight - h - 6, y)) + 'px';
  m.querySelector('button')?.focus();
}
function closeCtx() { $('#ctx').hidden = true; }
document.addEventListener('contextmenu', (e) => {
  if (e.target.closest('input, textarea')) return; // keep copy/paste in the name field
  e.preventDefault();
  closeMenu();
  const jobEl = e.target.closest('.job'), cardEl = e.target.closest('[data-card]');
  const j = jobEl && jobs.find((x) => x.jobId === jobEl.dataset.id);
  const a = cardEl && cardActs.get(cardEl.dataset.card);
  openCtx(e.clientX, e.clientY, j ? jobMenu(j) : a ? videoMenu(a) : generalMenu());
});
addEventListener('mousedown', (e) => { if (!e.target.closest('#ctx')) closeCtx(); });
addEventListener('blur', closeCtx);
addEventListener('scroll', closeCtx, true);
// the quality / subtitles list is pinned where it opened: scrolling the popup closes it (like a normal dropdown),
// except when the list itself is being scrolled
addEventListener('scroll', (e) => { if (!$('#menu').hidden && !(e.target instanceof Element && e.target.closest('#menu'))) closeMenu(); }, true);
$('#ctx').addEventListener('keydown', (e) => {
  const items = [...$('#ctx').querySelectorAll('button')];
  const i = items.indexOf(document.activeElement);
  if (e.key === 'Escape') { closeCtx(); e.preventDefault(); }
  else if (e.key === 'ArrowDown') { items[(i + 1) % items.length].focus(); e.preventDefault(); }
  else if (e.key === 'ArrowUp') { items[(i - 1 + items.length) % items.length].focus(); e.preventDefault(); }
});

// select mode: tick downloads, then remove them together
let selecting = false;
const selected = new Set();
function startSelect() { selecting = true; selected.clear(); renderJobs(); updateSelbar(); }
function endSelect() { selecting = false; selected.clear(); $('#selbar').hidden = true; renderJobs(); }
function updateSelbar() {
  const b = $('#selbar');
  b.hidden = !selecting;
  b.querySelector('span').textContent = t('selectedN', fmtNum(selected.size));
  $('#selRemove').textContent = t('removeSelected');
  $('#selRemove').disabled = !selected.size;
  $('#selCancel').textContent = t('cancel');
}
$('#selCancel').onclick = endSelect;
$('#selRemove').onclick = () => { const list = jobs.filter((j) => selected.has(j.jobId)); endSelect(); removeJobs(list, ...cardsOf(list)); };

// ───────── empty state ─────────
function renderEmpty() {
  const show = state && !state.items.length && !jobs.some((j) => j.state === 'in_progress') && !$('#outcome').children.length;
  const k = show ? 'e' + hasNative() + scanning + scanError + state.notWeb : '';
  if (k === keys.empty) return;
  keys.empty = k;
  if (!show) { $('#empty').replaceChildren(); return; }
  const acts = [];
  if (!state.notWeb) {
    acts.push(hasNative()
      ? btn('secondary', t('scanAgain'), scan, { disabled: scanning })
      : btn('secondary', t('reloadPage'), () => { chrome.tabs.reload(tabId); window.close(); }));
  }
  $('#empty').replaceChildren(el('div', { class: 'block' }, [
    mascot('sleepy', 120),
    el('h3', { text: t('emptyTitle') }),
    el('p', { text: state.notWeb ? t('notWebPage') : t('emptyBody') }),
    scanError ? el('p', { class: 'note err', text: scanError }) : null,
    el('div', { class: 'acts' }, acts),
    el('p', { class: 'tip', text: t('emptyTip') }),
  ]));
}
async function scan() {
  scanning = true; scanError = '';
  renderAll();
  try { await send({ type: 'probePage', tabId }); } catch (e) { scanError = e.message; }
  scanning = false;
  await loadState();
}

// ───────── jobs ─────────
async function jobView(j) {
  let pct = j.state === 'complete' ? 100 : Math.max(0, Math.round(j.percent || 0));
  let status = '', detail = '', track = '', cls = '', pctText = '', bPaused = false;
  if (j.state === 'complete') {
    status = t('jobDone'); track = 'done'; cls = 'ok';
    detail = [j.quality === 'AUDIO' ? t('audioOnly') : j.quality, j.files > 1 ? tn('filesN', j.files) : '', j.noAudio ? t('noAudio') : '', j.warning === 'subsNotBurned' ? t('subsNotBurned') : '', j.warning === 'exportFailed' ? t('exportFailed') : '', j.note].filter(Boolean).join(' · ');
  } else if (j.state === 'interrupted') {
    status = j.error === 'CANCELED' ? t('jobCanceled') : t('jobStopped'); track = 'error'; cls = 'err';
    detail = j.error === 'CANCELED' ? '' : jobError(j);
  } else if (j.state === 'paused') {
    status = t('jobPaused'); track = 'paused';
    pctText = j.percent > 0 ? pct + '%' : '';
    detail = j.total > 0 && j.downloaded > 0 ? `${fmtSize(j.downloaded)} / ${fmtSize(j.total)}` : '';
  } else if (j.queued) {
    status = t('jobQueued'); detail = t('dragToReorder'); track = 'queued';
  } else if (j.engine === 'browser' && j.downloadId != null) {
    const [d] = await chrome.downloads.search({ id: j.downloadId });
    status = t('jobDownloading');
    if (d) {
      if (d.totalBytes > 0) pct = Math.round((d.bytesReceived / d.totalBytes) * 100);
      detail = d.totalBytes > 0 ? `${fmtSize(d.bytesReceived)} / ${fmtSize(d.totalBytes)}` : fmtSize(d.bytesReceived);
      if (d.paused) { status = t('jobPaused'); track = 'paused'; bPaused = true; }
    }
    pctText = d?.totalBytes > 0 ? pct + '%' : '';
  } else if (j.exporting) {
    status = j.exportAs === 'reels' ? t('jobExportReels') : t('jobExportWhatsapp'); pctText = pct + '%';
  } else if (j.clipping) {
    status = t('jobClipping'); pctText = pct + '%';
  } else if (j.burning) {
    status = t('jobBurning'); pctText = pct + '%';
  } else if (j.merging || (j.percent >= 100 && j.speed !== undefined)) {
    status = j.merging ? t('jobMerging') : t('jobProcessing'); track = 'processing';
    detail = j.engine === 'native' ? 'ffmpeg' : '';
  } else {
    status = t('jobDownloading');
    const known = j.percent >= 0 && j.speed !== undefined;
    pctText = known || j.mode === 'hls' ? pct + '%' : '';
    detail = [j.items > 1 ? t('itemOf', j.item, j.items) : '', j.total > 0 && j.downloaded > 0 ? `${fmtSize(j.downloaded)} / ${fmtSize(j.total)}` : j.downloaded > 0 ? fmtSize(j.downloaded) : '', j.speed, j.eta ? t('timeLeft', j.eta) : '', j.part > 1 ? t('partN', j.part) : ''].filter(Boolean).join(' · ');
    if (!detail && j.state === 'in_progress' && !j.percent) status = t('starting');
  }
  let act;
  const cancelBtn = () => el('button', { class: 'act', title: t('cancel'), html: icon('x'), onclick: () => send({ type: 'cancelJob', jobId: j.jobId }).catch((e) => flash(e.message, true)) });
  if (j.state === 'paused' || bPaused) act = el('span', { class: 'acts' }, [cancelBtn(), el('button', { class: 'act play', title: t('resume'), html: icon('play'), onclick: () => send({ type: 'resumeJob', jobId: j.jobId }).then(loadJobs).catch((e) => flash(e.message, true)) })]);
  else if (j.state === 'in_progress') act = canPause(j) && !j.queued
    ? el('span', { class: 'acts' }, [cancelBtn(), el('button', { class: 'act', title: t('pause'), html: icon('pause'), onclick: () => send({ type: 'pauseJob', jobId: j.jobId }).then(() => setTimeout(loadJobs, 300)).catch((e) => flash(e.message, true)) })])
    : cancelBtn();
  else if (j.state === 'complete') {
    const folder = el('button', { class: 'act folder', title: t('showInFolder'), html: icon('folder'), onclick: () => send({ type: 'revealJob', jobId: j.jobId }).catch((e) => flash(e.message, true)) });
    act = canPlay(j) ? el('span', { class: 'acts' }, [el('button', { class: 'act play', title: t('play'), html: icon('play'), onclick: () => playJob(j) }), folder]) : folder;
  }
  else {
    // failed or canceled: the trash shows on hover (and keyboard focus), retry stays
    const trash = el('button', { class: 'act trash', title: t('remove'), html: icon('trash'), onclick: (e) => removeJobs([j], e.currentTarget.closest('.job')) });
    act = el('span', { class: 'acts' }, [trash, j.req && j.error !== 'CANCELED' ? el('button', { class: 'act retry', title: t('retry'), html: icon('retry'), onclick: () => retry(j.jobId) }) : null]);
  }
  const name = (j.file ? basename(j.file) : j.title || basename(j.path));
  let pick = null;
  if (selecting && j.state !== 'in_progress' && j.state !== 'paused') {
    pick = el('input', { type: 'checkbox', class: 'pick', 'aria-label': name });
    pick.checked = selected.has(j.jobId);
    pick.addEventListener('change', () => { pick.checked ? selected.add(j.jobId) : selected.delete(j.jobId); updateSelbar(); });
  }
  const queuedNow = j.state === 'in_progress' && j.queued && j.engine === 'native';
  return el('div', { class: `job ${cls}${pick ? ' picking' : ''}${pick?.checked ? ' picked' : ''}${queuedNow ? ' waiting' : ''}${j.state === 'paused' ? ' paused' : ''}`, 'data-id': j.jobId, draggable: queuedNow ? 'true' : null, onclick: pick ? (e) => { if (e.target !== pick && !e.target.closest('button')) { pick.click(); e.currentTarget.classList.toggle('picked', pick.checked); } } : null }, [
    el('div', { class: 'r1' }, [pick, el('div', { class: 'name', text: name, title: j.file || j.path || '' }), j.clip ? el('span', { class: 'clipb', dir: 'auto', text: '✂ ' + t('clipBadge', clkT(j.clip.end - j.clip.start)) }) : null, pick ? null : act]),
    el('div', { class: 'track ' + track }, [el('i', { style: `width:${track === 'queued' ? 0 : pct}%` })]),
    el('div', { class: 'r2' }, [el('span', { class: 'st' }, [status, pctText ? el('span', { class: 'pct', text: pctText }) : null]), el('span', { class: 'det', text: detail, title: detail })]),
  ]);
}
const isFailed = (j) => j.state === 'interrupted';
const removing = new Set(); // ids fading out right now, so the 1 s refresh doesn't bring them back
async function renderJobs() {
  // the waiting line comes first, in the order its downloads will start (drag to change it)
  const visible = jobs.filter((j) => !removing.has(j.jobId));
  const waiting = visible.filter((j) => j.state === 'in_progress' && j.queued && j.engine === 'native')
    .sort((a, b) => (a.queueRank ?? 1e9) - (b.queueRank ?? 1e9) || (a.startedAt || 0) - (b.startedAt || 0));
  const list = [...waiting, ...visible.filter((j) => !waiting.includes(j))].slice(0, selecting ? 50 : Math.max(8, waiting.length + 4));
  $('#jobsWrap').hidden = !list.length && $('#undo').hidden;
  const failed = jobs.filter((j) => isFailed(j) && !removing.has(j.jobId));
  const b = $('#btnClearFailed');
  b.hidden = failed.length < 2; // one failed download has its own trash
  b.textContent = t('removeFailed', fmtNum(failed.length));
  b.onclick = () => removeJobs(failed, ...failed.map((j) => $(`.job[data-id="${j.jobId}"]`)).filter(Boolean));
  if (dragging) return; // don't redraw under the pointer while a card is being dragged
  const run = ++renderJobs.run; // a slower earlier run must not paint over a newer one
  const nodes = await Promise.all(list.map(jobView));
  if (run !== renderJobs.run || dragging) return;
  // the list is redrawn every second: whatever had the keyboard focus gets it back in the new row
  const box = $('#jobs');
  const had = box.contains(document.activeElement) ? document.activeElement : null;
  const row = had?.closest('.job')?.dataset.id;
  const which = had && row ? [...had.closest('.job').querySelectorAll('button, input')].indexOf(had) : -1;
  const cls = had?.className || '';
  box.replaceChildren(...nodes);
  if (row) {
    const now = box.querySelector(`.job[data-id="${CSS.escape(row)}"]`);
    const ctl = now && ([...now.querySelectorAll('button, input')].find((b) => b.className === cls) || now.querySelectorAll('button, input')[which]);
    (ctl || now?.querySelector('button, input'))?.focus({ preventScroll: true });
  }
}
renderJobs.run = 0;

// drag a waiting download up or down the line
let dragging = null;
const canPause = (j) => j.engine === 'native' ? !j.merging && !j.burning && !j.clip : j.downloadId != null && j.mode !== 'hls';
$('#jobs').addEventListener('dragstart', (e) => {
  const c = e.target.closest('.job.waiting'); if (!c) return;
  dragging = c; c.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', c.dataset.id); // Firefox starts a drag only with data
});
$('#jobs').addEventListener('dragover', (e) => {
  if (!dragging) return;
  const over = e.target.closest('.job.waiting'); if (!over || over === dragging) return;
  e.preventDefault();
  const r = over.getBoundingClientRect();
  over.parentNode.insertBefore(dragging, e.clientY < r.top + r.height / 2 ? over : over.nextSibling);
});
$('#jobs').addEventListener('dragend', async () => {
  if (!dragging) return;
  dragging.classList.remove('dragging'); dragging = null;
  const ids = [...$('#jobs').querySelectorAll('.job.waiting')].map((c) => c.dataset.id);
  await send({ type: 'reorderQueue', jobIds: ids }).catch((e) => flash(e.message, true));
  loadJobs();
});

/** remove from the list with a short fade, then offer “Undo” for 5 s */
let undoTimer = null;
let undoList = []; // everything removed while the undo bar is up: one "Undo" brings it all back
async function removeJobs(list, ...cards) {
  if (!list.length) return;
  for (const j of list) removing.add(j.jobId);
  for (const c of cards) c?.classList.add('leaving');
  await new Promise((r) => setTimeout(r, 220));
  await send({ type: 'removeJobs', jobIds: list.map((j) => j.jobId) }).catch(() => {});
  const u = $('#undo');
  undoList = u.hidden ? [...list] : [...undoList, ...list];
  const all = undoList;
  u.querySelector('span').textContent = all.length === 1 ? t('removedOne') : tn('removedN', all.length);
  u.hidden = false;
  u.querySelector('button').onclick = async () => {
    clearTimeout(undoTimer); u.hidden = true; undoList = [];
    await send({ type: 'restoreJobs', jobs: all }).catch(() => {});
    for (const j of all) removing.delete(j.jobId);
    loadJobs();
  };
  clearTimeout(undoTimer);
  undoTimer = setTimeout(() => { u.hidden = true; for (const j of all) removing.delete(j.jobId); undoList = []; renderJobs(); }, 5000);
  await loadJobs();
}

// ───────── messages ─────────
/** a short message at the bottom that stays readable (the status line is redrawn every second) */
let toastTimer = null;
function toast(msg, { kind = 'ok', action = null, ms = kind === 'err' ? 6000 : 3500 } = {}) {
  const tEl = $('#toast'), b = tEl.querySelector('button');
  tEl.className = 'toast ' + kind;
  tEl.querySelector('i').replaceChildren(kind === 'busy' ? el('span', { class: 'spin' }) : iconEl(kind === 'err' ? 'alert' : 'check'));
  tEl.querySelector('span').textContent = msg;
  b.hidden = !action;
  if (action) { b.textContent = action.label; b.onclick = () => { hideToast(); action.run(); }; }
  tEl.hidden = false;
  clearTimeout(toastTimer);
  if (ms) toastTimer = setTimeout(hideToast, ms);
}
function hideToast() { $('#toast').hidden = true; }
function flash(msg, err = false) { toast(msg, { kind: err ? "err" : "ok" }); }

// ───────── data ─────────
async function loadState() {
  try {
    state = await send({ type: 'getState', tabId });
  } catch (e) {
    state = { items: [], engines: [], settings: {}, notWeb: true };
  }
  requestExtras();
  renderAll();
  if (!loadState.trimLoaded) { loadState.trimLoaded = true; loadTrim(); }
}
async function loadJobs() {
  const r = await chrome.storage.local.get(['subMode', 'ackOutcome', 'jobs', 'stats', 'helperUpdate', 'dismissedUpdate', 'dismissedPlaylist', 'justUpdated', 'dismissedMove', 'lastQuality', 'quickClip']);
  // only the new version shows it (the old popup also sees the key just before the reload)
  if (r.justUpdated && r.justUpdated === chrome.runtime.getManifest().version) {
    justUpdated = r.justUpdated;
    justUpdatedNotes = (await chrome.storage.local.get('justUpdatedNotes')).justUpdatedNotes || null;
    chrome.storage.local.remove(['justUpdated', 'justUpdatedNotes']);
  }
  jobs = r.jobs || [];
  local = r;
  renderAll();
}
function requestExtras() {
  if (!state) return;
  if (state.items.some((i) => !i.thumb && !i.thumbTried && !thumbAsked.has(i.id))) {
    state.items.forEach((i) => thumbAsked.add(i.id));
    send({ type: 'makeThumbs', tabId }).catch(() => {});
  }
  for (const it of state.items) {
    if (it.kind === 'page' && hasNative() && !it.probed && !probeAsked.has(it.id)) {
      probeAsked.add(it.id);
      send({ type: 'probeItem', tabId, itemId: it.id }).catch(() => {});
    }
  }
}
function renderAll() {
  renderBanners();
  renderOutcome();
  renderStatus();
  renderPage();
  renderItems();
  renderEmpty();
  renderJobs();
}

async function init() {
  await Promise.all([initI18n(), applyTheme(), platformReady()]);
  applyI18n();
  $('#btnSettings').innerHTML = icon('sliders');
  $('#btnSettings').onclick = () => chrome.runtime.openOptionsPage();
  $('#btnSupport').insertAdjacentHTML('afterbegin', icon('heart'));
  $('#btnSupport').onclick = (e) => { e.preventDefault(); openSupport(); };
  $('#ver').textContent = 'v' + chrome.runtime.getManifest().version;
  const forced = Number(new URLSearchParams(location.search).get('tabId')); // tests: popup.html?tabId=123
  if (forced) tabId = forced;
  else {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    tabId = tab?.id;
  }
  await Promise.all([loadState(), loadJobs()]);
  send({ type: 'checkUpdateSoon' }).catch(() => {}); // a new version shows up here without visiting the settings
  send({ type: 'reconcileJobs' }).catch(() => {}); // drop "in progress" entries that nothing is downloading any more
  setInterval(loadState, 2000);
  setInterval(loadJobs, 1000);
  chrome.storage.onChanged.addListener((c, area) => {
    if (area === 'local' && c.settings) location.reload();
  });
}

init();
