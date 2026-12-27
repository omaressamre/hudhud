# Hudhud — handoff

Snapshot: **2026-12-09, v0.13.0**. Give this file to the next Claude session first. It explains where the project stands, how to work on it, and what's left.

> **ملخص للمستخدم:** الملف ده بيشرح لأي محادثة جديدة مع Claude كل حاجة عن هدهد: الكود، والقرارات اللي خدناها، وإزاي بنطلّع إصدار، وإيه اللي فاضل. ابدأ المحادثة الجديدة بإنك تديها لينك الريبو وتقولها تقرا `docs/HANDOFF.md`.

---

## 1. What Hudhud is

A free video-downloader browser extension (Arabic name هدهد, "hoopoe"), a private rebuild of the Video DownloadHelper idea:

- **Extension (MV3)** for Chrome, Edge and Brave, and a **signed Firefox add-on**. It finds media on pages (direct files, HLS, DASH, FB/IG stories) and downloads them in the browser. HLS is remuxed to MP4 locally; stories (separate video and audio) are merged into one MP4.
- **Helper**: a Go native-messaging host (`com.hudhud.helper`) that runs **yt-dlp + ffmpeg + Deno**. It adds YouTube, playlists, MP3, subtitles and many more sites.
- **Installers** for Windows, macOS and Linux (per-user, no admin). They download the tools, register the helper with Chrome, Edge, Brave and Firefox, and copy the extension into the Hudhud folder.
- **One-click self-update** (Chrome family): the helper downloads the release, verifies it against SHA256SUMS, swaps the extension folder and its own binary, and the extension reloads itself. On Firefox, Firefox updates the add-on and the helper updates only itself.
- **Landing site** on GitHub Pages, in Arabic and English, light and dark.

### Links and IDs

| What | Value |
|---|---|
| Repo (public) | https://github.com/omaressamre/hudhud (owner GitHub user `omaressamre`) |
| Site | https://omaressamre.github.io/hudhud/ |
| Releases | https://github.com/omaressamre/hudhud/releases |
| Chrome extension ID | `gdcallopdofegjbibhflneideofehmpk` (fixed by the public `key` in `extension/manifest.json`) |
| Firefox add-on ID | `hudhud@omaressamre.github.io` (AMO internal id 3141183, **unlisted** channel) |
| Firefox update manifest | https://omaressamre.github.io/hudhud/firefox/updates.json |
| Native host name | `com.hudhud.helper` |
| Donations | InstaPay only: `https://ipn.eg/S/omaressamre/instapay` (GitHub Sponsors deliberately dropped) |
| GitHub secrets | `AMO_JWT_ISSUER`, `AMO_JWT_SECRET` (Mozilla signing keys, already set) |

---

## 2. Decisions — don't change these without asking the user

- **License GPL-3.0-only** for the code. The **name, logo and mascot are reserved** (`TRADEMARKS.md`): forks need their own name and artwork. The git history was squashed to one GPL commit before going public, so don't reintroduce MIT anywhere.
- **Never circumvent DRM.** DRM streams are detected and skipped.
- **Free, no ads, no telemetry.** The only network calls are listed in `PRIVACY.md`; keep that file true.
- **No Chrome Web Store** (it doesn't allow YouTube downloaders). Chrome users load the unpacked extension from the Hudhud folder with Developer mode on.
- **Firefox: unlisted signing** through AMO, self-hosted. We could submit to the AMO listing later; that needs the user's go-ahead.
- **Arabic first, English second.** UI copy is in Egyptian Arabic. Layout is RTL-first (logical CSS properties, `<bdi>` for mixed-direction values).
- **Extension languages:** ar, en, es, fr, pt_BR, tr (added 2026-11-26 at the user's request). ar+en live in `scripts/strings.mjs`; the others in `scripts/i18n/<lang>.mjs`, translated by Claude from the English. Every new string needs all six. Site, installers, `setup.html` and helper messages stay Arabic/English.
- **Release file names carry the version**: `hudhud-vX.Y.Z-{windows,macos,linux}.zip`, `hudhud-vX.Y.Z-extension-only.zip`, `hudhud-vX.Y.Z-firefox.xpi`. The old fixed names `hudhud-helper-{os}.zip` are still published as **copies** so helpers 0.9.0–0.9.3 can self-update. Drop them at **1.0**.
- **One version everywhere**: `extension/manifest.json` `version` must equal `helper/main.go` `Version`. The release workflow refuses a mismatch.

---

## 3. Repository map

```
extension/            MV3 extension (same source builds the Firefox add-on)
  background.js       detection, job queue, engines, notifications, menus, toolbar icon, update check, self-update
  engines/browser.js  in-browser downloads; offscreen document (Chrome) or hidden iframe (Firefox)
  engines/native.js   native messaging client (port, idle disconnect, disconnectNative)
  offscreen.js        HLS assembly (OPFS), TS→MP4, story merge, thumbnails
  lib/                detect, hls, ts2mp4, mp4merge, pair, naming, i18n (runtime, switchable), config (links), platform (IS_FIREFOX)
  ui/                 theme.css (tokens = Figma "Hudhud / Theme"), popup/options/welcome css, icons.js (SVG icons + mascot)
  popup.* options.* welcome.*   UI pages
  _locales/           GENERATED from scripts/strings.mjs — never edit by hand
helper/               Go helper: main.go (protocol, yt-dlp/ffmpeg), update.go (selfUpdate, helperOnly), lang.go (tr(ar,en))
installers/           install.{bat,ps1,sh,command}, uninstall.*, setup.html (post-install guide, bilingual)
scripts/              strings.mjs (all UI strings as key:[ar,en]), gen-locales.mjs, build.sh, fetch-fonts.sh,
                      firefox-manifest.mjs (Firefox build), firefox-updates.mjs (updates.json)
site/                 landing page (index.html + site.js + style.css), privacy.html; site/firefox/ is added at deploy
tests/                unit.mjs, run-all.sh, e2e*.py (Chrome/Playwright), firefox_e2e.py (Selenium), fixtures/gen.sh
.github/workflows/    ci.yml (quick suite + Firefox e2e), release.yml (manual), pages.yml (site)
docs/                 ARCHITECTURE.md, TESTING.md, HANDOFF.md (this file)
```

More detail: `docs/ARCHITECTURE.md`, `docs/TESTING.md`, `README.md`, `CONTRIBUTING.md`.

---

## 4. How things work (the non-obvious parts)

- **Strings:** add `key: ['عربي', 'English']` to `scripts/strings.mjs`, the same key to every `scripts/i18n/*.mjs`, and run `node scripts/gen-locales.mjs` (it fails on a missing key). Plurals use `_one/_two/_few/_many/_other`. Helper messages use `tr(ar, en)`.
- **Managed install (Chrome):** the installer writes the same random id to `<install>/install-id` and `<install>/extension/hudhud-install.json`. The extension fetches its own `hudhud-install.json` and compares it with `info().installId` from the helper. If they match, Chrome runs the copy in the Hudhud folder, so **Update now** works. If they don't, the popup shows **Get one-click updates** with the right folder path (`info().extDir`).
- **Install folders:** `%LOCALAPPDATA%\Hudhud`, `~/Library/Application Support/Hudhud`, `~/.local/share/hudhud`. Each holds the helper, tools, `install-id`, `extension/` and `setup.html`.
- **Update check:** at browser start (at most every 12 h), on install or reload, and from **Settings → About → Check for updates**. It reads GitHub `releases/latest`. On Chrome it compares the older of extension and helper; on Firefox only the helper.
- **Firefox differences:** the background is a module event page with a DOM, and `offscreen.html` runs in an iframe there. Notifications must not include a `buttons` key at all, or Firefox throws synchronously. The DNR `initiatorDomains` uses the extension's URL host (a UUID in Firefox). The helper is registered with `allowed_extensions` (Windows: `HKCU\Software\Mozilla\NativeMessagingHosts`; macOS/Linux: Mozilla's `NativeMessagingHosts` folder).
- **Download race:** small files can finish before the job stores its `downloadId`. `earlyDownloads` in `background.js` handles that, so keep it.

---

## 5. Releasing

1. Bump `version` in `extension/manifest.json` **and** `Version` in `helper/main.go`, and add a `## X.Y.Z — date` section to `CHANGELOG.md` with `### English` and `### العربية` points (short, for users). The release fails without it, and `tests/unit.mjs` checks it.
2. `tests/run-all.sh` must pass. Commit and push to `main`.
3. Start **Actions → Release → Run workflow** on `main`. From a Claude session: `gh api -X POST repos/omaressamre/hudhud/actions/workflows/release.yml/dispatches -f ref=main`.
4. The workflow:
   - checks the versions match;
   - builds all zips;
   - signs the Firefox add-on (`web-ext sign --channel=unlisted`, 2–5 min);
   - writes `updates.json`;
   - creates the tag and release `vX.Y.Z`;
   - dispatches `pages.yml`, which puts `hudhud.xpi` and `updates.json` under `site/firefox/`.

   Mozilla emails the user on each signing. That's normal, and "tentatively approved" is fine.
5. Users see **Update now** in the popup (Chrome, managed install) or get the update from Firefox.

---

## 6. Testing

- `tests/run-all.sh` (CI runs it): locales in sync, JS syntax, `tests/unit.mjs` (detection, naming, locales, Firefox manifest), `go test` (self-update: swap, checksum, legacy name, helper-only), `go vet` for linux, windows and darwin.
- `tests/run-all.sh --full` runs the Chrome e2e tests locally. It needs Chrome, Playwright, ffmpeg and a fixture site on `:8765`. The original big fixtures lived only in the old sandbox (`/home/claude/testsite`, not in the repo). `tests/fixtures/gen.sh` makes the small set for the Firefox test; `tests/fixtures/gen.sh --full` makes everything `--full` needs.
- **Firefox e2e runs in CI only** (`firefox` job in `ci.yml`, Selenium + geckodriver on ubuntu-latest). CI runs on every branch push, so you can iterate on a branch.
- `tests/e2e10.py` tests the whole one-click update against a fake release. Chrome reload only works with Developer mode on, and the test sets that pref.
- Visual checks: `tests/ui_states.py` and `tests/ui_shots.py`.

---

## 7. Notes for the next Claude session (environment gotchas)

- Clone the repo, then work in it. Push with `git -c push.negotiate=true push origin main`.
- The session proxy **blocks**: creating or pushing tags, force-push, the Actions secrets API, and the Pages settings API. That's why releases go through the **workflow dispatch** above (the workflow creates the tag).
- Package installs (`pip`, `npm`) may be blocked in the sandbox; GitHub Actions has full network. Firefox isn't in the sandbox either, so test Firefox on a branch in CI.
- Background processes die between turns, so restart the fixture server (`python3 tests/serve.py <dir> 8765 &`) before e2e runs.
- WebDriver can't script `moz-extension://` pages; `firefox_e2e.py` uses a test-only content-script bridge.
- `extension/fonts` and `site/fonts` are fetched in CI (`scripts/fetch-fonts.sh`); locally the UI falls back to system fonts.
- The Chrome **private key** (`key.pem`) that matches the manifest `key` is **not** in the repo. It's only needed to pack a `.crx`, which we don't do. The user has a copy; never commit it.

---

## 8. Status and open items

**Waiting on the user**
- [x] **One-click update confirmed on Windows** (0.9.5 → 0.9.6, Chrome). The earlier "Get the update" was Chrome loading the extension from another folder; that is now in the site FAQ and the popup points to the right folder.
- [ ] Check **Firefox** by hand: popup and options look, helper status after running the 0.9.5+ installer (registers Firefox), real YouTube, story and HLS downloads.
- [ ] Test **macOS** at all (Gatekeeper may block the unsigned helper; document the bypass).

**Next work (agreed pre-launch list)**
- [x] **"Copy diagnostics" button**: `extension/lib/diagnostics.js` (scrubs URLs to host, paths, emails), Settings → About (Copy diagnostics + Report a problem), popup error block (Report a problem). Report a problem copies the text and opens the bug form with the `diagnostics` field prefilled. Not released yet.
- [x] **GitHub issue templates**: `.github/ISSUE_TEMPLATE/{bug,feature,config}.yml` (bilingual issue forms; blank issues off, FAQ link).
- [ ] Real-site **QA matrix** (YouTube, FB, IG, TikTok, X, HLS sites × Windows/macOS × Chrome/Edge/Firefox).
- [x] Site FAQ `#warnings` (SmartScreen, antivirus false positives, macOS Gatekeeper), linked from step 1 and the download box; README note; `install.bat` stops with a message when run from inside the zip (ships in the next release).
- [x] **VirusTotal (0.9.7 `hudhud-helper.exe`, 2026-11-26):** 2/70 — Bkav Pro (`W32.Malware` generic) and Sangfor Engine Zero (ML). Microsoft, Kaspersky, ESET, Avast, Google, Malwarebytes, Sophos, Symantec: clean. Not reported (both are small heuristic engines). Re-check after big helper changes; if Microsoft ever flags it, submit at https://www.microsoft.com/wdsi/filesubmission. https://www.virustotal.com/gui/file/304d4dbf64a8616f9c180e946989a07dd78c6c8cd4802d14b0742fd2bc4b52a6
- [x] **Friendly error messages** (`lib/errors.js`) in the popup, job list and notifications, in the UI language. Unknown technical errors show `errUnknown`; the raw text stays for diagnostics.
- [x] Legal line on the site footer and the welcome page (`legalNote`).
- [x] `CHANGELOG.md` (English + Arabic per version). The release workflow publishes the version's section as the release notes; the update banner and the "updated to" banner show its points (`lib/changelog.js`).
- [x] GitHub Actions on Node 24: checkout, setup-node, setup-go @v7, configure-pages @v6, upload-pages-artifact @v5, deploy-pages @v5; Go cache off (no go.sum).
- [x] `tests/fixtures/gen.sh --full` recreates every fixture (~35 MB, ~20 s). Full run on 2026-11-26: all e2e pass; e2e6 remux and e2e7 merge IDENTICAL to ffmpeg for every case.
- [ ] At **1.0**: stop publishing the legacy `hudhud-helper-{os}.zip` copies.

**Done in 0.9.8 (from user feedback after the LinkedIn launch)**
- Real video title in the downloads list during the download (popup passes `title`; helper `--print before_dl:VSTITLE` → `title` event).
- Estimated size per quality (helper `estimateSizes`: best video of that height, mp4 preferred, + best audio; ≈ when estimated).
- Remembers the last quality (`lastQuality` in storage, `pickQuality` in `lib/format.js`).
- ▶ Play on finished jobs: Chrome `downloads.open` for browser downloads (permission `downloads.open`, removed from the Firefox build so Firefox doesn't prompt), helper `openFile` otherwise.
- Free-space check before native page downloads (helper `space` command; refuses when free < 1.1 × expected size).

**Done in 0.9.9**
- Stuck “in progress” entries (browser/helper restarted) blocked updates and couldn't be cancelled. `reconcileJobs()` in background.js checks every old in-progress entry against reality (helper `active` command, `chrome.downloads.search`, the offscreen document) at startup, when the popup opens and before a self-update; `cancelJob` always marks the entry stopped. Manual fix for older versions: service-worker console → filter `in_progress` out of `jobs` in `chrome.storage.local`.

**Done in 0.10.0**
- Audio only (MP3/M4A) on every detected item card, not only the page card: the quality menu gets “Audio only · MP3/M4A” when the helper can handle the item (not live, not DRM). `downloadDetected` forces the native engine with `audioOnly`; for split stories the native engine sends the audio URL to yt-dlp `-x`. Test: tests/e2e11.py.

**Done in 0.10.1**
- LinkedIn serves plain MP4s as `video/iso.segment`; yt-dlp's generic extractor turns that into the extension `iso.segment` and refuses it ("unusual and will be skipped"). `runYtdlp` now spots that error (`unsafeExt`) and re-runs the job with ffmpeg (`runMerge`, which now also writes MP3/M4A when `audioOnly`). Never use `--compat-options allow-unsafe-ext`: the extension would come from the server. Test: tests/isoseg.py.

**Done in 0.10.2**
- ffmpeg jobs (`runMerge`) report speed in bytes/s, an estimated total (bytes ÷ percent) and the time left, instead of ffmpeg's “1.3x”. The popup shows “downloaded / total” for every running download.

**Done in 0.10.3**
- Update check without the settings page: the popup sends `checkUpdateSoon` on open (`checkHelperUpdate(false, 30 min)`; the banner appears through the 1 s `loadJobs` poll). Toolbar icon right-click menu `hh-check-update` (contexts `action`) forces a check and opens the popup (`chrome.action.openPopup`, toast as fallback).

**Done in 0.11.0 (popup redesign, approved mockup: https://claude.ai/artifact/SspT551GwF495pkoNt8usm)**
- Outcome block → `.strip` (done / error) with a close button that writes `ackOutcome`.
- Page card: quality pill + MP3 button + more on one row, full-width Download below. MP3 button = one-off MP3 download (doesn't change the remembered quality).
- Detected items: plain meta (quality · size), action row [quality select only when there is a real choice] [MP3] [Download]; engine/name/copy stay behind a click on the title. `groupItems()` merges direct MP4s with the same title + length and different heights into one card (each quality downloads its own item id).
- With a page card, other videos fold under `.others` (state `othersOpen`, per popup).
- No-helper: `helperBanner()` = mascot + comparison grid (strings helperHero*, helperNow/With, cap*) + OS picker + hint.
- Test: tests/e2e12.py (screenshots v11_*.png in /tmp/hh-test-shots).

**Done in 0.11.1**
- `finishJob` → `handOffToHelper(j)`: a browser-engine job that ends in SERVER_FORBIDDEN / UNAUTHORIZED / BAD_CONTENT / NETWORK_INVALID_REQUEST is retried once with the helper (`req.autoHelper`), no error notification; without a helper the normal error shows. Found on TikTok (403 without the page's referer). Test: needref.html fixture in tests/e2e12.py.
- Diagnostics: `earlierErrors` (up to 3 more).
- TikTok watermark: yt-dlp already ranks the watermarked "download" formats last (`preference -2`), so helper downloads are the clean stream; the stream the web player loads (detected items) is clean too.

- Release vs Mozilla review: if AMO holds a version for review (`Approval: timeout`), release.yml publishes without the Firefox add-on. When it's approved, run **Actions → Firefox add-on** (firefox.yml + scripts/amo-fetch.mjs): it downloads the signed .xpi, adds it, updates.json and SHA256SUMS to the release and redeploys the site. Pages takes the add-on from the newest release that has one. Re-running a release checks AMO first (scripts/amo-fetch.mjs exit 0/3/4).

**Done in 0.11.2**
- Failed/canceled job cards: `.act.trash` (visible on hover / focus-within) + retry. `#btnClearFailed` in the Downloads header when 2+ failed. `removeJobs()` fades cards (`removing` set keeps them out of the 1 s refresh), sends `removeJobs`, shows `#undo` for 5 s → `restoreJobs`. Test in tests/e2e12.py.

**Done in 0.11.3**
- `startDownload`: browser engine → helper up front when `refusesBrowser(pageUrl, item.url)`: built-in list `REFUSING` (tiktok.com, tiktokcdn*) plus `refusedSites` in storage, which `handOffToHelper` adds the media host to. Avoids Chrome's Save-as dialog for the 403 HTML page.

**Done in 0.12.0**
- Popup right-click menu (`#ctx`, `openCtx`): `jobMenu(j)` by state, `videoMenu(cardActs.get(id))` for `[data-card]` (page card = 'page'), `generalMenu()` elsewhere; inputs keep the browser menu. Keyboard: arrows/Esc. Select mode (`selecting`, `#selbar`). Background `redownload` starts a job's `req` again and keeps the old job. No "delete file from disk" on purpose. Test: tests/e2e13.py.

**Done in 0.12.1**
- Popup `toast()` (#toast) replaces the old status-line `flash()` (it was redrawn every second). `checkUpdatesNow()` shows busy → result, clears `dismissedUpdate` when a new version is found.
- `parseRate()` in lib/format.js (forgiving speed parser, unit-tested); options marks a bad value (`aria-invalid`, #rateErr) and keeps the last good one.
- Update checks: every release now carries `latest.json` (scripts/latest-json.mjs: tag, body, url, assets). Extension `latestRelease()` (lib/config.js) and helper `latestRelease()` (update.go) read it first and fall back to the GitHub API. firefox.yml adds the .xpi to latest.json when it attaches it.

**Done in 0.13.0**
- Pause/resume: helper `pause` (`stopJob(id, true)`: kills yt-dlp, keeps .part; merge jobs restart), event `paused` → job state `paused`; `resumeJob` re-runs `startDownload` with `resumeOf` (same jobId). Browser downloads use chrome.downloads.pause/resume.
- Queue: helper limiter keeps an ordered `waiting` list (`acquire(id,…)`, `reorder(ids)`, cmd `reorder`). Popup shows waiting native jobs first (`queueRank`), drag to reorder, right-click Start next.
- Download all: `allTargets()` / `downloadAll(fmt)` in popup (row above items + right-click).
- Subtitles: probe returns `subs` (uploader's languages + `-orig` auto captions); page card CC button (`subsButton`), modes embed / srt / burn (`subMode` → yt-dlp `--convert-subs srt`; burn = `burnSubs()` ffmpeg pass with a plain-named copy of the .srt in the video's folder).
- Shortcut `download-video` (Alt+Shift+V) → `shortcutDownload()`; tests call `globalThis.hhShortcut`.
- Tests: e2e14 (pause/resume/queue/download all), e2e15 (subtitles, shortcut). Fake yt-dlp continues from `.part`, writes .srt and copies tests/fakebin/sample.mp4.

**Released in 0.13.1 (Dec 9)**
- YouTube: the probe starts as soon as the watch page loads in the active tab (`prefetchProbe`); the page card shows "Getting qualities…" and holds Download until the qualities arrive (max 12 s), so a download can't start in "best" by accident and CC shows in time.
- Same video again (another quality, same name): yt-dlp used to skip ("has already been downloaded") and report Done. Fixed by the job-only work names below (the old `alreadyThere`/`dupRetry` re-run was removed in the audit). Tested in e2e14.
- Single downloads now run under a job-only name (`workName`: hudhud-<jobid>) and get their real name at the end (`giveRealName`: asked name or `safeFileName(title)`, "(2)"… if taken, .srt files follow). Fixes "[WinError 5] Access is denied … Facebook.temp.mp4 -> Facebook.mp4" (two "Facebook" downloads at once, or the old file open in a player) and silent overwrites. Playlists keep yt-dlp's names. Tests: name_test.go, e2e14 "same title at once".
- The quality / CC dropdown (#menu) closes when the popup scrolls (it used to stay pinned in place over the wrong card).
- Alt+Shift+V on a page with no detected video asks yt-dlp first (`probePage`) and only downloads if it finds one; otherwise "No video on this page".
- Audit before release (Dec 9):
  - Cancel on a **paused** helper download did nothing (the card stayed paused). Now it stops, and its `.part` files are removed (new helper command `discard`). Removing a paused card from the list also cleans them after the undo window. Test: e2e16.
  - No Pause while subtitles are being burned or the file is being named (`finishing` in the helper, `!j.burning` in the popup): a pause there lost the finished work.
  - Burned subtitles: temp files are per job (`<workName>-subs.srt`, `-burn.mp4`), so two burns in one folder don't overwrite each other; data race on the duration fixed (`go test -race` clean).
  - The LinkedIn/unsafe-extension fallback now cleans this job's work files and names the result from the title.
  - `giveRealName` picks the video by the path yt-dlp reported, not by counting dots.
  - `safeFileName` trims leading dots (a title like ".video" made a hidden file).
  - Tests: edge_test.go (odd titles: emoji, RTL marks, %, [], reserved names, 400-char titles), e2e16 (pause→cancel, odd title end to end).

**On main, not released yet**
- Quick clips: on the page card (when clips are possible) a row "✂ [Last | Next] 15s 30s 1m (+ custom)": the last / next N seconds from where the page's video is now (`quickRange` in lib/format.js, ≥ 1 s, inside the video). The pick (mode + seconds) is remembered in `local.quickClip`. Shortcut **Alt+Shift+C** (`quick-clip` command, `quickClipShortcut` in background.js) does the same without the popup, on a YouTube / Facebook / Instagram video page (probes first if needed). Settings: `quickClipCustom` (extra button, seconds, 0 = none), `clipFolder` (default "Hudhud Clips", relative to the downloads folder; '' = no separate folder). Every clip and every "ready to send" video goes to `clipFolder`.
- Ready to send: quality menu "Ready for WhatsApp" (`x:whatsapp`) and "Upright for Reels / TikTok" (`x:reels`, 9:16 center crop, 720x1280). The helper downloads (≤1080p), then `exportVideo()` re-encodes to H.264/AAC MP4 aimed at ≤ 60 MB (`exportArgs`: 300–2500 kb/s by length, ≤1280 px), stage "export" with progress, replaces the original, names it "… (WhatsApp).mp4" / "(Reels)". Failure keeps the download with `warning: exportFailed`. Helper feature flag "export". Works with clips too.
- Windows setup with a window: `Hudhud-Setup.exe` (Inno Setup, `installers/windows/hudhud.iss`, per-user, Arabic + English, no admin). It unpacks the windows-zip files to `{tmp}\pkg` and runs `run.ps1` → `install.ps1 -StatusFile`, which writes key=value progress lines (state, step/steps, id, pct, done, total, eta, error, firstExt, store); the [Code] polls them into a progress page, offers Retry on errors, and the finish page differs for a store install / first install (opens setup.html, folder path on the clipboard) / update. Uninstall (Apps & features) runs uninstall.ps1. Built and tried (silent install → files, registry, Apps & features → silent uninstall) by `scripts/make-setup.ps1 -Test`: in CI (`windows-setup`, pushes to main) and in release.yml (`setup-exe` job; the exe joins SHA256SUMS before signing). The site's Windows card links to it when the release has it. The zip + install.bat stay (the in-app updater uses the zip).
- Tests: helper export_test.go (args + a real ffmpeg export), unit quickRange, e2e24 (quick clips last/next, clips folder, remembered pick, WhatsApp file is H.264+AAC; fake yt-dlp writes a real sample video when HH_FAKE_REAL=1). e2e tests find their tab with scheme-free patterns (`*://www.youtube.com/*`), so they also run where Chromium forces https on preloaded hosts.

**Released in 0.15.0 (Dec 19)**
- Clips on Facebook / Instagram: a single video's page (`socialVideo()` in lib/detect.js: IG /reel/, /reels/, /p/, /tv/; FB /reel/, /watch?v=, /<page>/videos/<id>) gets a page card like YouTube (`socialId` item, asked from the helper after 2 s on the page), so the scissors, qualities and MP3 work there. No storyboards on these sites: the trim strip is plain, the preview uses the page's own video. A page whose probe fails or has no duration (photo post, carousel) loses its card; the videos caught from the network stay. Feeds get no card. Test: e2e22.
- Jobs list: Arabic file names laid out right-to-left (`unicode-bidi: plaintext`).

**Released in 0.14.0 (Dec 16)**
- X (and any HLS whose separate audio is raw .aac / fMP4): the browser engine failed with "The separate audio uses a format the browser can't handle; use the helper". Now it hands the job to the helper by itself, like the TikTok 403 case (`formatNeedsHelper` in `handOffToHelper`; the site is not added to refusedSites). Fixture /hls3 + tests/site/xaudio.html, test e2e17.
- Clips (trim): scissors button on the page card (helper only, not live/playlists) opens a panel: filmstrip from YouTube storyboards (`filmstrip()` in the probe, 10 tiles), two handles, start/end fields with −/+, “Start here / End here” and 15s/30s/1min from the page video's current time, and a preview that plays the clip (or its first/last 2 s) on the page's own `<video>` (content.js `videoCmd`, top frame only; says "preview isn't available" otherwise). Helper: `clipStart/clipEnd` → `--download-sections *a-b` + `--force-keyframes-at-cuts` (setting "Fast clip cutting" = `clipFast` skips it), progress from ffmpeg `time=` lines (lines now split on \r too), name "Title (1.20 - 1.50).mp4" (no ":" for Windows). Clips skip subtitles (they'd keep the full video's timing) and can't be paused. Tests: clip_test.go, e2e18.
  - After a blind review (Dec 15): yt-dlp runs ffmpeg with -loglevel quiet when --print is used, so clip progress needs `--downloader-args ffmpeg_i:-stats` (checked with real yt-dlp; the fake yt-dlp now prints time= only with -stats). Helper `info()` lists `features: ["clip"]`; the popup hides the scissors and `startDownload` refuses a clip (errHelperOld) when the helper lacks it, instead of saving the whole video as a "clip" (test e2e19 with tests/fakebin/old-helper). Filmstrip handles the shorter last storyboard sheet and keeps frames unstretched. The page's video only moves while dragging, and goes back to where it was when the panel closes; a user's own seek cancels a preview's stop point; play() blocked → message. Times in 0.1 s steps; "Start here" floors, "End here" ceils. Messages for no script in the page (reload), no video, a different video (ad), blocked. popup.html sends no referrer; PRIVACY.md updated.

- Full blind review (Dec 15, 3 independent reviewers: helper, extension core, interface) and the fixes, in 4 commits:
  - Security: background accepts commands only from extension pages (content script: `elements`/`scheme` only, its own tab); offscreen likewise; helper `openFile` = local media only, no UNC; yt-dlp lines tagged per job (`lineTag`) with `%(title)j`/`%(filepath)j`, read from stdout only; SIGPIPE ignored + `gone` flag (downloads finish when the browser disconnects, all OSes); 1 MB message cap; logs keep only sites (`redactURLs`), log 0600; cookie files from crashes cleaned; Referer rule scoped to the video's sites (`requestDomains`), full page URL only to the page's own site, rule ids in storage.session; incognito: own cookie store (`cookieStoreFor`), no cookies from the background/offscreen for private tabs, private jobs forgotten when the last private window closes; options version compare numeric (`cmpVer` in lib/format.js).
  - Robustness: per-job hidden work folder `<out>/.hudhud-<id>` via `-P home:/temp:` (relative `-o`; `%` in folders stays literal), `discardWork` on cancel/fail/discard; `giveRealName` serialized + never overwrites (`renameNoReplace`); merges write a work name then get the real one; lost wakeup fixed; duplicate jobId refused (resume waits for its paused run); `WaitDelay` + tree kill on timeouts; quick ping; one `winReserved`; playlists with some failures = done. Extension: paused jobs kept with history off; notifications-off honoured on cold wake; i18n awaited before use; reconcile asks offscreen `hls-jobs`, no race with new downloadIds, `resumedAt`; retry starts the new job before removing the old; YouTube prefetch only /watch after 2 s, one at a time, shared `probing`; progress batched to 1 write/s; slim `req.item`; per-tab caps; HLS SUBTITLES/I-FRAME playlists are children, SESSION-KEY SAMPLE-AES = DRM; names: one-pass placeholders, bidi marks stripped; page sound effects skipped; fetch 90 s stall timeout.
  - Interface: action row fits (quality button shrinks); no redraw while typing/picking (`busyIn`), engine pick kept; the page's video is restored when the popup closes (port `hh-trim` + content script) and the clip is kept per tab (`trim:<tab>` in storage.session); readable colours (`--hh-accent-strong/-text`, dark bars `--hh-bar-*`); quality menu keyboard/ARIA; Firefox drag (`setData`) + Move up/down; honest done strip (`doneSome`); plurals (`removedN_*`, `videosFound_*`, `filesN_*`, `supportTitle_*`, `startedN_*`); duplicate-key unit test; settings controls labelled, partial saves, numbers refilled, confirm before replacing rules / starting >8 downloads.
  - Signed updates: `helper/signing.go` (public key), `scripts/sign-sums.mjs`, release.yml/firefox.yml sign `SHA256SUMS.txt` → `SHA256SUMS.txt.sig` with secret **HUDHUD_SIGNING_KEY** (the release fails without it); helper refuses unsigned/wrongly signed/same/older releases; helper swapped first, extension second, helper undone if the extension can't change. Test hooks: `HUDHUD_RELEASE_API`/`HUDHUD_TEST_PUBKEY` only for http://127.0.0.1. Installers: helper moved into place (new inode, running helpers keep going, no kill); yt-dlp checksum checked.
  - Tests: e2e16–e2e21 new; `tests/e2e_check.py` runs every e2e test and checks the old ones' output; run-all `--full` reinstalls for e2e9/e2e10; syntax check parses as modules (node --check on .js missed errors); CI: full Chrome suite, Go tests on Windows/macOS, `-race`, pinned web-ext/pip.

- Second full blind review (Dec 15, same 3 reviewers on the whole program) and its fixes:
  - Helper: `--ignore-config` first in every yt-dlp run (a user config can't add -o/--exec/proxy); `readLines` (64 KB line cap, keeps draining) for yt-dlp/ffmpeg output; download/merge requests handled in order on the main loop; pause of a finishing job answers `ignored: finishing`; `waitJob` forgets a job's process once it ends (cancel never aims at a reused pid); job goroutine `recover`; queued jobs never start after the browser disconnects; `.owner` file (pid) in the work folder so a second helper (browser reconnected) won't run or delete the same job (`claimWork`/`ownedElsewhere`, `pidAlive` per OS); a single video that saves no file = error; burn failure → `done` with `warning: subsNotBurned` (shown on the job); burned .webm/.mkv becomes a real .mp4; an over-1 MB message becomes a short error instead of silence; macOS reveal of `.app` bundles.
  - Signed updates: the package must be `hudhud-v<latest>-<os>.zip` (name is inside the signed sums, so an old signed package can't be replayed under a newer tag; legacy name dropped, test `TestSelfUpdateReplayOldPackage`). firefox.yml runs only from main and re-signs only sums whose existing signature verifies (`sign-sums.mjs --verify`). release.yml: release commit must be on main; signing + publishing moved to a separate `publish` job that re-checks the files against the sums (the key is never in the job that runs tests/build).
  - Installers: shared `check_sum` / `Test-Sum`: yt-dlp strict (must be listed), ffmpeg (FFmpeg-Builds checksums.sha256) and Deno (.sha256sum) checked when the list is reachable. macOS ffmpeg (martin-riedl) still unchecked.
  - Core: links only the page's elements listed (`pageOnly`) are probed/thumbnailed without cookies and without the Referer rule until the browser loads them itself; element URLs capped at 2048 chars. Private: Chrome/Edge direct downloads from a private tab go to the helper when installed (Firefox: `downloads.download({incognito:true})`, also for HLS results); retries keep `incognito`/`cookieStoreId` from `job.req` (no store left → no cookies, never the normal window's); private notifications show no file name. Session-storage quota → drop data: thumbnails and save again. Tab list resets on the new page's first response (not on request start; attachments/204 leave it). `j.lost` flag instead of comparing translated text; a lost job's header rule and HLS pieces are cleaned up; `hls-ready` for a canceled job is discarded. SAMPLE-AES* = DRM.
  - Interface: light theme text tokens darker (secondary #6E6077, success #24785F, danger #B23A22); menu focus ring; card header is a keyboard button (aria-expanded); job list keeps keyboard focus across its 1 s redraw; error reasons up to 3 lines; "Clear all" skips paused downloads; Arabic clear wording says "شيل … من القايمة" (removes from the list, not the files). Trim: always armed for restore, the page remembers a video's position on its first move, left button only, a typed start past the end moves the end. Download all counts the page video only if it really started.
  - Not done yet (smaller): popup menu focus after the anchor is redrawn; trim mode hiding the cover / sticky button; `.qsize` truncation; keyboard shortcut reusing getState's choice.

**Later / optional**
- InstaPay QR code next to the button (for desktop visitors).
- Submit the Firefox add-on to the public AMO listing (needs screenshots, description and review).
- Demo video, social images, Behance case study publish. Figma work is done; ask the user for the file link if needed.

---

## 9. Working with the user

- He writes **Egyptian Arabic**; answer in Egyptian Arabic, short and plain, with technical terms in English where natural.
- He is a **designer** (the Figma work is his), not a developer. Explain choices simply, give exact click paths (Settings → …) and ask for screenshots when debugging on his machine.
- He likes being told clearly what's done, what he needs to do, and what's next, without long recaps.
