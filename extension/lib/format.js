// Small formatting/choice helpers shared by the popup and the background (tested in tests/unit.mjs).

export function fmtSize(b) {
  if (!b) return '';
  const u = ['B', 'KB', 'MB', 'GB'];
  let i = 0;
  while (b >= 1024 && i < u.length - 1) { b /= 1024; i++; }
  return `${b.toFixed(i > 1 ? 1 : 0)} ${u[i]}`;
}

/**
 * Default quality for a page video: the user's last choice when it fits this video.
 * opts: menu options ({value:'v1080'|'v0'|'mp3'|'m4a'} or '-'); last: the stored choice.
 * A remembered height picks the highest available height at or below it, else the lowest one.
 */
export function pickQuality(opts, last) {
  const list = opts.filter((o) => o !== '-');
  if (!list.length) return '';
  if (!last) return list[0].value;
  if (list.some((o) => o.value === last)) return last;
  const want = /^v(\d+)$/.exec(last)?.[1];
  const vids = list.filter((o) => /^v\d+$/.test(o.value) && o.value !== 'v0').map((o) => Number(o.value.slice(1)));
  if (want && vids.length) {
    const fit = vids.filter((h) => h <= Number(want));
    return 'v' + (fit.length ? Math.max(...fit) : Math.min(...vids));
  }
  return list[0].value;
}

/**
 * Speed limit as typed → yt-dlp's form ("2M", "500K", "1.5M"), '' for no limit, null when it isn't one.
 * Forgiving: "2 mb", "2MB/s", "500kb", "1,5m", "٢م" all work.
 */
export function parseRate(input) {
  let v = String(input ?? '').trim();
  if (!v) return '';
  v = v.replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
    .replace(/\s+/g, '').replace(',', '.').replace(/(\/s|ps|\/ث)$/i, '')
    .replace(/^(\d+(?:\.\d+)?)(ك|كيلو)(بايت)?$/i, '$1K').replace(/^(\d+(?:\.\d+)?)(م|ميجا|ميغا)(بايت)?$/i, '$1M');
  const m = /^(\d+(?:\.\d+)?)([kmg])?(i?b)?$/i.exec(v);
  if (!m) return null;
  const n = Number(m[1]);
  if (!(n > 0)) return null;
  const unit = (m[2] || '').toUpperCase();
  // plain numbers are bytes per second to yt-dlp: below 10 KB/s is almost surely a typo
  if (!unit && n < 10240) return null;
  return String(n) + unit;
}

/** compare versions as numbers ("0.13.1" > "0.8.0"); a "-beta" suffix counts as before the release */
export function cmpVer(a, b) {
  const parse = (v) => { const [core, pre] = String(v || '').replace(/^v/, '').split('-'); const n = core.split('.').map((x) => parseInt(x, 10) || 0); return [n[0] || 0, n[1] || 0, n[2] || 0, pre ? 0 : 1]; };
  const pa = parse(a), pb = parse(b);
  for (let i = 0; i < 4; i++) { const d = (pa[i] ?? 0) - (pb[i] ?? 0); if (d) return d; }
  return 0;
}

// ───────── quick clips: the last (or next) N seconds of the video, from where it's playing ─────────
export function quickRange(mode, secs, t, dur) {
  if (!(secs > 0) || !(dur > 0) || !(t >= 0)) return null;
  const r10 = (x) => Math.round(x * 10) / 10;
  const r = mode === 'next' ? { start: r10(t), end: r10(Math.min(dur, t + secs)) } : { start: r10(Math.max(0, t - secs)), end: r10(Math.min(dur, t)) };
  return r.end - r.start >= 1 ? r : null; // less than a second: at the very start / end of the video
}
