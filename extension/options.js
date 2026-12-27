import { DEFAULT_SETTINGS } from './lib/naming.js';
import { installer, platformReady, currentOs } from './lib/platform.js';
import { initI18n, applyI18n, applyTheme, t, LANGS } from './lib/i18n.js';
import { CONFIG, releaseAsset, releasesPage, bugReportUrl } from './lib/config.js';
import { icon, mascot } from './ui/icons.js';
import { parseRate, cmpVer } from './lib/format.js';

const $ = (s) => document.querySelector(s);
const EXAMPLE = [{ match: 'example.com', template: '%hostname - %selector', selector: 'h1', directory: 'Example', maxLength: 80, replace: [{ from: '/\\s*\\|\\s*Example$/', to: '' }] }];
const BOOL = ['history', 'notifications', 'hlsToMp4', 'subs', 'embedMeta', 'embedThumb', 'clipFast', 'autoUpdate'];
const TEXT = ['subdir', 'clipFolder', 'nativeDir', 'defaultEngine', 'rateLimit', 'subLangs', 'template', 'uiLang', 'theme'];
const NUM = ['maxConcurrent', 'minSizeMB', 'maxLength', 'quickClipCustom'];

let current = {};
let toastTimer = null;
function toast(text, ok = true) {
  const s = $('#toast');
  s.textContent = text;
  s.classList.toggle('err', !ok);
  clearTimeout(toastTimer);
  if (ok) toastTimer = setTimeout(() => { s.textContent = ''; }, 2200);
}

function validateRules(rules) {
  if (!Array.isArray(rules)) throw new Error(t('ruleNotArray'));
  rules.forEach((r, i) => {
    if (!r || typeof r !== 'object') throw new Error(t('ruleNotObject', i + 1));
    if (!r.match) throw new Error(t('ruleNoMatch', i + 1));
    if (r.replace && !Array.isArray(r.replace)) throw new Error(t('ruleReplace', i + 1));
  });
}

function fill(s) {
  for (const k of BOOL) $('#' + k).checked = !!s[k];
  for (const k of TEXT) $('#' + k).value = s[k] ?? '';
  for (const k of NUM) $('#' + k).value = s[k];
  $('#rules').value = JSON.stringify(s.rules, null, 2);
}

function collect() {
  const v = (id) => $('#' + id).value.trim();
  const rate = v('rateLimit');
  return {
    ...current,
    subdir: v('subdir'),
    nativeDir: v('nativeDir'),
    defaultEngine: v('defaultEngine'),
    rateLimit: parseRate(rate) ?? current.rateLimit ?? '',
    subLangs: v('subLangs').replace(/\s+/g, '') || 'ar,en',
    template: v('template') || '%title',
    uiLang: v('uiLang'),
    theme: v('theme'),
    maxConcurrent: Math.min(10, Math.max(1, Number(v('maxConcurrent')) || 3)),
    minSizeMB: Math.max(0, Number(v('minSizeMB')) || 0),
    maxLength: Math.min(200, Math.max(10, Number(v('maxLength')) || 64)),
    ...Object.fromEntries(BOOL.map((k) => [k, $('#' + k).checked])),
  };
}

async function save() {
  // a field with a mistake keeps its last good value and says so; everything else still saves
  let rules = current.rules || [];
  try {
    const r = JSON.parse($('#rules').value.trim() || '[]');
    validateRules(r);
    rules = r;
    $('#rulesErr').textContent = '';
  } catch (e) {
    $('#rulesErr').textContent = t('rulesInvalid', e.message);
  }
  // a speed limit that isn't one: say so right there and keep the last good value
  const rateOk = parseRate($('#rateLimit').value) !== null;
  $('#rateLimit').setAttribute('aria-invalid', String(!rateOk));
  $('#rateErr').textContent = rateOk ? '' : t('rateInvalid');
  const next = { ...collect(), rules }; // a wrong speed keeps the last good one; the rest still saves
  if (rateOk) $('#rateLimit').value = next.rateLimit; // show it the way it's used: "2 mb" → "2M"
  if (next.nativeDir && !/^(\/|[a-zA-Z]:[\\/]|\\\\)/.test(next.nativeDir)) { toast(t('pathAbsolute'), false); next.nativeDir = current.nativeDir || ''; }
  const langChanged = next.uiLang !== current.uiLang, themeChanged = next.theme !== current.theme;
  current = next;
  await chrome.storage.local.set({ settings: next });
  // numbers shown as they were saved (500 → 200 when 200 is the most)
  for (const k of ['maxLength', 'minSizeMB', 'maxConcurrent']) if ($('#' + k) && document.activeElement !== $('#' + k)) $('#' + k).value = next[k];
  if (langChanged) { await initI18n(next.uiLang); applyI18n(); renderStatic(); loadNative(); }
  if (themeChanged) await applyTheme(next.theme);
  if (rateOk) toast(t('saved'));
}

async function send(msg) {
  const r = await chrome.runtime.sendMessage(msg);
  if (!r?.ok) throw new Error(r?.error || t('errGeneric'));
  return r.data;
}

async function loadNative() {
  await platformReady();
  const st = $('#nativeStatus');
  let info = null;
  try { info = await send({ type: 'nativeInfo' }); } catch {}
  ['#btnChoose', '#btnResetDir', '#btnUpdate'].forEach((s) => { $(s).disabled = !info; });
  $('#btnUpdate').hidden = !info;
  $('#btnGetHelper').hidden = !!info;
  $('#btnGetHelper').href = releasesPage();
  releaseAsset(currentOs()).then((u) => { $('#btnGetHelper').href = u; });
  if (!info) {
    st.className = 'stat bad';
    st.textContent = t('helperNotInstalled', installer());
    st.dir = 'auto';
    return;
  }
  const missing = [!info.ytdlp && 'yt-dlp', !info.ffmpeg && 'ffmpeg', !info.deno && 'Deno'].filter(Boolean);
  st.className = 'stat ' + (missing.length ? 'warn' : 'ok');
  st.dir = 'auto';
  st.textContent = t('connected', info.version, info.ytdlp || '—') + (missing.length ? ' · ' + t('missingTool', missing.join(', ')) + (!info.deno ? ' · ' + t('denoMissingHint') : '') : '');
  $('#updateStatus').textContent = cmpVer(info.version, '0.8.0') < 0 ? t('helperOld', installer()) : '';
  $('#nativeDir').placeholder = `${info.defaultDir} ${t('defaultSuffix')}`;
}

function renderStatic() {
  $('#ver').textContent = t('version', chrome.runtime.getManifest().version);
  $('#btnCheckUpdate').onclick = async () => {
    const b = $('#btnCheckUpdate'), st = $('#selfUpdateStatus');
    b.disabled = true; st.textContent = t('checking');
    try {
      const latest = await send({ type: 'checkUpdate' });
      st.textContent = latest === null ? t('updateCheckFailed') : latest ? t('updateFound', latest) : t('upToDate');
    } catch { st.textContent = t('updateCheckFailed'); }
    b.disabled = false;
  };
  $('#rateLimit').placeholder = t('noLimit');
}

// every control is named after its row's title (screen readers said only "checkbox" before)
function labelControls() {
  document.querySelectorAll('.row').forEach((row, i) => {
    const b = row.querySelector('.lbl b');
    if (!b) return;
    b.id ||= 'lbl-' + i;
    for (const c of row.querySelectorAll('input, select, textarea')) if (!c.hasAttribute('aria-label') && !c.hasAttribute('aria-labelledby')) c.setAttribute('aria-labelledby', b.id);
  });
  const r = $('#btnResetDir');
  if (r) r.setAttribute('aria-label', t('resetDir'));
}

function wire() {
  labelControls();
  for (const k of [...BOOL, 'defaultEngine', 'maxConcurrent', 'uiLang', 'theme']) $('#' + k).addEventListener('change', save);
  // while typing: mark it as soon as it can't be a speed, clear the mark when it can
  $('#rateLimit').addEventListener('input', () => {
    const ok = parseRate($('#rateLimit').value) !== null;
    $('#rateLimit').setAttribute('aria-invalid', String(!ok));
    if (ok) $('#rateErr').textContent = '';
  });
  for (const k of ['subdir', 'nativeDir', 'rateLimit', 'subLangs', 'template', 'minSizeMB', 'maxLength', 'rules']) $('#' + k).addEventListener('change', save);
  $('#btnChoose').addEventListener('click', async () => {
    try {
      const r = await send({ type: 'chooseFolder' });
      if (r.path) { $('#nativeDir').value = r.path; await save(); }
    } catch (e) { toast(e.message, false); }
  });
  $('#btnResetDir').innerHTML = icon('x');
  $('#btnResetDir').addEventListener('click', async () => { $('#nativeDir').value = ''; await save(); });
  $('#btnUpdate').addEventListener('click', async () => {
    const s = $('#updateStatus');
    $('#btnUpdate').disabled = true;
    s.textContent = t('updating');
    try {
      const r = await send({ type: 'updateYtdlp' });
      s.textContent = t('updated', r.ytdlp || r.output);
      loadNative();
    } catch (e) {
      s.textContent = e.message;
    } finally {
      $('#btnUpdate').disabled = false;
    }
  });
  $('#btnDiag').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(await send({ type: 'diagnostics' }));
      $('#diagStatus').textContent = t('diagCopied');
    } catch (e) { $('#diagStatus').textContent = e.message || t('errGeneric'); }
  });
  $('#btnReport').href = bugReportUrl();
  $('#btnReport').addEventListener('click', async (e) => {
    e.preventDefault();
    let text = '';
    try { text = await send({ type: 'diagnostics' }); await navigator.clipboard.writeText(text); } catch {}
    chrome.tabs.create({ url: bugReportUrl(text) });
  });
  $('#btnExample').addEventListener('click', () => {
    if ($('#rules').value.trim() && $('#rules').value.trim() !== '[]' && !confirm(t('confirmExample'))) return;
    $('#rules').value = JSON.stringify(EXAMPLE, null, 2); save();
  });
  // nav highlight
  const links = [...document.querySelectorAll('.nav a')];
  const obs = new IntersectionObserver((ents) => {
    for (const e of ents) if (e.isIntersecting) links.forEach((a) => a.classList.toggle('on', a.hash === '#' + e.target.id));
  }, { rootMargin: '-120px 0px -60% 0px' });
  document.querySelectorAll('.main > section').forEach((s) => obs.observe(s));
  $('#supportTop').href = '#about'; $('#supportTop').removeAttribute('target');
  $('#supportTop').insertAdjacentHTML('afterbegin', icon('heart'));
  $('#btnInstapay').href = CONFIG.instapay;
  $('#srcLink').href = `https://github.com/${CONFIG.repo}`;
  $('#privacyLink').href = CONFIG.site + 'privacy.html';
  $('.mascot-slot').append(mascot('neutral', 110));
}

async function init() {
  // language list comes from LANGS, each shown in its own language
  for (const [code, name] of Object.entries(LANGS)) $('#uiLang').append(new Option(name, code));
  $('#uiLang').querySelectorAll('option:not([value="auto"])').forEach((o) => { o.lang = o.value.replace('_', '-'); o.dir = 'auto'; });
  const { settings } = await chrome.storage.local.get('settings');
  current = { ...DEFAULT_SETTINGS, ...(settings || {}) };
  await Promise.all([initI18n(current.uiLang), applyTheme(current.theme)]);
  applyI18n();
  renderStatic();
  fill(current);
  wire();
  loadNative();
  // deep link (e.g. options.html#about from the popup): scroll once the page has its final height
  if (location.hash) requestAnimationFrame(() => document.querySelector(location.hash)?.scrollIntoView({ block: 'start' }));
}
init();
