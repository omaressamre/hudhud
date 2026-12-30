# Hudhud on the Microsoft Edge Add-ons store

Status: 0.15.1 approved and live (Dec 20). Store ID `0RDCKD462ZM4`, CRX ID `bpaeihbclacjlffpffijkdcmnmcgbill`. Store page (once live): https://microsoftedge.microsoft.com/addons/detail/bpaeihbclacjlffpffijkdcmnmcgbill

For every new version: `scripts/edge-store.sh`, upload the zip in Partner Center → Packages → Replace, paste the certification notes again (they're required each time), Publish. Release on GitHub first.

## What differs from the GitHub download

- **Package:** `scripts/edge-store.sh` → `dist/hudhud-vX.Y.Z-edge-store.zip`. It holds the extension folder without the manifest `"key"`, so the store gives Hudhud its own id. It is not a release asset.
- **Updates:** a store install has the store's `update_url` and its own id (`FROM_STORE` in lib/platform.js). Edge updates the extension, and "Update now" replaces only the helper (`STORE_UPDATES`, the same path Firefox uses). The extension never replaces its own files there, as the store policy requires.
- **Helper:** the installers also allow `EDGE_STORE_ID` (install.sh) / `$EdgeStoreId` (install.ps1). The store id is `bpaeihbclacjlffpffijkdcmnmcgbill` (set Dec 19).
- **Diagnostics:** one-click updates show "Edge Add-ons (the store updates the extension; helper updates itself)".
- **Test:** e2e23 loads the store package under its own id and checks that it knows it's from a store and reaches the helper.

## Steps

1. Sign in at https://partner.microsoft.com/dashboard/microsoftedge/overview (Microsoft or GitHub account). Enrol in the Microsoft Edge program. It's free.
2. **Create new extension** and upload `hudhud-vX.Y.Z-edge-store.zip`.
3. Copy the extension's id from Partner Center (Extension overview / Extension identity) and send it over. It goes into `EDGE_STORE_ID` and `$EdgeStoreId`. Then a helper release ships *before* the listing goes live, so a store user who runs the installer gets a helper that allows the store id.
4. Fill in the listing and the notes below, then submit for review.
5. After it's approved, add an "Edge Add-ons" button on the site and in the README.

## Availability

- Markets: all
- Visibility: public
- Category: Productivity
- Mature content: No
- Privacy policy URL: https://omaressamre.github.io/hudhud/privacy.html
- Website: https://omaressamre.github.io/hudhud/
- Support: https://github.com/omaressamre/hudhud/issues

## Listing: English

**Name:** Hudhud

**Short description:** Finds the videos on any page and saves them in one click.

**Description:**

Hudhud finds the videos on the page you're on and saves them in one click. It's free, open source, has no ads and collects nothing.

What it does:
- Lists the videos on the page with their quality and size, and saves the one you pick.
- Saves the sound only, as MP3 or M4A.
- Saves just a part of a video: pick a start and an end and preview it on the page.
- Pause and resume, a download queue, "download all" for a page, and a right-click menu.
- Arabic, English, French, Spanish, Portuguese and Turkish.

The helper (optional, separate download): some sites send video in pieces or need yt-dlp and ffmpeg to be saved properly. Hudhud's free helper app does that part on your computer. Download it from https://omaressamre.github.io/hudhud/ and run its installer once. Without it, Hudhud still saves the plain video files it finds.

What it doesn't do: Hudhud does not break DRM or other copy protection, and does not get around paywalls or sign-ins. Save only what you have the right to save.

Privacy: nothing is collected or sent anywhere. Downloads go straight from the site to your computer. Full policy: https://omaressamre.github.io/hudhud/privacy.html

## Listing: Arabic

**الاسم:** هدهد

**الوصف المختصر:** بيلاقي الفيديوهات في أي صفحة ويحمّلها بضغطة واحدة.

**الوصف:**

هدهد بيلاقي الفيديوهات في الصفحة اللي إنت فاتحها ويحمّلها بضغطة واحدة. مجاني، مفتوح المصدر، من غير إعلانات، ومش بيجمع أي بيانات.

بيعمل إيه:
- بيعرض فيديوهات الصفحة بجودتها وحجمها، ويحمّل اللي تختاره.
- بيحمّل الصوت لوحده MP3 أو M4A.
- بيقص جزء من الفيديو: تختار البداية والنهاية وتشوفه في الصفحة قبل ما تحمّل.
- وقفة مؤقتة وكمّل، طابور تحميل، "حمّل الكل"، وقايمة كليك يمين.
- عربي وإنجليزي وفرنساوي وإسباني وبرتغالي وتركي.

المساعد (اختياري، تحميل منفصل): بعض المواقع بتبعت الفيديو حتت أو محتاجة yt-dlp وffmpeg عشان يتحفظ صح. برنامج المساعد المجاني بيعمل الجزء ده على جهازك. حمّله من https://omaressamre.github.io/hudhud/ وشغّل التسطيب مرة واحدة. من غيره، هدهد بيحمّل ملفات الفيديو العادية اللي بيلاقيها.

مش بيعمل إيه: هدهد مش بيكسر DRM ولا أي حماية، ومش بيتخطى الاشتراكات أو تسجيل الدخول. حمّل بس اللي من حقك تحمّله.

الخصوصية: مفيش أي بيانات بتتجمع أو بتتبعت لأي مكان. التحميل بيروح من الموقع لجهازك على طول. السياسة كاملة: https://omaressamre.github.io/hudhud/privacy.html

## Notes for certification (paste into "Notes for certification")

Hudhud is a video downloader. It lists the media a page loads (seen through webRequest and the page's video elements) and saves them with chrome.downloads. It never breaks DRM: DRM-protected streams are detected and refused.

How to test without the helper:
1. Install the extension and open any page that plays a plain MP4 video (or a direct link to an .mp4 file).
2. Play the video. The Hudhud icon shows a count. Open the popup and click Download. The file is saved to the Downloads folder.

How to test with the helper (optional, for YouTube, HLS, clips and MP3):
1. Download Hudhud-Setup.exe from https://github.com/omaressamre/hudhud/releases/latest and run it. It installs the helper (yt-dlp, ffmpeg) for the current user only. No admin rights are needed.
2. Restart Edge and open a YouTube video. The popup shows qualities, MP3, a scissors button to save a part, and quick-clip buttons (last / next 15, 30 or 60 seconds).

The helper is a separate open-source program (GPL), disclosed in the description. The extension talks to it through native messaging only.

Permissions:
- webRequest, host access to all sites: to see the video files a page loads. Nothing is changed or sent.
- downloads, downloads.open: to save the files and open them when done.
- nativeMessaging: to talk to the optional helper on the user's computer.
- cookies: some sites only serve a video to the signed-in user. The helper gets that site's cookies for that one download. They're never stored or sent anywhere else.
- declarativeNetRequestWithHostAccess: adds the page's Referer to its own video requests while Hudhud downloads them (some sites refuse without it).
- scripting, tabs: to read the page title for the file name and to find video elements.
- offscreen: assembles segmented (HLS) videos in the browser.
- storage, contextMenus, notifications: settings, the right-click menu, and "download finished" notices.
