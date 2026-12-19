# Privacy

**Short version: Hudhud collects nothing.**

This covers Hudhud (the extension and its helper) in every browser it runs in: Microsoft Edge (also when installed from the Edge Add-ons store), Chrome, Brave and other Chromium browsers, and Firefox.

- **No analytics, no telemetry, no accounts.** The extension and the helper never send data about you or your usage to the developer or anyone else.
- **Network requests Hudhud makes:**
  - the media you choose to download, fetched from the site that serves it, with your browser's normal cookies for that site (in a private/incognito window, that window's own cookies, or none). In Chrome and Edge a plain file from a private window is saved by the helper when it's installed, so it stays out of the browser's download history; without the helper the browser saves it and lists it in the normal download history;
  - to show you what a page offers, before you click anything: it reads the video playlists (HLS/DASH) the page itself loads, and the first 64 KB of a Facebook/Instagram video file to tell picture from sound. These go only to the site the page already uses;
  - with the helper: yt-dlp contacts the video site you asked for. On a YouTube video you stay on for 2 seconds (not Shorts), it asks YouTube for the available qualities ahead of time, so they're ready when you open Hudhud;
  - video thumbnails, and for clips the small preview frames: pictures the site publishes are shown without sending which page you're on (no referrer); a picture Hudhud takes from the video itself is read from the site the way the page itself reads that video (with the page as referrer and your cookies for that site; in a private window it takes no such pictures). A link that only the page's code listed, and that your browser never loaded itself, is read without your cookies;
  - update checks: when the browser starts (at most every 12 hours), right after install or an update, when you open the popup (at most every 30 minutes) and when you ask for one, the extension reads a small file attached to Hudhud's latest GitHub release (or `api.github.com` if that fails). The helper does the same before a one-click update, and once a day lets yt-dlp update itself from yt-dlp's GitHub releases (Settings → Helper → automatic updates). Updates are signed: the helper installs only files signed with Hudhud's release key;
  - the installer downloads yt-dlp, ffmpeg and Deno from their official GitHub/project releases (each download is checked against the checksums those projects publish, where they publish them).
  Nothing about you is sent with any of these beyond a standard HTTP request.
- **Stored locally only:** your settings, your recent download list and a download counter (used to show the support message occasionally), in your browser's extension storage; downloads from private windows are forgotten when the last private window closes. The helper keeps a small log (`helper.log`, next to it, readable only by you) with the sites it worked with — never full links, which can hold private tokens. All of it can be cleared by removing Hudhud.
- **Permissions:** Hudhud reads network requests to spot video URLs and reads pages only to find media on them. When you trim a clip, it can move and play the page's video to show you the part you picked, and puts it back where it was when you close the clip panel. It does not read or store anything else from the pages you visit.
- **DRM:** Hudhud does not decrypt or bypass protected content.

Questions: open an issue at https://github.com/omaressamre/hudhud/issues.

---

# الخصوصية

**باختصار: هدهد مش بيجمع أي بيانات.**

- مفيش تحليلات ولا تتبّع ولا حسابات. لا الإضافة ولا المساعد بيبعتوا أي بيانات عنك أو عن استخدامك لأي حد.
- الطلبات اللي بيعملها هدهد: الفيديو اللي انت بتختار تنزّله من الموقع نفسه (وفي التصفح الخفي بكوكيز النافذة دي بس)؛ ولما الصفحة تشغّل فيديو بيقرا قايمة أجزائه وأول 64 كيلوبايت من فيديوهات فيسبوك وانستجرام عشان يعرف دي صورة ولا صوت، من نفس الموقع؛ ومع المساعد، لو فضلت ثانيتين على فيديو يوتيوب (مش شورتس) بيسأل يوتيوب عن الجودات بدري عشان تبقى جاهزة؛ ومع المساعد، yt-dlp بيكلّم الموقع اللي طلبته، والمثبّت بينزّل yt-dlp وffmpeg وDeno من مصادرهم الرسمية؛ وصور الفيديوهات المصغّرة (وصور البريفيو الصغيرة للمقاطع) من الموقع نفسه من غير ما يقوله انت في أنهي صفحة؛ وفحص التحديثات: لما المتصفح يفتح (مرة كل 12 ساعة على الأكثر)، وبعد التثبيت أو التحديث، ولما تفتح هدهد (مرة كل نص ساعة على الأكثر)، ولما تطلبه انت، الإضافة بتقرا ملف صغير مع آخر إصدار على GitHub. والمساعد بيحدّث yt-dlp مرة في اليوم. التحديثات موقّعة، والمساعد مش بيثبّت غير الملفات الموقّعة بمفتاح هدهد.
- اللي بيتخزّن على جهازك بس: إعداداتك، قائمة التنزيلات الأخيرة، وعدّاد التنزيلات (وتحميلات التصفح الخفي بتتمسح لما تقفل آخر نافذة خفية). والمساعد بيكتب سجل صغير بأسماء المواقع بس، من غير اللينكات. كله بيتمسح لما تشيل هدهد.
- لما تقص مقطع، هدهد ممكن يحرّك فيديو الصفحة ويشغّله عشان يوريك الجزء اللي اخترته، وبيرجّعه مكانه لما تقفل لوحة القص.
- هدهد مش بيفك أو يتخطّى حماية المحتوى (DRM).
