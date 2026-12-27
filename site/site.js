// Hudhud landing page: language + theme switching, release info.
// Arabic copy lives in index.html; English copy lives here. Donation links are edited in index.html.
const REPO = 'omaressamre/hudhud';

const EN = {
  skip: 'Skip to content',
  name: 'Hudhud',
  navFeatures: 'Features', navHow: 'How it works', navDownload: 'Download', navFaq: 'FAQ',
  otherLang: 'عربي',
  toggleTheme: 'Toggle dark mode',
  eyebrow: 'Free · No ads · For Chrome and Edge',
  heroTitle: 'Saw a video?<br><em>Hudhud</em> saves it.',
  heroLead: 'An extension that spots the videos on a page while you watch and downloads them in one click: YouTube and playlists, Facebook and Instagram stories, and HLS streams as a regular MP4.',
  ctaGet: 'Get Hudhud', ctaHow: 'How do I install it?',
  howVid: 'Step-by-step install in about a minute (Windows · Chrome and Edge)',
  tick1: 'Arabic and English', tick2: 'Dark mode', tick3: 'Collects no data',
  shotAlt: 'The Hudhud popup showing a YouTube video ready to download and three downloads in progress',
  featTitle: 'Everything you need to keep a video',
  f1t: 'Finds it for you', f1d: 'Play the video and the icon lights up. No hunting for links, no developer tools.',
  f2t: 'YouTube and playlists', f2d: 'Pick any quality up to 4K, or grab the whole playlist at once. (With the helper.)',
  f3t: 'Stories, with sound', f3d: 'Facebook and Instagram stories arrive as separate video and audio — Hudhud merges them into one file, right in the browser.',
  f4t: 'HLS to MP4', f4d: 'Segmented streams are stitched together and converted to MP4 on your computer. Nothing is uploaded anywhere.',
  f5t: 'MP3 and subtitles', f5d: 'Download just the audio, and save subtitles, the thumbnail and metadata alongside the video if you like.',
  f6t: 'Private by design', f6d: 'No accounts, no tracking, no ads. Everything happens on your computer.',
  howTitle: 'Three steps and you’re set',
  s1t: 'Download Hudhud and run the installer', s1d: 'One file with the extension and the helper. Unzip it and run the installer; it fetches the rest. No admin rights needed.',
  s1warn: 'Windows or macOS warned you? That’s normal, here’s how to continue',
  s2t: 'Add the extension to your browser', s2d: 'A guide opens by itself: turn on “Developer mode” and pick the Hudhud folder. You do this once; after that, updates are one click inside the extension.',
  s3t: 'Press download', s3d: 'Open any video, click the Hudhud icon and pick a quality. The file lands in your Downloads folder.',
  dlTitle: 'Download', dlSub: 'Hudhud isn’t in the Chrome Web Store — you get it straight from here. Latest release:',
  dlMain: 'Download Hudhud', dlMainSub: 'Extension + helper · Chrome · Edge · Brave',
  dlExtOnly: 'Just the extension, without the helper (advanced)',
  dlWarn: 'Windows, macOS or your antivirus warned you? Why, and how to continue',
  ffSub: 'Signed add-on that updates itself. For YouTube, also get the helper for your system above.',
  edgeTitle: 'From the Microsoft Edge store', edgeSub: 'One click from the store, and it updates itself. For YouTube and clips, get the helper for your system above and run it; no need to add the extension again.',
  ffMain: 'Add Hudhud to Firefox', ffMainSub: 'Then get the helper below for YouTube and playlists',
  osWin: 'install.bat', osMac: 'install.command', osLinux: 'bash install.sh',
  dlNote: 'The helper uses yt-dlp, ffmpeg and Deno, downloaded from their official sources during install.',
  drm: '<strong>Hudhud doesn’t break copy protection.</strong> Encrypted (DRM) videos such as Netflix or Shahid are recognised and skipped.',
  supTitle: 'Hudhud is free, and will stay free',
  supSub: 'If it saves you time, you can help us keep working on it. Every bit counts.',
  faqTitle: 'Frequently asked',
  q1: 'Is it really free?', a1: 'Yes — completely free and ad-free. The code is open under the GPL-3.0 license.',
  q2: 'Why isn’t it in the Chrome Web Store?', a2: 'The Chrome Web Store doesn’t allow extensions that download from YouTube, so we publish it here. Installing takes a minute.',
  q3: 'Do I need the helper?', a3: 'The installer sets up both, which is the easiest way. The extension alone downloads direct videos, stories and HLS; the helper adds YouTube, playlists, MP3, subtitles and many more sites.',
  q7: 'The update button says “Get the update”, not “Update now”?',
  a7: 'That means Chrome loads Hudhud from another folder (usually the one you unzipped) instead of the Hudhud folder, and one-click updates only work from the Hudhud folder. Open <code>chrome://extensions</code>, remove Hudhud, click “Load unpacked” and pick: on Windows <code>%LOCALAPPDATA%\\Hudhud\\extension</code>, on macOS <code>~/Library/Application Support/Hudhud/extension</code>, on Linux <code>~/.local/share/hudhud/extension</code>. Hudhud also shows this path inside the extension with a “Copy path” button. You only do this once; after that every update is one click.',
  q8: 'Windows says “Windows protected your PC”?',
  a8: 'That’s Windows SmartScreen. It shows up for any new program that isn’t signed with a paid certificate; it doesn’t mean there’s a virus. Click <strong>More info</strong>, then <strong>Run anyway</strong>. If you see “The publisher could not be verified”, click <strong>Run</strong>. Also make sure you extracted the zip first: right-click it → <strong>Extract All</strong>, then run <code>install.bat</code> from the new folder, not from inside the zip.',
  q9: 'My antivirus says the helper is a virus?',
  a9: 'That’s a false positive. It happens a lot with new unsigned programs, especially ones written in Go like the helper. The helper only downloads videos, and all of its code is open on GitHub. You can check for yourself: upload the file to <a href="https://www.virustotal.com/">VirusTotal</a>, or compare its fingerprint with <code>SHA256SUMS.txt</code> on the release page. If your antivirus removed it, restore it from quarantine, add the Hudhud folder to the exclusions, and tell us on <a href="https://github.com/omaressamre/hudhud/issues/new?template=bug.yml">GitHub</a> so we can report it to the vendor.',
  q10: 'macOS says install.command can’t be opened?',
  a10: 'macOS blocks files from developers that aren’t registered with Apple. Open <strong>System Settings → Privacy &amp; Security</strong>, scroll down to the message about <code>install.command</code>, click <strong>Open Anyway</strong> and confirm with your password. On older macOS versions you can instead right-click the file → <strong>Open</strong>. You only do this once; the installer unblocks the rest of Hudhud’s files itself.',
  q6: 'How do I update Hudhud?', a6: 'When a new version is out, an “Update now” button appears inside the extension. It updates the extension and the helper together in under a minute.',
  q4: 'Does it work on Edge and Brave?', a4: 'Yes, on any Chromium browser: Chrome, Edge, Brave, Vivaldi.',
  q5: 'Is it safe?', a5: 'The helper installs for your user only, without admin rights, and only talks to our extension. All the code is open for you to review.',
  privacy: 'Privacy',
  legal: 'Hudhud is just a tool. You’re responsible for what you download, and for respecting its owners’ rights and each site’s terms.',
  version: (v) => `Version ${v}`,
  title: 'Hudhud — download any video from your browser',
};
const AR_EXTRA = { version: (v) => `الإصدار ${v}`, title: 'هدهد · Hudhud — نزّل أي فيديو من المتصفح' };

const root = document.documentElement;
const AR = {};
const save = (k, v) => { try { const s = JSON.parse(localStorage.getItem('hh-site') || '{}'); s[k] = v; localStorage.setItem('hh-site', JSON.stringify(s)); } catch (e) {} };

function snapshotArabic() {
  document.querySelectorAll('[data-i18n]').forEach((el) => { AR[el.dataset.i18n] ??= el.innerHTML; });
  document.querySelectorAll('[data-i18n-aria]').forEach((el) => { AR[el.dataset.i18nAria] ??= el.getAttribute('aria-label'); });
  document.querySelectorAll('[data-i18n-alt]').forEach((el) => { AR[el.dataset.i18nAlt] ??= el.getAttribute('alt') || 'نافذة هدهد'; });
}

function applyLang(lang) {
  const dict = lang === 'en' ? EN : AR;
  root.lang = lang; root.dir = lang === 'ar' ? 'rtl' : 'ltr';
  document.querySelectorAll('[data-i18n]').forEach((el) => { const v = dict[el.dataset.i18n]; if (v != null) el.innerHTML = v; });
  document.querySelectorAll('[data-i18n-aria]').forEach((el) => el.setAttribute('aria-label', dict[el.dataset.i18nAria]));
  document.querySelectorAll('[data-i18n-alt]').forEach((el) => el.setAttribute('alt', dict[el.dataset.i18nAlt]));
  document.title = (lang === 'en' ? EN : AR_EXTRA).title;
  updateShot(); updateVersion(); setOsName(); setFirefoxMain();
}

function updateShot() {
  document.querySelectorAll('[data-shot]').forEach((img) => { img.src = `assets/popup-${root.lang}-${root.dataset.theme}.webp`; });
}

let release = null;
const OSNAME = { windows: 'Windows', macos: 'macOS', linux: 'Linux' };
const OSNAME_AR = { windows: 'ويندوز', macos: 'ماك', linux: 'لينكس' };
let detectedOs = '';
function setOsName() {
  const el = document.querySelector('[data-osname]');
  if (el && detectedOs) el.textContent = root.lang === 'en' ? 'for ' + OSNAME[detectedOs] : 'ل' + OSNAME_AR[detectedOs];
}
function updateVersion() {
  const el = document.querySelector('small[data-release]');
  if (!el || !release || document.querySelector('[data-bundle][data-firefox]')) return;
  const base = root.lang === 'en' ? EN.dlMainSub : AR.dlMainSub;
  el.textContent = `${base} · ${(root.lang === 'en' ? EN : AR_EXTRA).version(release.tag)}`;
}

async function loadRelease() {
  try {
    const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } });
    if (!r.ok) return;
    const j = await r.json();
    const assets = j.assets || [];
    const find = (re) => assets.find((a) => re.test(a.name));
    release = { tag: String(j.tag_name || '').replace(/^v/, '') };
    const ext = find(/^hudhud-v[\d.]+-extension-only\.zip$/) || find(/^hudhud-extension-.*\.zip$/);
    if (ext) document.querySelector('[data-extonly]').href = ext.browser_download_url;
    document.querySelectorAll('.os-card').forEach((card) => {
      // Windows: the setup with a window when the release has one (from 0.16), else the zip
      const a = (card.dataset.os === 'windows' && find(/^Hudhud-Setup\.exe$/)) || find(new RegExp(`^hudhud-v[\\d.]+-${card.dataset.os}\\.zip$`));
      if (a && /\.exe$/.test(a.name)) { const sm = card.querySelector('small'); sm.removeAttribute('data-i18n'); sm.textContent = 'Hudhud-Setup.exe'; }
      if (a) card.href = a.browser_download_url;
    });
    const mine = document.querySelector('.os-card.mine');
    const main = document.querySelector('[data-bundle]');
    if (mine && !main.dataset.firefox) main.href = mine.href;
    updateVersion();
  } catch (e) { /* offline or rate-limited: keep the releases page link */ }
}

function markOs() {
  const ua = navigator.userAgent;
  const os = /Windows/.test(ua) ? 'windows' : /Mac OS X/.test(ua) ? 'macos' : /Linux|X11/.test(ua) ? 'linux' : '';
  const card = os && document.querySelector(`.os-card[data-os="${os}"]`);
  if (card) {
    card.classList.add('mine');
    document.querySelector('[data-bundle]').href = card.href;
    detectedOs = os; setOsName();
  }
}

const IS_FIREFOX = /Firefox\//.test(navigator.userAgent);
async function showFirefox() {
  const card = document.querySelector('[data-firefox]');
  try {
    const r = await fetch('firefox/hudhud.xpi', { method: 'HEAD' });
    if (!r.ok) return;
  } catch { return; }
  card.hidden = false;
  if (IS_FIREFOX) {
    const main = document.querySelector('[data-bundle]');
    main.href = card.href;
    main.dataset.firefox = '1';
    setFirefoxMain();
  }
}
function setFirefoxMain() {
  const main = document.querySelector('[data-bundle][data-firefox]');
  if (!main) return;
  const en = root.lang === 'en';
  main.querySelector('strong').textContent = en ? EN.ffMain : 'أضف هدهد لفايرفوكس';
  main.querySelector('small').textContent = en ? EN.ffMainSub : 'وبعدها نزّل المساعد من تحت عشان يوتيوب والبلاي ليستات';
}

function hidePlaceholders() {
  document.querySelectorAll('[data-donate]').forEach((a) => { if (/INSTAPAY_HANDLE|example\.com/.test(a.href)) a.hidden = true; });
}

snapshotArabic();
if (root.lang === 'en') applyLang('en'); else updateShot();
markOs(); hidePlaceholders(); loadRelease(); showFirefox();

document.getElementById('lang').addEventListener('click', () => {
  const next = root.lang === 'ar' ? 'en' : 'ar';
  applyLang(next); save('lang', next);
  const u = new URL(location.href); u.searchParams.delete('lang'); history.replaceState(null, '', u);
});
document.getElementById('theme').addEventListener('click', () => {
  const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
  root.dataset.theme = next; save('theme', next); updateShot();
});

// links to #warnings open that FAQ entry
function openHashedDetails() {
  const d = location.hash && document.getElementById(location.hash.slice(1));
  if (d && d.tagName === 'DETAILS') { d.open = true; d.scrollIntoView({ block: 'start' }); }
}
window.addEventListener('hashchange', openHashedDetails);
openHashedDetails();
