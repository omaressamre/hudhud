# Changelog

Each version has an English and an Arabic list. The release workflow publishes the section of the
version it releases as the GitHub release notes (`scripts/changelog.mjs`), and the update banner in
the extension shows the first points of it. Keep each point short and written for users.

## 0.16.0 — 2026-12-30

### English
- Quick clips: on a video page, save the last or the next 15, 30 or 60 seconds (or your own length) in one click, or with the Alt+Shift+C shortcut while you watch. Clips go to a "Hudhud Clips" folder.
- Ready to send: "Ready for WhatsApp" makes a small MP4 that WhatsApp takes, and "Upright for Reels / TikTok" makes a 9:16 video.
- Windows: a new installer with a window, Hudhud-Setup.exe, in Arabic or English, showing each step, and listed in Apps & features.
- No more warnings on the extensions page after a reload.

### العربية
- القص السريع: من صفحة الفيديو احفظ آخر أو الجاي 15 أو 30 أو 60 ثانية (أو المدة اللي تحددها) بضغطة واحدة، أو بالاختصار Alt+Shift+C وإنت بتتفرج. المقاطع بتتحفظ في فولدر «Hudhud Clips».
- جاهز للإرسال: «جاهز لواتساب» بيعمل MP4 صغير يتبعت على واتساب، و«طولي لريلز وتيك توك» بيعمل فيديو واقف 9:16.
- ويندوز: برنامج تسطيب جديد بشاشات، Hudhud-Setup.exe، عربي أو إنجليزي، بيبيّن كل خطوة، وبيظهر في Apps & features.
- مفيش تحذيرات تاني في صفحة الإضافات بعد الـ Reload.

## 0.15.1 — 2026-12-19

### English
- Getting ready for the Microsoft Edge Add-ons store: the helper also works with Hudhud installed from the store, and there Edge updates the extension while "Update now" updates only the helper.
- The privacy policy names every browser Hudhud runs in, Edge and its store included.

### العربية
- تجهيزات لمتجر Microsoft Edge Add-ons: المساعد بقى يشتغل كمان مع هدهد المتسطّب من المتجر، وهناك Edge هو اللي بيحدّث الإضافة و«حدّث دلوقتي» بتحدّث المساعد بس.
- سياسة الخصوصية بقت تذكر كل المتصفحات اللي هدهد بيشتغل عليها، ومنها Edge ومتجره.

## 0.15.0 — 2026-12-19

### English
- Clips on Facebook and Instagram: a reel, a video post or a Facebook watch / page video now gets the big page card, with qualities, MP3 and the scissors to save just a part.
- Arabic file names read right-to-left in the downloads list.

### العربية
- القص في فيسبوك وإنستجرام: الريلز وبوستات الفيديو وفيديوهات صفحات فيسبوك بقى ليها الكارت الكبير، فيه الجودات وMP3 والمقص عشان تحفظ الجزء اللي عايزه بس.
- أسماء الملفات العربي بقت تتقري من اليمين للشمال في قايمة التحميلات.

## 0.14.0 — 2026-12-16

### English
- Clips: the scissors button on a YouTube video lets you pick a start and an end on a strip of frames, preview it on the page, and save only that part.
- X (Twitter): videos whose sound comes separately now download with their sound, through the helper.
- Private windows stay private: their downloads leave no file name in notifications and, with the helper, nothing in the browser's download history.
- Safer updates: every release is signed, and the helper installs only signed updates. The installer also checks ffmpeg and Deno downloads.
- Easier to use from the keyboard, clearer text in the light theme, and "Clear" now says it only removes downloads from the list.
- Many smaller fixes from two full reviews of the whole program.

### العربية
- القص: زرار المقص على فيديو يوتيوب بيخليك تختار بداية ونهاية على شريط صور من الفيديو، وتشوف المعاينة في الصفحة، وتحفظ الجزء ده بس.
- إكس (تويتر): الفيديوهات اللي صوتها منفصل بقت تتحمّل بصوتها عن طريق المساعد.
- النافذة الخاصة بتفضل خاصة: تحميلاتها مالهاش اسم ملف في الإشعارات، ومع المساعد ما بتظهرش في سجل تحميلات المتصفح.
- تحديثات أأمن: كل نسخة بقت موقّعة، والمساعد ما بيسطّبش غير تحديث موقّع. والمسطّب بقى يتأكد كمان من ffmpeg وDeno.
- استخدام أسهل بالكيبورد، ونص أوضح في الثيم الفاتح، و«شيل من القايمة» بقت واضحة إنها مش بتمسح الملفات.
- تصليحات صغيرة كتير من مراجعتين كاملتين للبرنامج كله.

## 0.13.1 — 2026-12-09

### English
- YouTube: qualities and subtitles (CC) now show as soon as the page card opens; Download waits a moment for them, so it never starts in the wrong quality.
- Downloading the same video again (say, in another quality) saves a new file, “name (2)”, instead of saying Done without downloading.
- Fixed “Access is denied” on Facebook (and other sites) when two videos had the same name or the old file was open in a player.
- Alt+Shift+V on a page with no video now says so, instead of starting a download that fails.
- Cancelling a paused download now stops it and deletes its unfinished files.
- The quality list closes when you scroll, instead of floating over the wrong video. Plus smaller fixes for subtitles drawn into the picture and odd video titles.

### العربية
- يوتيوب: الجودات والترجمة (CC) بقت تظهر أول ما كارت الفيديو يفتح، وزرار التحميل بيستنى ثانية لحد ما تيجي، فمش هيبدأ بجودة غلط.
- لو حمّلت نفس الفيديو تاني (بجودة تانية مثلاً) بيتحفظ ملف جديد «الاسم (2)» بدل ما يقول خلص من غير ما يحمّل.
- اتصلحت رسالة «Access is denied» في فيسبوك وغيره لما يكون فيه فيديوهين بنفس الاسم أو الملف القديم مفتوح في برنامج تشغيل.
- Alt+Shift+V في صفحة مفيهاش فيديو بقى يقولك كده بدل ما يبدأ تحميل ويفشل.
- إلغاء تحميل متوقف مؤقتاً بقى يوقفه فعلاً ويمسح ملفاته الناقصة.
- قايمة الجودات بتقفل لما تعمل سكرول بدل ما تفضل عايمة فوق فيديو تاني، وتصليحات أصغر في الترجمة المكتوبة على الصورة وأسماء الفيديوهات الغريبة.

## 0.13.0 — 2026-12-09

### English
- Pause and resume any download, including the helper’s (YouTube, TikTok, MP3): it continues from where it stopped.
- Downloads waiting their turn show at the top of the list; drag them to change the order, or right-click → Start next.
- Download all the videos on a page at once, as videos or as MP3 (the row above the videos, or right-click).
- Subtitles: the CC button on the video card lists the video’s languages; save them inside the video, as an SRT file next to it, or drawn into the picture.
- Alt+Shift+V downloads the current page’s video without opening Hudhud (in the quality you picked last).

### العربية
- وقفة مؤقتة وكمّل لأي تحميل، حتى اللي بيعدي على المساعد (يوتيوب وتيك توك والـ MP3): بيكمّل من مكان ما وقف.
- التحميلات اللي مستنية دورها بتظهر أول القايمة، وتقدر تسحبها عشان تغيّر الترتيب، أو كليك يمين ← «ابدأه بعد اللي شغال».
- حمّل كل الفيديوهات اللي في الصفحة مرة واحدة، فيديو أو MP3، من السطر اللي فوق الفيديوهات أو من الكليك يمين.
- الترجمة: زرار CC على كارت الفيديو بيعرض لغات الفيديو. تقدر تحطها جوه الفيديو، أو ملف SRT جنبه، أو مكتوبة على الصورة.
- Alt+Shift+V بيحمّل فيديو الصفحة اللي انت عليها من غير ما تفتح هدهد، بالجودة اللي اخترتها آخر مرة.

## 0.12.1 — 2026-12-06

### English
- “Check for updates” (right-click) now shows its answer at the bottom long enough to read: checking, up to date, or a new version with a “Show” button. Other short messages (Copied, Download started) stay readable too.
- Settings → Speed limit: a value that isn’t a speed (like “3s”) is flagged with a short explanation instead of being silently ignored; “2 mb” or “500kb” are understood and shown as 2M / 500K.
- Update checks read a small file attached to each release instead of GitHub’s API, so they no longer fail when many people share one internet connection.

### العربية
- «تحقق من التحديثات» من الكليك يمين بقى بيكتب النتيجة تحت وتفضل ظاهرة كفاية تقراها: بيدوّر، أو عندك آخر إصدار، أو فيه إصدار جديد وجنبه زرار «اعرضه». ورسايل زي «اتنسخ» و«بدأ التحميل» بقت تفضل ظاهرة برضه.
- الإعدادات ← حد السرعة: لو كتبت حاجة مش سرعة (زي 3s) بيعلّم عليها ويشرح المطلوب بدل ما يتجاهلها، وبيفهم «2 mb» و«500kb» ويكتبهم 2M و500K.
- فحص التحديثات بقى بيقرا ملف صغير مع كل إصدار بدل الـ API بتاع GitHub، فمش هيفشل لما ناس كتير يكونوا على نفس النت.

## 0.12.0 — 2026-12-06

### English
- Right-click inside the popup for a menu that fits what you clicked:
  - a finished download: open the file, show it in the folder, copy the source link, download it again, remove it from the list;
  - a failed one: try again, try with the helper, copy the error details;
  - a running one: pause/resume, cancel;
  - a video: download, as MP3 or M4A, rename first, copy its link, open it in a new tab;
  - anywhere else: select downloads to remove, clear finished, failed or all downloads, open the downloads folder, check for updates, settings, report a problem.

### العربية
- كليك يمين جوه البوب أب بيفتح قايمة على حسب اللي دوست عليه:
  - تحميل خلص: افتح الملف، افتح الفولدر، انسخ لينك الفيديو الأصلي، حمّله تاني، شيله من القايمة.
  - تحميل فاشل: جرّب تاني، جرّب بالمساعد، انسخ تفاصيل الخطأ.
  - تحميل شغال: وقفة مؤقتة وكمّل، إلغاء.
  - فيديو: حمّل، أو MP3 أو M4A، غيّر الاسم الأول، انسخ اللينك، افتحه في تاب جديد.
  - أي حتة تانية: اختار تحميلات وامسحها، امسح اللي خلصت أو الفاشلة أو الكل، افتح فولدر التحميلات، تحقق من التحديثات، الإعدادات، بلّغ عن مشكلة.

## 0.11.3 — 2026-12-06

### English
- TikTok, and any site that refused a browser download once, now goes straight to the helper: no failed first try and no “Save as… .htm” window.

### العربية
- تيك توك، وأي موقع رفض تحميل المتصفح قبل كده، بقى بيروح للمساعد على طول: من غير محاولة فاشلة الأول ولا شباك «حفظ باسم… ‎.htm».

## 0.11.2 — 2026-12-06

### English
- Remove failed downloads from the list: a trash icon appears when you point at one, and “Clear failed (n)” removes them all. “Undo” brings them back for 5 seconds.

### العربية
- مسح التحميلات الفاشلة من القايمة: أيقونة سلة بتظهر لما تقف بالماوس على التحميل، و«امسح الفاشلة (عددهم)» بتمسحهم كلهم مرة واحدة. و«تراجع» بيرجّعهم خلال ٥ ثواني.

## 0.11.1 — 2026-12-06

### English
- TikTok (and other sites that refuse plain browser downloads): when the browser gets “Forbidden”, Hudhud hands the download to the helper on its own instead of showing an error.
- “Copy diagnostics” now lists the last few errors, not just one.

### العربية
- تيك توك (والمواقع اللي بترفض التحميل العادي من المتصفح): لو المتصفح اترفض، هدهد بيدّي التحميل للمساعد لوحده بدل ما يطلع خطأ.
- «نسخ التشخيص» بقى بيكتب آخر كام خطأ، مش آخر واحد بس.

## 0.11.0 — 2026-12-03

### English
- A cleaner popup: the page's main video comes first with a big Download button, and the other videos on the page fold away under one line.
- An MP3 button on every video, one click.
- Each video shows its quality and size, without technical labels.
- “Done” and “Download stopped” are now a slim strip at the top instead of a big card.
- Without the helper, the popup shows what works now and what the helper adds.

### العربية
- البوب أب بقى أبسط: الفيديو الأساسي بتاع الصفحة أول حاجة وتحته زرار تحميل كبير، وباقي الفيديوهات متلمّة تحت سطر واحد.
- زرار MP3 جنب كل فيديو، بضغطة واحدة.
- كل فيديو بيكتب الجودة والحجم بس، من غير كلام تقني.
- «خلصنا» و«التحميل وقف» بقوا شريط صغير فوق بدل الكارت الكبير.
- من غير المساعد، البوب أب بيوضح إيه اللي شغال دلوقتي وإيه اللي المساعد هيضيفه.

## 0.10.3 — 2026-11-30

### English
- Hudhud checks for a new version every time you open it (at most every 30 minutes), so “Update now” shows up without going to the settings.
- Right-click the Hudhud icon → “Check for updates” to check right away.

### العربية
- هدهد بقى بيدور على إصدار جديد كل ما تفتحه (مرة كل نص ساعة بالكتير)، فزرار «حدّث دلوقتي» بيظهرلك من غير ما تدخل الإعدادات.
- كليك يمين على أيقونة هدهد ← «تحقق من التحديثات» عشان يدور على طول.

## 0.10.2 — 2026-11-30

### English
- Downloads show their size (downloaded / total) next to the speed and the time left.
- LinkedIn and other videos saved through ffmpeg now show a real speed, size and time left, not “1.3x”.

### العربية
- التحميلات بقت بتكتب الحجم (اتحمّل قد إيه من قد إيه) جنب السرعة والوقت الفاضل.
- فيديوهات لينكد إن وغيرها اللي بتتحفظ بـ ffmpeg بقت بتكتب السرعة والحجم والوقت الفاضل بجد، مش «1.3x».

## 0.10.1 — 2026-11-30

### English
- Fixed LinkedIn videos (and other sites) failing with “The extracted extension is unusual and will be skipped”. Hudhud now saves them normally, as video or MP3.

### العربية
- اتصلحت مشكلة فيديوهات لينكد إن (ومواقع تانية) اللي كانت بتفشل برسالة «The extracted extension is unusual». هدهد بقى بيحفظها عادي، فيديو أو MP3.

## 0.10.0 — 2026-11-29

### English
- MP3 and M4A for every video Hudhud finds on a page, not just the page itself: direct files, streams and Facebook/Instagram stories. Pick “Audio only” in the quality menu (needs the helper).

### العربية
- MP3 و M4A بقوا شغالين مع كل فيديو هدهد بيلاقيه في الصفحة، مش الصفحة نفسها بس: الملفات المباشرة والبث وستوريز فيسبوك وانستجرام. اختار «صوت بس» من قايمة الجودة (محتاج المساعد).

## 0.9.9 — 2026-11-28

### English
- A download that stopped when the browser or the helper closed no longer stays “downloading” forever: Hudhud notices it and offers Retry.
- Cancel always removes a download from the list, even when nothing was downloading it any more.
- A stuck download no longer blocks “Update now”.

### العربية
- التحميل اللي وقف لما المتصفح أو المساعد اتقفل مبقاش يفضل «بيتحمّل» على طول: هدهد بياخد باله ويديك «جرّب تاني».
- زرار الإلغاء بقى بيشيل التحميل من القايمة دايمًا، حتى لو مفيش حاجة شغّالة عليه.
- التحميل المعلّق مبقاش بيمنع «حدّث دلوقتي».

## 0.9.8 — 2026-11-28

### English
- The downloads list shows the video's real name right away, not “Video title”.
- Each quality shows its file size, so you know what you're downloading.
- Hudhud remembers the quality you picked last time.
- A ▶ button plays the video as soon as it's saved.
- Warns you before downloading if there isn't enough disk space.

### العربية
- قايمة التحميلات بقت بتكتب اسم الفيديو الحقيقي من الأول، مش «Video title».
- كل جودة مكتوب جنبها حجم الملف، فتعرف هتحمّل قد إيه.
- هدهد بقى بيفتكر آخر جودة اخترتها.
- زرار ▶ بيشغّل الفيديو أول ما يتحفظ.
- بيقولك قبل التحميل لو المساحة على الجهاز مش كفاية.

## 0.9.7 — 2026-11-26

### English
- Clear error messages: Hudhud now says what went wrong and what to do (sign in, disk full, video removed…).
- New languages: Spanish, French, Portuguese and Turkish.
- “Report a problem” opens a GitHub report with the details filled in, without links or file names.
- The update banner shows what’s new.

### العربية
- رسايل خطأ مفهومة: هدهد بقى يقولك إيه اللي حصل وتعمل إيه (سجّل دخول، الهارد مليان، الفيديو اتمسح…).
- لغات جديدة: إسباني وفرنساوي وبرتغالي وتركي.
- «بلّغ عن مشكلة» بيفتح بلاغ على GitHub والمعلومات متكتبة فيه، من غير لينكات ولا أسماء ملفات.
- بانر التحديث بقى بيقولك إيه الجديد.

## 0.9.6 — 2026-11-25

### English
- The popup tells you right away when Chrome runs Hudhud from another folder, so the next update is one click.

### العربية
- الـ popup بيقولك على طول لو كروم شغّال هدهد من فولدر تاني، عشان التحديث الجاي يبقى بضغطة.

## 0.9.5 — 2026-11-25

### English
- Firefox add-on (signed by Mozilla) with automatic updates.
- The installers register the helper with Firefox too.

### العربية
- إضافة لفايرفوكس (موقّعة من Mozilla) وبتتحدّث لوحدها.
- ملفات التسطيب بقت بتوصّل المساعد بفايرفوكس كمان.

## 0.9.4 — 2026-11-25

### English
- Release files carry the version in their names.

### العربية
- ملفات الإصدار بقى فيها رقم الإصدار في الاسم.

## 0.9.3 — 2026-11-25

### English
- One-click update no longer falls back to a manual download by mistake.

### العربية
- التحديث بضغطة مبقاش يحوّلك لتحميل يدوي بالغلط.

## 0.9.2 — 2026-11-25

### English
- Settings → About → Check for updates.

### العربية
- الإعدادات ← عن هدهد ← تحقق من التحديثات.

## 0.9.1 — 2026-11-25

### English
- First public release, under GPL-3.0.

### العربية
- أول إصدار للناس، برخصة GPL-3.0.
