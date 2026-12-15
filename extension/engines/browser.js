// محرك المتصفح: بيحمّل جوه كروم/إيدج نفسه من غير أي برنامج خارجي.
import { t } from '../lib/i18n.js';
import { IS_FIREFOX } from '../lib/platform.js';
// - ملفات مباشرة (mp4/webm/...): chrome.downloads على طول، والكوكيز بتتبعت تلقائياً.
// - فيسبوك/انستجرام (صورة + صوت منفصلين): offscreen بيدمجهم في MP4 واحد (lib/mp4merge.js).
// - HLS: offscreen document بيجمع الـsegments (وبيفك تشفير AES-128) في ملف واحد على OPFS،
//   وبيحوّل TS لـMP4 (lib/ts2mp4.js) — حتى لو الصوت في playlist منفصل.

let creating = null;

// Firefox has no offscreen API, but its background is a page with a DOM:
// the same offscreen.html runs in a hidden iframe there and gets the same messages.
async function ensureFrame() {
  if (document.getElementById('hh-offscreen')) return;
  if (!creating) {
    creating = new Promise((resolve) => {
      const f = document.createElement('iframe');
      f.id = 'hh-offscreen';
      f.src = chrome.runtime.getURL('offscreen.html');
      f.addEventListener('load', () => setTimeout(resolve, 50), { once: true });
      document.body.appendChild(f);
    }).finally(() => { creating = null; });
  }
  await creating;
}

export async function ensureOffscreen() {
  if (!chrome.offscreen) return ensureFrame();
  if (await chrome.offscreen.hasDocument()) return;
  if (!creating) {
    creating = chrome.offscreen.createDocument({
      url: 'offscreen.html',
      reasons: ['BLOBS'],
      justification: 'Assemble HLS video segments into a single downloadable file',
    }).finally(() => { creating = null; });
  }
  await creating;
}

// A temporary rule that gives the extension's own requests to the video's servers the page's
// Referer/Origin (many sites refuse without them). Only those servers get it: never GitHub, another
// tab's sites, or anyone else, and the full page address only goes to the page's own site.
const SECOND_LEVEL = /^(co|com|net|org|gov|edu|ac|or|ne|go)$/;
/** example.com for cdn.media.example.com (and example.co.uk / example.com.eg) */
function siteOf(host) {
  const p = host.split('.');
  if (p.length <= 2 || /^\d+$/.test(p[p.length - 1])) return host;
  return p.slice(SECOND_LEVEL.test(p[p.length - 2]) && p.length > 2 ? -3 : -2).join('.');
}
let rulesChain = Promise.resolve();
const withRules = (fn) => (rulesChain = rulesChain.then(fn, fn));
async function ruleIds() { return (await chrome.storage.session.get('hdrRules')).hdrRules || {}; }

export function addHeaderRule(jobId, pageUrl, mediaUrls = []) {
  if (!/^https?:/i.test(pageUrl || '')) return Promise.resolve();
  return withRules(async () => {
    try {
      const page = new URL(pageUrl);
      const hosts = new Set();
      for (const u of mediaUrls) { try { const h = new URL(u).hostname; if (h) hosts.add(siteOf(h)); } catch {} }
      if (!hosts.size) hosts.add(siteOf(page.hostname));
      const sameSite = [...hosts].every((h) => h === siteOf(page.hostname));
      const map = await ruleIds();
      let id = map[jobId];
      if (!id) { const used = new Set(Object.values(map)); id = 1; while (used.has(id)) id++; map[jobId] = id; await chrome.storage.session.set({ hdrRules: map }); }
      await chrome.declarativeNetRequest.updateSessionRules({
        removeRuleIds: [id],
        addRules: [{
          id,
          priority: 1,
          action: {
            type: 'modifyHeaders',
            requestHeaders: [
              { header: 'referer', operation: 'set', value: sameSite ? pageUrl : page.origin + '/' },
              { header: 'origin', operation: 'set', value: page.origin },
            ],
          },
          condition: { initiatorDomains: [new URL(chrome.runtime.getURL('')).hostname], requestDomains: [...hosts], resourceTypes: ['xmlhttprequest', 'other'] },
        }],
      });
    } catch (e) { console.warn('[Hudhud] header rule', e); }
  });
}

export function removeHeaderRule(jobId) {
  return withRules(async () => {
    try {
      const map = await ruleIds();
      if (!map[jobId]) return;
      await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [map[jobId]] });
      delete map[jobId];
      await chrome.storage.session.set({ hdrRules: map });
    } catch {}
  });
}

/** every link a download of this item may fetch from (its servers get the page's Referer) */
export const mediaUrlsOf = (item) => [item.url, item.audio?.url, ...(item.variants || []).map((v) => v.url)].filter(Boolean);

export const browserEngine = {
  id: 'browser',
  get label() { return t('browser'); },

  async available() { return true; },

  canHandle(item) {
    if (item.drm) return false;
    if (item.kind === 'direct') return true;
    return item.kind === 'hls' && !item.live;
  },

  async download(item, { path, variant = 0, jobId, pageUrl, settings = {}, incognito = false }) {
    if (item.kind === 'hls') {
      await ensureOffscreen();
      await addHeaderRule(jobId, pageUrl, mediaUrlsOf(item));
      await chrome.runtime.sendMessage({
        target: 'offscreen', type: 'hls-start', jobId, private: incognito,
        url: item.url, height: item.variants?.[variant]?.height || 0,
        remux: settings.hlsToMp4 !== false,
      });
      return { offscreen: true };
    }
    const url = item.split ? (item.variants?.[variant]?.url || item.url) : item.url;
    if (item.split && item.audio?.url) {
      // فيسبوك/انستجرام: الصورة والصوت بيتدمجوا في MP4 واحد جوه المتصفح (lib/mp4merge.js)
      await ensureOffscreen();
      await addHeaderRule(jobId, pageUrl, mediaUrlsOf(item));
      await chrome.runtime.sendMessage({
        target: 'offscreen', type: 'hls-start', op: 'merge', jobId, private: incognito,
        videoUrl: url, audioUrl: item.audio.url, fallbackUrl: url,
      });
      return { offscreen: true };
    }
    const downloadId = await chrome.downloads.download({
      url,
      filename: path,
      conflictAction: 'uniquify',
      saveAs: false,
      // Firefox: with the private window's cookies, and kept out of the normal download history
      ...(incognito && IS_FIREFOX ? { incognito: true } : {}),
    });
    return { downloadId };
  },
};
