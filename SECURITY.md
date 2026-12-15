# Security

Please report vulnerabilities privately through GitHub: **Security → Report a vulnerability** on this repository. Don't open a public issue.

Areas we care most about:

- the native-messaging helper (`helper/`): it runs local processes, so any way for a web page to influence its command line, output path or the files it opens is serious;
- the extension's message handlers, which must only accept messages from the extension itself;
- the installers, which download third-party binaries.

The helper only accepts connections from the extension ID pinned in the manifest (`allowed_origins`), passes arguments to yt-dlp/ffmpeg as an argv list (never through a shell), and writes only inside the download folder you chose.

What's in place:

- The extension's background acts only on messages from its own pages (popup, settings, the in-browser download page). Its content script, which runs inside every website, can only report the videos it sees for its own tab.
- The helper's `openFile` opens only local video/audio/subtitle files (never programs, shortcuts or network paths); `reveal` only local paths.
- yt-dlp's output lines are tagged per job and their values JSON-encoded, so a video title can't pass for a file path or a progress line.
- Half-finished files live in a per-job hidden folder inside the download folder; cancelling or a failure removes exactly that folder.
- One-click updates: `SHA256SUMS.txt` of every release is signed with an Ed25519 key kept only in the repository's Actions secrets (`HUDHUD_SIGNING_KEY`); the helper checks it against the public key in `helper/signing.go`, refuses unsigned releases and never installs the same or an older version.
