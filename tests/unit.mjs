import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
const HERE = fileURLToPath(new URL('.', import.meta.url));
const L = HERE + '../extension/lib/';
const SITE = process.env.HH_SITE || HERE + '.fixtures/site';
const REMUX = process.env.HH_REMUX || HERE + '.fixtures/remux';
const { classify, itemId, extFor, socialVideo } = await import(L + 'detect.js');
// a single Facebook / Instagram video's page gets a page card; feeds, profiles and photos-only links don't
for (const [u, want] of [
  ['https://www.instagram.com/reel/C9abcDEF12/', 'ig-C9abcDEF12'], ['https://www.instagram.com/reels/C9abcDEF12/', 'ig-C9abcDEF12'],
  ['https://www.instagram.com/p/C9abcDEF12/?igsh=x', 'ig-C9abcDEF12'], ['https://www.instagram.com/someone/reel/C9abcDEF12/', 'ig-C9abcDEF12'],
  ['https://www.facebook.com/reel/1234567890', 'fb-1234567890'], ['https://m.facebook.com/watch/?v=1234567890', 'fb-1234567890'],
  ['https://www.facebook.com/somepage/videos/1234567890/', 'fb-1234567890'], ['https://www.facebook.com/somepage/videos/a-title/1234567890', 'fb-1234567890'],
  ['https://www.instagram.com/', null], ['https://www.instagram.com/someone/', null], ['https://www.facebook.com/', null],
  ['https://www.facebook.com/watch/', null], ['https://www.facebook.com/groups/1234567890', null], ['https://example.com/reel/C9abcDEF12/', null],
]) assert.equal(socialVideo(u)?.id ?? null, want, u);
const { parseM3U8 } = await import(L + 'hls.js');
const { buildBaseName, buildPath, findRule, sanitizeSegment } = await import(L + 'naming.js');
const H = (o) => Object.entries(o).map(([name, value]) => ({ name, value }));

assert.equal(classify('https://a.com/v.mp4', H({ 'Content-Type': 'video/mp4', 'Content-Length': '5000000' })).kind, 'direct');
assert.equal(classify('https://a.com/v.mp4', H({ 'Content-Type': 'video/mp4', 'Content-Length': '5000' })), null);
assert.equal(classify('https://a.com/v', H({ 'Content-Type': 'video/mp4', 'Content-Range': 'bytes 0-1/90000000' })).size, 90000000);
assert.equal(classify('https://a.com/x/master.m3u8?t=1', []).kind, 'hls');
assert.equal(classify('https://a.com/p', H({ 'content-type': 'application/dash+xml' })).kind, 'dash');
assert.equal(classify('https://a.com/seg1.ts', H({ 'content-type': 'video/mp2t' })), null);
assert.equal(classify('https://r1.googlevideo.com/videoplayback?x', H({ 'content-type': 'video/mp4' })), null);
assert.equal(classify('https://a.com/page.html', H({ 'content-type': 'text/html' })), null);
assert.equal(itemId('https://a.com/v.mp4?range=0-100'), itemId('https://a.com/v.mp4?range=500-900'));
assert.equal(extFor('https://a.com/v.webm?x', 'video/webm'), 'webm');
assert.equal(extFor('https://a.com/v', 'video/mp4'), 'mp4');

const master = `#EXTM3U
#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="aud",NAME="ar",URI="audio/ar.m3u8"
#EXT-X-STREAM-INF:BANDWIDTH=800000,RESOLUTION=640x360,CODECS="avc1.4d401e,mp4a.40.2"
360/index.m3u8
#EXT-X-STREAM-INF:BANDWIDTH=5000000,RESOLUTION=1920x1080
1080/index.m3u8`;
const m = parseM3U8(master, 'https://cdn.x.com/v/master.m3u8');
assert.equal(m.type, 'master');
assert.equal(m.variants[0].height, 1080);
assert.equal(m.variants[0].url, 'https://cdn.x.com/v/1080/index.m3u8');
assert.equal(m.audio[0].url, 'https://cdn.x.com/v/audio/ar.m3u8');
const media = parseM3U8('#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="k"\n#EXTINF:10.0,\na.ts\n#EXTINF:5.5,\nb.ts\n#EXT-X-ENDLIST', 'https://x/');
assert.deepEqual([media.type, media.duration, media.segments, media.encrypted, media.live], ['media', 16, 2, 'AES-128', false]);
assert.equal(parseM3U8('<html>', 'https://x/'), null);

assert.equal(sanitizeSegment('a/b:c*?"<>|. '), 'a b c');
assert.equal(sanitizeSegment('CON'), '_CON');
const rules = [{ match: 'example.com', template: '%hostname - %title', directory: 'Ex/../Sub', replace: [{ from: '/\\s*\\|\\s*Example$/', to: '' }] }];
const r = findRule(rules, 'https://www.example.com/watch/1');
assert.ok(r);
assert.equal(findRule(rules, 'https://notexample.com/'), null);
const name = buildBaseName({ title: 'فيلم: الحلقة 1 | Example', pageUrl: 'https://www.example.com/w' }, {}, r);
assert.equal(name, 'example.com - فيلم الحلقة 1');
assert.equal(buildPath(name, 'mp4', { subdir: 'Videos' }, r), 'Videos/Ex/Sub/example.com - فيلم الحلقة 1.mp4');
assert.equal(Array.from(buildBaseName({ title: 'ا'.repeat(100) }, { maxLength: 64 }, null)).length, 64);
assert.equal(buildBaseName({ title: '' }, {}, null), 'video');
console.log('detect + naming tests passed');

// ── the shipped manifest never opens the test bridge (only tests/firefox_e2e.py adds it to a copy)
assert.equal(JSON.parse(fs.readFileSync(HERE + '../extension/manifest.json', 'utf8')).hudhud_test_bridge, undefined, 'test bridge in the shipped manifest');

// ── string tables: a key written twice silently drops the first one
for (const f of ['../scripts/strings.mjs', ...['es', 'fr', 'pt_BR', 'tr'].map((l) => `../scripts/i18n/${l}.mjs`)]) {
  const seen = new Set();
  for (const m of fs.readFileSync(HERE + f, 'utf8').matchAll(/^  ([A-Za-z0-9_]+):/gm)) {
    assert.ok(!seen.has(m[1]), `${f}: "${m[1]}" is written twice`);
    seen.add(m[1]);
  }
}

// ── locales: same keys in every language, placeholders match
const loc = (l) => JSON.parse(fs.readFileSync(HERE + `../extension/_locales/${l}/messages.json`, 'utf8'));
const ar = loc('ar'), en = loc('en');
assert.deepEqual(Object.keys(ar).sort(), Object.keys(en).sort());
for (const k of Object.keys(ar)) {
  const ph = (s) => (s.match(/\$\d/g) || []).sort().join();
  assert.equal(ph(ar[k].message), ph(en[k].message), `placeholders differ in ${k}`);
}
// other languages: every key except Arabic-only plural forms, same placeholders as English, listed in LANGS
const { LANGS, resolveLang } = await import(L + 'i18n.js');
const dirs = fs.readdirSync(HERE + '../extension/_locales').sort();
assert.deepEqual(dirs, Object.keys(LANGS).sort(), 'LANGS and _locales folders differ');
for (const l of dirs.filter((d) => d !== 'ar' && d !== 'en')) {
  const m = loc(l);
  assert.deepEqual(Object.keys(m).sort(), Object.keys(en).filter((k) => !/_(two|few|many)$/.test(k)).sort(), `${l} keys`);
  for (const k of Object.keys(m)) {
    const ph = (s) => (s.match(/\$\d/g) || []).sort().join();
    assert.equal(ph(m[k].message), ph(en[k].message), `${l}: placeholders differ in ${k}`);
    assert.ok(m[k].message.trim(), `${l}: empty ${k}`);
  }
}
assert.equal(resolveLang('fr', 'ar-EG'), 'fr');
assert.equal(resolveLang('auto', 'ar-EG'), 'ar');
assert.equal(resolveLang('auto', 'pt-PT'), 'pt_BR');
assert.equal(resolveLang('auto', 'es-419'), 'es');
assert.equal(resolveLang('auto', 'de-DE'), 'en');
assert.equal(resolveLang('xx', 'tr'), 'tr');
const manifest = JSON.parse(fs.readFileSync(HERE + '../extension/manifest.json', 'utf8'));
for (const m of JSON.stringify(manifest).match(/__MSG_(\w+)__/g)) assert.ok(en[m.slice(6, -2)], m);
console.log('locale tests passed');

// ── Firefox manifest
const { firefoxManifest, GECKO_ID } = await import('../scripts/firefox-manifest.mjs');
const ff = firefoxManifest(manifest);
assert.equal(ff.browser_specific_settings.gecko.id, GECKO_ID);
assert.deepEqual(ff.background, { scripts: ['background.js'], type: 'module' });
assert.ok(!ff.key && !ff.minimum_chrome_version && !ff.permissions.includes('offscreen'));
assert.ok(ff.permissions.includes('nativeMessaging') && ff.version === manifest.version);
console.log('firefox manifest tests passed');

// ── diagnostics: no personal data
const { scrubError, browserName, formatDiagnostics } = await import(L + 'diagnostics.js');
const scrubbed = scrubError('ERROR: https://www.youtube.com/watch?v=abc123 failed writing C:\\Users\\Omar\\Videos\\my clip.mp4 and /home/omar/x.mp4 for a@b.com');
assert.ok(!/abc123|Omar|omar|a@b\.com|watch/.test(scrubbed), scrubbed);
assert.ok(scrubbed.includes('<url www.youtube.com>') && scrubbed.includes('<path>') && scrubbed.includes('<email>'), scrubbed);
assert.equal(scrubError(''), '');
assert.equal(browserName({ ua: 'Mozilla/5.0 Chrome/131.0.0.0 Safari/537.36 Edg/131.0.2903.70' }), 'Edge 131.0.2903.70');
assert.equal(browserName({ brands: [{ brand: 'Google Chrome', version: '131' }] }), 'Chrome 131');
assert.equal(browserName({ ua: 'Chrome/131.0.0.0', isBrave: true }), 'Brave (Chromium 131.0.0.0)');
assert.equal(browserName({ firefox: '133.0' }), 'Firefox 133.0');
const diag = formatDiagnostics({
  extVersion: '0.9.6', browser: 'Chrome 131', os: 'win', arch: 'x86-64', uiLang: 'ar', managed: true, firefox: false,
  helper: { version: '0.9.6', ytdlp: '2026.11.01', ffmpeg: true, deno: false, os: 'windows', defaultDir: 'C:\\Users\\Omar\\Downloads', extDir: 'C:\\Users\\Omar\\AppData\\Local\\Hudhud\\extension', installId: 'secret-id' },
  settings: { defaultEngine: 'native', maxConcurrent: 3, hlsToMp4: true },
  lastError: { error: 'HTTP 403 on https://x.com/a/b', engine: 'native', kind: 'page', host: 'x.com', at: 0 },
  earlierErrors: [{ error: 'ERROR: [TikTok] 7312: Unable to extract C:\\Users\\Aly Ali\\x.mp4', engine: 'native', kind: 'page', host: 'www.tiktok.com', at: 0 }],
});
assert.ok(diag.includes('Helper: 0.9.6') && diag.includes('Deno: no') && diag.includes('One-click updates: yes') && diag.includes('<url x.com>'), diag);
assert.ok(!/Omar|secret-id|AppData|Aly Ali|7312/.test(diag), diag);
assert.ok(diag.includes('Earlier error (native, page, www.tiktok.com)'), diag);
assert.ok(formatDiagnostics({ extVersion: '1', browser: 'x', os: 'mac', helper: null }).includes('Helper: not connected'));
assert.equal(scrubError('ERROR: [youtube] dQw4w9WgXcQ: Sign in to confirm'), 'ERROR: [youtube] <id>: Sign in to confirm');
assert.equal(scrubError('ERROR: unable to write C:\\Users\\Aly\\My Videos\\lecture 3.mp4: No space left on device'), 'ERROR: unable to write <path>: No space left on device');
assert.equal(scrubError("can't open /home/aly/my clips/part two.mkv: denied"), "can't open <path>: denied");
console.log('diagnostics tests passed');

// ── friendly errors
const { classifyError, friendlyError } = await import(L + 'errors.js');
const K = (e) => classifyError(e).key;
assert.equal(K('ERROR: [youtube] abc: Sign in to confirm you’re not a bot\n← افتح الموقع في المتصفح وسجّل دخول'), 'errSignIn');
assert.equal(K('ERROR: [youtube] abc: Sign in to confirm your age. This video may be inappropriate for some users.'), 'errAge');
assert.equal(K('ERROR: [youtube] abc: Private video. Sign in if you\'ve been granted access'), 'errPrivate');
assert.equal(K('ERROR: [youtube] abc: Video unavailable. This video has been removed by the uploader'), 'errUnavailable');
assert.equal(K('ERROR: [youtube] abc: The uploader has not made this video available in your country'), 'errGeo');
assert.equal(K('ERROR: [youtube] abc: This live event will begin in 3 hours.'), 'errLiveNotStarted');
assert.equal(K('ERROR: [youtube] abc: Join this channel to get access to members-only content'), 'errMembers');
assert.equal(K('WARNING: n challenge solving failed: JavaScript runtime\n→ YouTube needs Deno: run install.bat again.'), 'errNeedDeno');
assert.equal(K('ERROR: [youtube] abc: Requested format is not available'), 'errUpdateYtdlp');
assert.equal(K('ERROR: Unsupported URL: https://x.com'), 'errUnsupported');
assert.equal(K('ffmpeg is missing, run install.sh again'), 'errToolMissing');
assert.equal(K('ERROR: unable to download video data: HTTP Error 403: Forbidden'), 'errForbidden');
assert.equal(K('ERROR: HTTP Error 429: Too Many Requests'), 'errTooMany');
assert.equal(K('SERVER_FORBIDDEN'), 'errForbidden');
assert.equal(K('NETWORK_FAILED'), 'errNetwork');
assert.equal(K('FILE_NO_SPACE'), 'errDiskFull');
assert.equal(K('ERROR: unable to write <x>: [Errno 28] No space left on device'), 'errDiskFull');
assert.equal(K('FILE_ACCESS_DENIED'), 'errAccess');
assert.equal(K('FILE_NAME_TOO_LONG'), 'errNameLong');
assert.equal(K('FILE_VIRUS_INFECTED'), 'errBlocked');
assert.equal(K('CRASH'), 'errBrowserClosed');
assert.equal(K('ERROR: something weird happened'), null);
const tt = (k, a) => `<${k}${a ? ':' + a : ''}>`;
assert.equal(friendlyError('ERROR: something weird', tt), '<errUnknown>');
assert.equal(friendlyError('Lost the helper connection (the file may still have finished)', tt), 'Lost the helper connection (the file may still have finished)');
assert.equal(friendlyError('انقطع الاتصال بالمساعد', tt), 'انقطع الاتصال بالمساعد');
assert.equal(friendlyError('yt-dlp مش موجود', tt, 'install.bat'), '<errToolMissing:install.bat>');
assert.equal(friendlyError('', tt), '<jobStopped>');
console.log('error tests passed');

// ── changelog → release notes → update banner
const { notesFor, changelogSection } = await import(L + 'changelog.js');
const cl = fs.readFileSync(HERE + '../CHANGELOG.md', 'utf8');
const ver = manifest.version;
const sec = changelogSection(cl, ver);
assert.ok(sec, `CHANGELOG.md needs a section for ${ver}`);
assert.ok(notesFor(sec, 'ar').length && notesFor(sec, 'en').length, `CHANGELOG ${ver} needs English and Arabic points`);
assert.ok(/[؀-ۿ]/.test(notesFor(sec, 'ar')[0]) && !/[؀-ۿ]/.test(notesFor(sec, 'en')[0]));
assert.deepEqual(notesFor('### English\n- a\n- **b**\n### العربية\n- ج', 'fr'), ['a', 'b']);
assert.deepEqual(notesFor('## What changed\n* x', 'ar'), []);
assert.equal(changelogSection('## 1.0.0\nx\n## 0.9.0\ny', '0.9.0'), 'y');
assert.equal(changelogSection('## 1.0.10\nx', '1.0.1'), '');
console.log('changelog tests passed');

// ── remembered quality, sizes
const { pickQuality, fmtSize: fsz } = await import(L + 'format.js');
const qo = (hs, audio = true) => [...hs.map((h) => ({ value: 'v' + h })), ...(audio ? ['-', { value: 'mp3' }, { value: 'm4a' }] : [])];
assert.equal(pickQuality(qo([1080, 720, 360]), undefined), 'v1080');
assert.equal(pickQuality(qo([1080, 720, 360]), 'v720'), 'v720');
assert.equal(pickQuality(qo([1080, 480, 360]), 'v720'), 'v480');   // nearest below
assert.equal(pickQuality(qo([2160, 1440]), 'v720'), 'v1440');       // nothing below → lowest
assert.equal(pickQuality(qo([1080, 720]), 'mp3'), 'mp3');
assert.equal(pickQuality(qo([1080], false), 'mp3'), 'v1080');
assert.equal(pickQuality(qo([0]), 'v720'), 'v0');                    // not probed yet: "best"
assert.equal(fsz(52000000), '49.6 MB');
const { parseRate, cmpVer, quickRange } = await import(L + 'format.js');
{
  const { buildBaseName, sanitizeSegment } = await import(L + 'naming.js');
  // a title with "$&" / "%date" stays as written; direction marks and reserved names are defused
  assert.equal(buildBaseName({ title: "Price $& and $' end %date", pageUrl: 'https://x.test/a', url: 'https://x.test/v.mp4' }, { nameTemplate: '%title' }), "Price $& and $' end %date");
  assert.equal(sanitizeSegment('abc\u202Egpj.exe'), 'abcgpj.exe');
  assert.equal(sanitizeSegment('CON.txt'), '_CON.txt');
}
// versions compare as numbers: 0.13.1 is newer than 0.8.0 (a text compare says the opposite)
for (const [a, b, sign] of [['0.13.1', '0.8.0', 1], ['0.8.0', '0.13.1', -1], ['1.0.0', '1.0.0', 0], ['v0.14.0', '0.13.9', 1], ['0.14.0-beta', '0.14.0', -1], ['0.14.0', '0.14', 0]]) assert.equal(Math.sign(cmpVer(a, b)), sign, a + ' vs ' + b);
// quick clips: the last / next N seconds from where the video is, inside the video, at least 1 s
assert.deepEqual(quickRange('last', 30, 40, 125), { start: 10, end: 40 });
assert.deepEqual(quickRange('last', 30, 12.34, 125), { start: 0, end: 12.3 });
assert.deepEqual(quickRange('next', 30, 40, 125), { start: 40, end: 70 });
assert.deepEqual(quickRange('next', 60, 100, 125), { start: 100, end: 125 });
assert.equal(quickRange('last', 30, 0.4, 125), null); // at the very start
assert.equal(quickRange('next', 30, 124.8, 125), null); // at the very end
assert.equal(quickRange('last', 0, 40, 125), null);
assert.equal(quickRange('last', 30, 40, 0), null);
for (const [a, b] of [['', ''], ['2M', '2M'], ['2 mb', '2M'], ['500kb', '500K'], ['1,5m', '1.5M'], ['2MB/s', '2M'], ['1G', '1G'], ['٢م', '2M'], ['3s', null], ['abc', null], ['0', null], ['5', null], ['M', null], ['2MM', null]]) assert.equal(parseRate(a), b, a);
console.log('quality tests passed');
