// Hudhud Helper: برنامج Native Messaging بيستقبل أوامر من الإضافة ويشغّل yt-dlp و ffmpeg.
//
// البروتوكول: كل رسالة = 4 بايت طول (little-endian) + JSON.
//
//	ext → host: {id, cmd: ping|config|download|merge|cancel|probe|reveal|openDir|chooseFolder|update|selfUpdate, ...}
//	host → ext: {id, ok, ...}                                   رد على الأمر
//	            {jobId, event: queued|started|progress|done|error|canceled, ...}
package main

import (
	"bufio"
	"bytes"
	"context"
	crand "crypto/rand"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log"
	"math"
	"net/url"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"regexp"
	"runtime"
	"sort"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"syscall"
	"time"
	"unicode/utf8"
)

const Version = "0.15.1"

type Req struct {
	ID        string   `json:"id"`
	Cmd       string   `json:"cmd"`
	JobID     string   `json:"jobId"`
	IDs       []string `json:"ids,omitempty"` // reorder: waiting jobs, first to start first
	Dir       string   `json:"dir,omitempty"` // discard: the folder a paused job was writing to
	URL       string   `json:"url"`
	AudioURL  string   `json:"audioUrl"`
	Referer   string   `json:"referer"`
	UserAgent string   `json:"userAgent"`
	Height    int      `json:"height"`
	AudioOnly bool     `json:"audioOnly"`
	BaseDir   string   `json:"baseDir"`
	RelDir    string   `json:"relDir"`
	Name      string   `json:"name"`
	Cookies   string   `json:"cookies"`
	File      string   `json:"file"`

	Playlist    bool    `json:"playlist"`
	Subs        bool    `json:"subs"`
	SubLangs    string  `json:"subLangs"`
	SubMode     string  `json:"subMode"`     // "" or embed: a track inside the video · srt: a file next to it · burn: drawn into the picture
	AudioFormat string  `json:"audioFormat"` // "" | mp3 | m4a
	EmbedMeta   bool    `json:"embedMeta"`
	EmbedThumb  bool    `json:"embedThumb"`
	RateLimit   string  `json:"rateLimit"`
	ClipStart   float64 `json:"clipStart"` // a part of the video only, in seconds (ClipEnd > ClipStart)
	ClipEnd     float64 `json:"clipEnd"`
	ClipFast    bool    `json:"clipFast"` // cut at the nearest keyframes (no re-encode; may start a few seconds early)
	Export      string  `json:"export"`   // "" | whatsapp: an H.264/AAC MP4 small enough to send · reels: the same, cropped to 9:16

	MaxConcurrent int    `json:"maxConcurrent"`
	HelperOnly    bool   `json:"helperOnly"` // selfUpdate: replace only the helper (Firefox updates the extension itself)
	Lang          string `json:"lang"`
	AutoUpdate    bool   `json:"autoUpdate"`

	tag string // see lineTag
}

type job struct {
	mu        sync.Mutex
	cmd       *exec.Cmd
	canceled  bool
	paused    bool // stopped on purpose: keep yt-dlp's .part files so the same request continues later
	finishing bool // download done, subtitles being drawn / file being named: a pause here would lose that work
}

func (j *job) isCanceled() bool { j.mu.Lock(); defer j.mu.Unlock(); return j.canceled }
func (j *job) isPaused() bool   { j.mu.Lock(); defer j.mu.Unlock(); return j.paused }

// stopEvent: what a job that was stopped reports
func stopEvent(j *job) string {
	if j.isPaused() {
		return "paused"
	}
	return "canceled"
}

var (
	outMu  sync.Mutex
	exeDir string
	jobsMu sync.Mutex
	jobs   = map[string]*job{}
	wg     sync.WaitGroup
	lim    = newLimiter(3)
)

// ───────────── طابور التحميل ─────────────

type limiter struct {
	mu       sync.Mutex
	cond     *sync.Cond
	max, cur int
	waiting  []string // job ids in the order they start; the extension can reorder it
}

func newLimiter(n int) *limiter {
	l := &limiter{max: n}
	l.cond = sync.NewCond(&l.mu)
	return l
}

func (l *limiter) activeCount() int { l.mu.Lock(); defer l.mu.Unlock(); return l.cur }

func (l *limiter) busy() bool { l.mu.Lock(); defer l.mu.Unlock(); return l.cur >= l.max }

func (l *limiter) acquire(id string, canceled func() bool, onWait func()) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.waiting = append(l.waiting, id)
	defer l.drop(id)
	waited := false
	// a job starts when there's a free slot and it's among the first in line
	for !canceled() && (l.cur >= l.max || l.place(id) >= l.max-l.cur) {
		if !waited {
			waited = true
			onWait()
		}
		l.cond.Wait()
	}
	if canceled() {
		return false
	}
	l.cur++
	return true
}

func (l *limiter) place(id string) int {
	for i, x := range l.waiting {
		if x == id {
			return i
		}
	}
	return len(l.waiting)
}

func (l *limiter) drop(id string) {
	for i, x := range l.waiting {
		if x == id {
			l.waiting = append(l.waiting[:i], l.waiting[i+1:]...)
			return
		}
	}
}

// reorder puts the given ids first, in that order; ids not given keep their place after them
func (l *limiter) reorder(ids []string) {
	l.mu.Lock()
	next := []string{}
	seen := map[string]bool{}
	for _, id := range ids {
		if l.place(id) < len(l.waiting) && !seen[id] {
			next = append(next, id)
			seen[id] = true
		}
	}
	for _, id := range l.waiting {
		if !seen[id] {
			next = append(next, id)
		}
	}
	l.waiting = next
	l.mu.Unlock()
	l.cond.Broadcast()
}

func (l *limiter) queue() []string {
	l.mu.Lock()
	defer l.mu.Unlock()
	return append([]string{}, l.waiting...)
}

func (l *limiter) release() { l.mu.Lock(); l.cur--; l.mu.Unlock(); l.cond.Broadcast() }

func (l *limiter) setMax(n int) {
	if n < 1 {
		n = 1
	}
	if n > 10 {
		n = 10
	}
	l.mu.Lock()
	l.max = n
	l.mu.Unlock()
	l.cond.Broadcast()
}

// ───────────── التواصل مع المتصفح ─────────────

func send(v any) {
	b, err := json.Marshal(v)
	if err != nil {
		log.Println("marshal:", err)
		return
	}
	if len(b) > 1_000_000 { // the browser closes the connection on anything bigger
		log.Printf("a %d-byte message was too big to send", len(b))
		m, _ := v.(map[string]any)
		if m == nil {
			return
		}
		// still answer: the request or the job must not wait for ever
		small := map[string]any{}
		for _, k := range []string{"id", "jobId", "event"} {
			if x, ok := m[k]; ok {
				small[k] = x
			}
		}
		if _, isReply := m["id"]; isReply {
			small["ok"] = false
			small["error"] = "response too large"
		} else if m["event"] == "error" || m["event"] == "done" {
			small["event"] = "error"
			small["message"] = "message too large"
		} else {
			return
		}
		b, _ = json.Marshal(small)
	}
	outMu.Lock()
	defer outMu.Unlock()
	if gone.Load() {
		return
	}
	var hdr [4]byte
	binary.LittleEndian.PutUint32(hdr[:], uint32(len(b)))
	if _, err := os.Stdout.Write(append(hdr[:], b...)); err != nil {
		// the browser closed the connection: stop writing, keep the downloads going
		gone.Store(true)
		log.Println("browser gone:", err)
	}
}

// gone: the browser side closed its end; nothing more can be sent
var gone atomic.Bool

func reply(id string, data map[string]any) {
	m := map[string]any{"id": id, "ok": true}
	for k, v := range data {
		m[k] = v
	}
	send(m)
}

func replyErr(id string, err error) {
	send(map[string]any{"id": id, "ok": false, "error": err.Error()})
}

func event(jobID, name string, data map[string]any) {
	m := map[string]any{"jobId": jobID, "event": name}
	for k, v := range data {
		m[k] = v
	}
	send(m)
}

func readMsg(r io.Reader) (*Req, error) {
	var hdr [4]byte
	if _, err := io.ReadFull(r, hdr[:]); err != nil {
		return nil, err
	}
	n := binary.LittleEndian.Uint32(hdr[:])
	if n > 64<<20 {
		return nil, errors.New("message too large")
	}
	buf := make([]byte, n)
	if _, err := io.ReadFull(r, buf); err != nil {
		return nil, err
	}
	var q Req
	if err := json.Unmarshal(buf, &q); err != nil {
		return nil, err
	}
	return &q, nil
}

func main() {
	exe, _ := os.Executable()
	exeDir = filepath.Dir(exe)
	logPath := filepath.Join(exeDir, "helper.log")
	if st, err := os.Stat(logPath); err == nil && st.Size() > 2<<20 {
		os.Remove(logPath)
	}
	if lf, err := os.OpenFile(logPath, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o600); err == nil {
		log.SetOutput(lf)
	} else {
		log.SetOutput(io.Discard)
	}
	log.Printf("start v%s", Version)
	// writing to a closed connection must not kill the helper (and every download with it)
	signal.Ignore(syscall.SIGPIPE)
	cleanupOldUpdate()
	cleanupCookieFiles()

	in := bufio.NewReader(os.Stdin)
	for {
		q, err := readMsg(in)
		if err != nil {
			if !errors.Is(err, io.EOF) {
				log.Println("read:", err)
			}
			break
		}
		if q.Cmd == "download" || q.Cmd == "merge" {
			handle(q) // in the order they came: the waiting line keeps that order
		} else {
			go handle(q)
		}
	}
	// المتصفح قفل الاتصال: نسيب التحميلات الشغالة تكمّل (على كل الأنظمة)، واللي لسه مستني ما يبدأش
	gone.Store(true)
	lim.mu.Lock()
	lim.cond.Broadcast()
	lim.mu.Unlock()
	wg.Wait()
	log.Println("exit")
}

func handle(q *Req) {
	defer func() {
		if r := recover(); r != nil {
			log.Printf("panic: %v", r)
			replyErr(q.ID, fmt.Errorf("internal error: %v", r))
		}
	}()
	switch q.Cmd {
	case "ping":
		reply(q.ID, info())
	case "config":
		if q.MaxConcurrent > 0 {
			lim.setMax(q.MaxConcurrent)
		}
		if q.Lang != "" {
			setLang(q.Lang)
		}
		if q.AutoUpdate {
			go maybeAutoUpdate()
		}
		reply(q.ID, nil)
	case "download", "merge":
		dir, queued, err := enqueue(q)
		if err != nil {
			replyErr(q.ID, err)
			return
		}
		reply(q.ID, map[string]any{"jobId": q.JobID, "dir": dir, "queued": queued})
	case "cancel":
		cancelJob(q.JobID)
		reply(q.ID, nil)
	case "pause":
		if !stopJob(q.JobID, true) {
			reply(q.ID, map[string]any{"ignored": "finishing"}) // almost done: it finishes instead
			return
		}
		reply(q.ID, nil)
	case "discard":
		// a paused download that's being cancelled or removed: its half files go too
		if q.Dir != "" && q.JobID != "" {
			discardWork(q.Dir, q)
		}
		reply(q.ID, nil)
	case "reorder":
		lim.reorder(q.IDs)
		reply(q.ID, map[string]any{"queue": lim.queue()})
	case "active":
		// jobs this helper is running or queueing: the extension drops "running" entries that aren't here
		jobsMu.Lock()
		ids := make([]string, 0, len(jobs))
		for id := range jobs {
			ids = append(ids, id)
		}
		jobsMu.Unlock()
		reply(q.ID, map[string]any{"jobs": ids})
	case "probe":
		res, err := probe(q)
		if err != nil {
			replyErr(q.ID, err)
			return
		}
		reply(q.ID, res)
	case "reveal":
		target := q.File
		if target == "" {
			replyErr(q.ID, errors.New("no file"))
			return
		}
		if !localPath(target) {
			replyErr(q.ID, errors.New(tr("المكان ده مش على جهازك", "not a local path")))
			return
		}
		st, err := os.Stat(target)
		if err != nil {
			replyErr(q.ID, errors.New(tr("الملف مش موجود", "file not found")))
			return
		}
		if err := revealPath(target, st.IsDir()); err != nil {
			replyErr(q.ID, err)
			return
		}
		reply(q.ID, nil)
	case "openFile":
		// play a finished download with the system's default app
		// only a local video/audio/subtitle file: never a program, shortcut or network path
		if !localPath(q.File) || !mediaFile(q.File) {
			replyErr(q.ID, errors.New(tr("هدهد بيفتح ملفات الفيديو والصوت بس", "Hudhud only opens video and audio files")))
			return
		}
		st, err := os.Stat(q.File)
		if q.File == "" || err != nil || st.IsDir() {
			replyErr(q.ID, errors.New(tr("الملف مش موجود", "file not found")))
			return
		}
		if err := openFolder(q.File); err != nil { // open/xdg-open/explorer open files with their default app too
			replyErr(q.ID, err)
			return
		}
		reply(q.ID, nil)
	case "space":
		// free space where the download will be saved (the nearest folder that exists)
		dir := filepath.Join(resolveBase(q.BaseDir), cleanRel(q.RelDir))
		for {
			if st, err := os.Stat(dir); err == nil && st.IsDir() {
				break
			}
			parent := filepath.Dir(dir)
			if parent == dir {
				break
			}
			dir = parent
		}
		free, err := freeBytes(dir)
		if err != nil {
			replyErr(q.ID, err)
			return
		}
		reply(q.ID, map[string]any{"free": free, "dir": dir})
	case "openDir":
		dir := resolveBase(q.BaseDir)
		os.MkdirAll(dir, 0o755)
		if err := openFolder(dir); err != nil {
			replyErr(q.ID, err)
			return
		}
		reply(q.ID, nil)
	case "chooseFolder":
		p, err := chooseFolder()
		if err != nil {
			replyErr(q.ID, err)
			return
		}
		reply(q.ID, map[string]any{"path": p})
	case "selfUpdate":
		if lim.activeCount() > 0 {
			replyErr(q.ID, errors.New(tr("استنى التحميلات تخلص الأول", "wait for the downloads to finish first")))
			return
		}
		res, err := selfUpdate(q.HelperOnly)
		if err != nil {
			log.Println("self-update:", err)
			replyErr(q.ID, err)
			return
		}
		reply(q.ID, res)
	case "update":
		out, err := updateYtdlp()
		if err != nil {
			replyErr(q.ID, err)
			return
		}
		reply(q.ID, map[string]any{"output": out, "ytdlp": ytdlpVersion()})
	default:
		replyErr(q.ID, fmt.Errorf("unknown cmd %q", q.Cmd))
	}
}

// ───────────── الأدوات ─────────────

func tool(name string) string {
	exe := name
	if runtime.GOOS == "windows" {
		exe += ".exe"
	}
	p := filepath.Join(exeDir, exe)
	if st, err := os.Stat(p); err == nil && !st.IsDir() {
		return p
	}
	if lp, err := exec.LookPath(name); err == nil {
		return lp
	}
	return ""
}

var (
	verMu  sync.Mutex
	verVal string
)

func ytdlpVersion() string {
	verMu.Lock()
	defer verMu.Unlock()
	if verVal != "" {
		return verVal
	}
	yt := tool("yt-dlp")
	if yt == "" {
		return ""
	}
	out, err := runCapture(20*time.Second, yt, "--version")
	if err != nil {
		return ""
	}
	verVal = strings.TrimSpace(out)
	return verVal
}

func resetVersion() { verMu.Lock(); verVal = ""; verMu.Unlock() }

// ytdlpVersionQuick: for "ping", which the browser waits on for only a few seconds. A cold start
// of yt-dlp (antivirus scanning it) can take longer; then the answer comes without the version,
// and the version is ready for the next ping.
func ytdlpVersionQuick() string {
	done := make(chan string, 1)
	go func() { done <- ytdlpVersion() }()
	select {
	case v := <-done:
		return v
	case <-time.After(4 * time.Second):
		return ""
	}
}

func info() map[string]any {
	lim.mu.Lock()
	active, max := lim.cur, lim.max
	lim.mu.Unlock()
	return map[string]any{
		"version":       Version,
		"features":      []string{"clip", "export"}, // what this helper can do beyond downloading (the extension checks before offering it)
		"ytdlp":         ytdlpVersionQuick(),
		"ffmpeg":        tool("ffmpeg") != "",
		"deno":          tool("deno") != "",
		"defaultDir":    defaultDir(),
		"os":            runtime.GOOS,
		"active":        active,
		"maxConcurrent": max,
		"installId":     installID(),
		"extDir":        managedExtensionDir(),
		"extVersion":    managedExtensionVersion(),
	}
}

var updateMu sync.Mutex

func updateYtdlp() (string, error) {
	updateMu.Lock()
	defer updateMu.Unlock()
	yt := tool("yt-dlp")
	if yt == "" {
		return "", errors.New(tr("yt-dlp مش موجود", "yt-dlp is missing"))
	}
	out, err := runCapture(3*time.Minute, yt, "-U", "--encoding", "utf-8")
	resetVersion()
	os.WriteFile(filepath.Join(exeDir, ".last-update"), []byte(time.Now().Format(time.RFC3339)), 0o644)
	if err != nil {
		return "", fmt.Errorf("%v: %s", err, lastLines(out, 3))
	}
	return lastLines(out, 3), nil
}

// تحديث yt-dlp لوحده مرة كل يوم، بس لو مفيش تحميل شغال
func maybeAutoUpdate() {
	stamp := filepath.Join(exeDir, ".last-update")
	if st, err := os.Stat(stamp); err == nil && time.Since(st.ModTime()) < 24*time.Hour {
		return
	}
	lim.mu.Lock()
	busy := lim.cur > 0
	lim.mu.Unlock()
	if busy {
		return
	}
	out, err := updateYtdlp()
	log.Printf("auto-update: %v %s", err, out)
}

// stopTreeOnTimeout: when the time runs out, stop the program and everything it started (yt-dlp's
// Windows build runs the real work in a child process), and don't wait forever for its output
func stopTreeOnTimeout(cmd *exec.Cmd) {
	cmd.Cancel = func() error { killTree(cmd); return nil }
	cmd.WaitDelay = 5 * time.Second
}

func runCapture(timeout time.Duration, name string, args ...string) (string, error) {
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	cmd := exec.CommandContext(ctx, name, args...)
	cmd.Env = append(os.Environ(), "PYTHONIOENCODING=utf-8", "PYTHONUTF8=1")
	hideWindow(cmd)
	stopTreeOnTimeout(cmd)
	var buf bytes.Buffer
	cmd.Stdout = &buf
	cmd.Stderr = &buf
	err := cmd.Run()
	return buf.String(), err
}

func lastLines(s string, n int) string {
	lines := strings.Split(strings.TrimSpace(strings.ReplaceAll(s, "\r", "")), "\n")
	if len(lines) > n {
		lines = lines[len(lines)-n:]
	}
	return strings.Join(lines, "\n")
}

// ───────────── المسارات والأسماء ─────────────

func defaultDir() string {
	if d := platformDownloads(); d != "" {
		return d
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return exeDir
	}
	return filepath.Join(home, "Downloads")
}

// localPath: an absolute path on this computer (not a \\server\share or //server path)
func localPath(p string) bool {
	if p == "" || !filepath.IsAbs(p) || strings.HasPrefix(p, `\\`) || strings.HasPrefix(p, "//") || strings.ContainsRune(p, 0) {
		return false
	}
	return true
}

var mediaExts = map[string]bool{
	".mp4": true, ".m4v": true, ".mkv": true, ".webm": true, ".mov": true, ".avi": true, ".flv": true, ".ts": true, ".3gp": true, ".wmv": true, ".mpg": true, ".mpeg": true,
	".m4a": true, ".mp3": true, ".aac": true, ".opus": true, ".ogg": true, ".oga": true, ".wav": true, ".flac": true, ".weba": true,
	".srt": true, ".vtt": true, ".ass": true, ".gif": true,
}

func mediaFile(p string) bool { return mediaExts[strings.ToLower(filepath.Ext(p))] }

func resolveBase(base string) string {
	if base != "" && filepath.IsAbs(base) {
		return filepath.Clean(base)
	}
	return defaultDir()
}

var badChars = strings.NewReplacer("<", " ", ">", " ", ":", " ", `"`, " ", "/", " ", `\`, " ", "|", " ", "?", " ", "*", " ")

func cleanSegment(s string) string {
	s = strings.Map(func(r rune) rune {
		if r < 32 || r == 127 {
			return -1
		}
		return r
	}, s)
	s = badChars.Replace(s)
	s = strings.Join(strings.Fields(s), " ")
	s = strings.Trim(s, ". ")
	for len(s) > 150 { // bytes, cut on a character boundary
		_, size := utf8.DecodeLastRuneInString(s)
		s = s[:len(s)-size]
	}
	if winReserved(s) {
		s = "_" + s
	}
	return s
}

// winReserved: names Windows keeps for devices ("CON", "com4", "NUL.txt", "LPT¹"…): the part before
// the first dot counts, whatever the case
func winReserved(s string) bool {
	stem := strings.ToUpper(strings.TrimRight(strings.SplitN(s, ".", 2)[0], " "))
	switch stem {
	case "CON", "PRN", "AUX", "NUL", "CONIN$", "CONOUT$":
		return true
	}
	if len(stem) >= 4 && (strings.HasPrefix(stem, "COM") || strings.HasPrefix(stem, "LPT")) {
		d := stem[3:]
		return d == "0" || d == "1" || d == "2" || d == "3" || d == "4" || d == "5" || d == "6" || d == "7" || d == "8" || d == "9" || d == "¹" || d == "²" || d == "³"
	}
	return false
}

// مسار فرعي آمن: ما يطلعش برّه الفولدر الأساسي
func cleanRel(rel string) string {
	var parts []string
	for _, p := range strings.FieldsFunc(rel, func(r rune) bool { return r == '/' || r == '\\' }) {
		p = cleanSegment(p)
		if p == "" || p == "." || p == ".." {
			continue
		}
		parts = append(parts, p)
	}
	return filepath.Join(parts...)
}

func validURL(u string) bool {
	return strings.HasPrefix(u, "http://") || strings.HasPrefix(u, "https://")
}

// cleanupCookieFiles: cookie files left by a helper that crashed or was killed (a running one's files
// are younger than this; each lives only as long as its download)
var urlRe = regexp.MustCompile(`https?://[^\s"'<>]+`)

// redactURLs: yt-dlp's lines for the log, with each link cut to its site
func redactURLs(line string) string {
	return urlRe.ReplaceAllStringFunc(line, func(u string) string { return hostOf(u) + "/…" })
}

func hostOf(u string) string {
	if p, err := url.Parse(u); err == nil {
		return p.Hostname()
	}
	return "?"
}

func cleanupCookieFiles() {
	old, _ := filepath.Glob(filepath.Join(os.TempDir(), "hudhud-cookies-*.txt"))
	for _, f := range old {
		if st, err := os.Stat(f); err == nil && time.Since(st.ModTime()) > 12*time.Hour {
			os.Remove(f)
		}
	}
}

func writeCookies(text string) (string, error) {
	if strings.TrimSpace(text) == "" {
		return "", nil
	}
	f, err := os.CreateTemp("", "hudhud-cookies-*.txt")
	if err != nil {
		return "", err
	}
	defer f.Close()
	if _, err := f.WriteString(text); err != nil {
		os.Remove(f.Name())
		return "", err
	}
	return f.Name(), nil
}

// ───────────── تجهيز أوامر yt-dlp ─────────────

func formatFor(q *Req) string {
	if q.AudioOnly || q.AudioFormat != "" {
		if q.AudioFormat == "m4a" {
			return "ba[ext=m4a]/ba/b"
		}
		return "ba/b"
	}
	if q.Height > 0 {
		return fmt.Sprintf("bv*[height<=%d]+ba/b[height<=%d]/bv*+ba/b", q.Height, q.Height)
	}
	return "bv*+ba/b"
}

func commonArgs(q *Req, cookieFile string) []string {
	args := []string{"--ignore-config", "--no-color", "--encoding", "utf-8"}
	if q.Playlist {
		args = append(args, "--yes-playlist")
	} else {
		args = append(args, "--no-playlist")
	}
	if q.UserAgent != "" {
		args = append(args, "--user-agent", q.UserAgent)
	}
	if q.Referer != "" {
		args = append(args, "--add-header", "Referer:"+q.Referer)
	}
	if cookieFile != "" {
		args = append(args, "--cookies", cookieFile)
	}
	if ff := tool("ffmpeg"); ff != "" {
		args = append(args, "--ffmpeg-location", filepath.Dir(ff))
	}
	// يوتيوب بقى محتاج JavaScript runtime خارجي (Deno) عشان يحل الـchallenges
	if deno := tool("deno"); deno != "" {
		args = append(args, "--js-runtimes", "deno:"+deno)
	}
	return args
}

var rateRe = regexp.MustCompile(`^\d+(\.\d+)?[KkMm]?$`)

// yt-dlp's lines we read start with a tag only this job knows, and the title/path come JSON-encoded:
// a video title can hold a newline or text like "VSFILE …", and must never pass for our own lines.
const progressFields = " %(progress._percent_str)s|%(progress._speed_str)s|%(progress._eta_str)s|%(progress.downloaded_bytes)s|%(progress.total_bytes)s|%(progress.total_bytes_estimate)s|%(info.playlist_index)s|%(info.n_entries)s"

// lineTag: a random marker for this job's yt-dlp output lines
func (q *Req) lineTag() string {
	if q.tag == "" {
		b := make([]byte, 6)
		crand.Read(b)
		q.tag = "HH" + hex.EncodeToString(b)
	}
	return q.tag
}

// tagged: the JSON string after "<tag><kind> " on a line, if the line is ours
func tagged(line, tag, kind string) (string, bool) {
	rest, ok := strings.CutPrefix(line, tag+kind+" ")
	if !ok {
		return "", false
	}
	var v string
	if json.Unmarshal([]byte(rest), &v) != nil {
		return "", false
	}
	return v, true
}

func ytdlpArgs(q *Req, outDir, name, cookieFile string) []string {
	args := commonArgs(q, cookieFile)
	args = append(args,
		"--newline", "--progress", "--no-mtime",
		"--concurrent-fragments", "4", "--retries", "10", "--fragment-retries", "10",
		"--progress-template", "download:"+q.lineTag()+"P"+progressFields,
		"--print", "after_move:"+q.lineTag()+"F %(filepath)j",
		"--print", "before_dl:"+q.lineTag()+"T %(title)j",
		"-f", formatFor(q),
	)
	audio := q.AudioOnly || q.AudioFormat != ""
	switch {
	case q.AudioFormat == "mp3":
		args = append(args, "-x", "--audio-format", "mp3", "--audio-quality", "0")
	case q.AudioFormat == "m4a" || q.AudioOnly:
		args = append(args, "-x", "--audio-format", "m4a")
	default:
		args = append(args, "--merge-output-format", "mp4", "-S", "res,ext:mp4:m4a")
	}
	if c := q.clip(); c > 0 {
		args = append(args, "--download-sections", fmt.Sprintf("*%s-%s", secs(q.ClipStart), secs(q.ClipEnd)),
			// yt-dlp runs ffmpeg with -loglevel quiet here (--print makes it quiet); -stats keeps its time= lines for the progress bar
			"--downloader-args", "ffmpeg_i:-stats")
		if !q.ClipFast {
			args = append(args, "--force-keyframes-at-cuts")
		}
	}
	// subtitles of a clip would keep the full video's timing: none for clips
	if q.Subs && !audio && q.clip() == 0 {
		langs := q.SubLangs
		if strings.TrimSpace(langs) == "" {
			langs = "ar,en"
		}
		args = append(args, "--write-subs", "--write-auto-subs", "--sub-langs", langs)
		if q.SubMode == "srt" || q.SubMode == "burn" {
			args = append(args, "--convert-subs", "srt")
		} else {
			args = append(args, "--embed-subs")
		}
	}
	if q.EmbedMeta {
		args = append(args, "--embed-metadata")
	}
	if q.EmbedThumb {
		args = append(args, "--embed-thumbnail", "--convert-thumbnails", "jpg")
	}
	if rateRe.MatchString(q.RateLimit) {
		args = append(args, "-r", q.RateLimit)
	}
	// Finished files go to the chosen folder; everything half-done (.part, separate picture/sound
	// files, fragments) lives in this job's own hidden folder, so cancelling clears exactly that.
	// The -P paths are taken as they are (a "%" in a folder name stays a "%").
	args = append(args, "-P", "home:"+outDir, "-P", "temp:"+workDir(q, outDir))
	esc := strings.ReplaceAll(name, "%", "%%") // a playlist folder name: % is yt-dlp's template sign
	switch {
	case q.Playlist && name == "":
		args = append(args, "-o", filepath.Join("%(playlist_title).100B", "%(playlist_index)03d - %(title).120B.%(ext)s"))
	case q.Playlist:
		args = append(args, "-o", filepath.Join(esc, "%(playlist_index)03d - %(title).120B.%(ext)s"))
	default:
		// one video: download under a name only this job uses, then give it its real name at the end
		// (two downloads called "Facebook" can't collide, and an existing file is never overwritten)
		args = append(args, "-o", workName(q)+".%(ext)s")
	}
	return append(args, "--", q.URL)
}

// clip: the length of the part asked for, or 0 for the whole video
func (q *Req) clip() float64 {
	if q.Playlist || q.ClipEnd <= q.ClipStart || q.ClipStart < 0 {
		return 0
	}
	return q.ClipEnd - q.ClipStart
}

func secs(f float64) string { return strconv.FormatFloat(f, 'f', 2, 64) }

// clipLabel: " (1.20 - 1.50)" for the file name (no ":" — Windows doesn't allow it)
// exportLabel names a file made ready to send: "name (WhatsApp).mp4"
func exportLabel(q *Req) string {
	switch q.Export {
	case "whatsapp":
		return " (WhatsApp)"
	case "reels":
		return " (Reels)"
	}
	return ""
}

// exportTargetBytes: what a file "ready to send" should stay under. Messaging apps refuse or
// re-squeeze bigger videos; 60 MB keeps a few minutes at a good quality.
const exportTargetBytes = 60 << 20

// exportArgs: ffmpeg's settings for an export of a video that lasts dur seconds
func exportArgs(mode string, dur float64) []string {
	kbps := 2500.0
	if dur > 0 {
		kbps = min(2500, float64(exportTargetBytes)*8/dur/1000-128)
	}
	kbps = max(kbps, 300) // a very long video: past the size goal rather than unwatchable
	vf := "scale='if(gte(iw,ih),min(1280,iw),-2)':'if(gte(iw,ih),-2,min(1280,ih))',setsar=1"
	if mode == "reels" {
		// the middle of the picture, upright 9:16, at 720x1280
		vf = "crop='min(iw,ih*9/16)':'min(ih,iw*16/9)',scale=720:1280,setsar=1"
	}
	k := strconv.Itoa(int(kbps))
	return []string{"-map", "0:v:0", "-map", "0:a:0?", "-vf", vf,
		"-c:v", "libx264", "-preset", "veryfast", "-profile:v", "high", "-pix_fmt", "yuv420p",
		"-b:v", k + "k", "-maxrate", strconv.Itoa(int(kbps*1.5)) + "k", "-bufsize", strconv.Itoa(int(kbps*2)) + "k",
		"-c:a", "aac", "-b:a", "128k", "-ac", "2", "-movflags", "+faststart"}
}

// mediaDuration: how long a media file lasts, read from ffmpeg's header line (0 if unknown)
func mediaDuration(ff, path string) float64 {
	out, _ := exec.Command(ff, "-hide_banner", "-i", path).CombinedOutput() // "no output file" error: expected
	if m := durRe.FindStringSubmatch(string(out)); m != nil {
		h, _ := strconv.ParseFloat(m[1], 64)
		mi, _ := strconv.ParseFloat(m[2], 64)
		se, _ := strconv.ParseFloat(m[3], 64)
		return h*3600 + mi*60 + se
	}
	return 0
}

// exportVideo turns a downloaded video into one ready to send (q.Export), in place of the original
func exportVideo(q *Req, j *job, video string) (string, error) {
	ff := tool("ffmpeg")
	if ff == "" {
		return "", errors.New("ffmpeg missing")
	}
	dir := filepath.Dir(video)
	dur := mediaDuration(ff, video)
	tmpOut := filepath.Join(dir, workName(q)+"-export.mp4")
	args := append([]string{"-y", "-hide_banner", "-i", filepath.Base(video)}, exportArgs(q.Export, dur)...)
	cmd := exec.Command(ff, append(args, "-progress", "pipe:1", "-nostats", filepath.Base(tmpOut))...)
	cmd.Dir = dir
	stdout, stderr, err := startProc(j, cmd)
	if err != nil {
		return "", err
	}
	errDone := make(chan struct{})
	go func() { defer close(errDone); readLines(stderr, func(string) {}) }()
	last := time.Time{}
	readLines(stdout, func(line string) {
		k, v, ok := strings.Cut(line, "=")
		if !ok || (k != "out_time_us" && k != "out_time_ms") || dur <= 0 || time.Since(last) < 400*time.Millisecond {
			return
		}
		us, _ := strconv.ParseFloat(v, 64)
		last = time.Now()
		event(q.JobID, "progress", map[string]any{"percent": min(99.0, us/1e6/dur*100), "stage": "export", "speed": "", "eta": ""})
	})
	<-errDone
	if err := waitJob(j, cmd); err != nil {
		os.Remove(tmpOut)
		return "", err
	}
	dst := strings.TrimSuffix(video, filepath.Ext(video)) + ".mp4"
	if err := os.Rename(tmpOut, dst); err != nil {
		os.Remove(tmpOut)
		return "", err
	}
	if dst != video {
		os.Remove(video)
	}
	return dst, nil
}

func clipLabel(q *Req) string {
	if q.clip() == 0 {
		return ""
	}
	t := func(f float64) string {
		n := int(f)
		if n >= 3600 {
			return fmt.Sprintf("%d.%02d.%02d", n/3600, n/60%60, n%60)
		}
		return fmt.Sprintf("%d.%02d", n/60, n%60)
	}
	return " (" + t(q.ClipStart) + " - " + t(q.ClipEnd) + ")"
}

var ffTimeRe = regexp.MustCompile(`time=(\d+):(\d+):(\d+(?:\.\d+)?)`)

// ───────────── الطابور والتشغيل ─────────────

func enqueue(q *Req) (string, bool, error) {
	if q.JobID == "" || !validURL(q.URL) || (q.AudioURL != "" && !validURL(q.AudioURL)) {
		return "", false, errors.New(tr("طلب غير صحيح", "invalid request"))
	}
	if q.Cmd == "merge" {
		if tool("ffmpeg") == "" {
			return "", false, errors.New(tr("ffmpeg مش موجود، شغّل "+installer+" تاني", "ffmpeg is missing, run "+installer+" again"))
		}
	} else if tool("yt-dlp") == "" {
		return "", false, errors.New(tr("yt-dlp مش موجود جنب المساعد، شغّل "+installer+" تاني", "yt-dlp is missing next to the helper, run "+installer+" again"))
	}
	outDir := filepath.Join(resolveBase(q.BaseDir), cleanRel(q.RelDir))
	if err := os.MkdirAll(outDir, 0o755); err != nil {
		return "", false, fmt.Errorf(tr("مش قادر أعمل الفولدر: %v", "can't create the folder: %v"), err)
	}
	name := cleanSegment(q.Name)
	if name == "" && q.Cmd == "merge" {
		name = "video"
	}

	j := &job{}
	jobsMu.Lock()
	// a resume right after "paused": the old run may still be closing; give it a moment
	for i := 0; i < 30 && jobs[q.JobID] != nil; i++ {
		jobsMu.Unlock()
		time.Sleep(100 * time.Millisecond)
		jobsMu.Lock()
	}
	if jobs[q.JobID] != nil { // the same job twice: one at a time
		jobsMu.Unlock()
		return "", false, errors.New(tr("التحميل ده لسه شغال", "this download is still running"))
	}
	jobs[q.JobID] = j
	jobsMu.Unlock()
	queued := lim.busy()

	wg.Add(1)
	go func() {
		defer wg.Done()
		defer func() {
			jobsMu.Lock()
			if jobs[q.JobID] == j {
				delete(jobs, q.JobID)
			}
			jobsMu.Unlock()
		}()
		defer func() { // one job's bug must not take every other download down with the helper
			if r := recover(); r != nil {
				log.Printf("job %s panic: %v", q.JobID, r)
				event(q.JobID, "error", map[string]any{"message": fmt.Sprintf("internal error: %v", r)})
			}
		}()
		// a job still waiting when the browser has gone never starts: nobody could see or stop it,
		// and the extension will offer it again
		stop := func() bool { return j.isCanceled() || gone.Load() }
		if !lim.acquire(q.JobID, stop, func() { event(q.JobID, "queued", nil) }) {
			event(q.JobID, stopEvent(j), nil)
			return
		}
		defer lim.release()
		if q.Cmd == "merge" {
			runMerge(q, j, outDir, name)
		} else {
			runYtdlp(q, j, outDir, name)
		}
	}()
	return outDir, queued, nil
}

func startProc(j *job, cmd *exec.Cmd) (io.Reader, io.Reader, error) {
	cmd.Env = append(os.Environ(), "PYTHONIOENCODING=utf-8", "PYTHONUTF8=1")
	hideWindow(cmd)
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return nil, nil, err
	}
	stderr, err := cmd.StderrPipe()
	if err != nil {
		return nil, nil, err
	}
	j.mu.Lock()
	defer j.mu.Unlock()
	if j.canceled {
		return nil, nil, errCanceled
	}
	if err := cmd.Start(); err != nil {
		return nil, nil, err
	}
	j.cmd = cmd
	return stdout, stderr, nil
}

var errCanceled = errors.New("canceled")

// waitJob waits for the job's program and forgets it: once it has ended, its process number can be
// given to another program, and a cancel must never aim at that one
func waitJob(j *job, cmd *exec.Cmd) error {
	err := cmd.Wait()
	j.mu.Lock()
	if j.cmd == cmd {
		j.cmd = nil
	}
	j.mu.Unlock()
	return err
}

// بيقرا stdout و stderr سطر بسطر لحد ما العملية تخلص
func pump(stdout, stderr io.Reader, onLine func(line, src string)) {
	var mu sync.Mutex
	scan := func(r io.Reader, src string, done chan struct{}) {
		defer close(done)
		readLines(r, func(line string) {
			if line = strings.TrimRight(line, "\r "); line == "" {
				return
			}
			mu.Lock()
			onLine(line, src)
			mu.Unlock()
		})
	}
	d1, d2 := make(chan struct{}), make(chan struct{})
	go scan(stdout, "stdout", d1)
	go scan(stderr, "stderr", d2)
	<-d1
	<-d2
}

// readLines calls fn for each line (ending at \n or \r) until r ends. A line longer than 64 KB (a
// page can make a title that long) is cut there and the rest of it skipped — but the output keeps
// being read, so the program writing it never blocks on a full pipe.
func readLines(r io.Reader, fn func(string)) {
	br := bufio.NewReaderSize(r, 64*1024)
	var line []byte
	skipping := false
	for {
		b, err := br.ReadByte()
		if err != nil {
			if len(line) > 0 && !skipping {
				fn(string(line))
			}
			return
		}
		if b == '\n' || b == '\r' {
			if !skipping {
				fn(string(line))
			}
			line, skipping = line[:0], false
			continue
		}
		if skipping {
			continue
		}
		if len(line) >= 64*1024 {
			fn(string(line)) // what fits; the rest of this line is dropped
			line, skipping = line[:0], true
			continue
		}
		line = append(line, b)
	}
}

// scanLinesCR: lines end at \n or \r (ffmpeg rewrites its progress line with \r)
func scanLinesCR(data []byte, atEOF bool) (int, []byte, error) {
	for i, b := range data {
		if b == '\n' || b == '\r' {
			return i + 1, data[:i], nil
		}
	}
	if atEOF && len(data) > 0 {
		return len(data), data, nil
	}
	return 0, nil, nil
}

// claimWork makes this helper the owner of the job's work folder. Another helper (the browser
// reconnected while this download kept going) that still runs the same job owns it: then false.
func claimWork(q *Req, outDir string) bool {
	dir := workDir(q, outDir)
	os.MkdirAll(dir, 0o755)
	owner := filepath.Join(dir, ".owner")
	if b, err := os.ReadFile(owner); err == nil {
		if pid, _ := strconv.Atoi(strings.TrimSpace(string(b))); pid > 0 && pid != os.Getpid() && pidAlive(pid) {
			return false
		}
	}
	os.WriteFile(owner, []byte(strconv.Itoa(os.Getpid())), 0o644)
	return true
}

// ownedElsewhere: another running helper is working in this job's folder
func ownedElsewhere(q *Req, outDir string) bool {
	b, err := os.ReadFile(filepath.Join(workDir(q, outDir), ".owner"))
	if err != nil {
		return false
	}
	pid, _ := strconv.Atoi(strings.TrimSpace(string(b)))
	return pid > 0 && pid != os.Getpid() && pidAlive(pid)
}

func runYtdlp(q *Req, j *job, outDir, name string) {
	if !claimWork(q, outDir) {
		event(q.JobID, "error", map[string]any{"message": tr("التحميل ده لسه شغال في الخلفية من قبل ما المتصفح يعيد الاتصال. استنى يخلص أو جرّب كمان شوية", "this download is still running in the background from before the browser reconnected; wait for it or try again in a moment")})
		return
	}
	cookieFile, err := writeCookies(q.Cookies)
	if err != nil {
		event(q.JobID, "error", map[string]any{"message": err.Error()})
		return
	}
	if cookieFile != "" {
		defer os.Remove(cookieFile)
	}
	cmd := exec.Command(tool("yt-dlp"), ytdlpArgs(q, outDir, name, cookieFile)...)
	cmd.Dir = outDir
	stdout, stderr, err := startProc(j, cmd)
	if err == errCanceled {
		event(q.JobID, stopEvent(j), nil)
		return
	}
	if err != nil {
		event(q.JobID, "error", map[string]any{"message": err.Error()})
		return
	}
	log.Printf("job %s yt-dlp pid=%d site=%s", q.JobID, cmd.Process.Pid, hostOf(q.URL)) // never the full link: it can hold tokens
	event(q.JobID, "started", map[string]any{"dir": outDir})

	var (
		files    []string
		errLines []string
		title    string
		last     time.Time
		lastPct  = -1.0
		part     = 1
		lastItem = ""
	)
	pump(stdout, stderr, func(line, src string) {
		switch {
		case src == "stdout" && strings.HasPrefix(line, q.lineTag()+"P "):
			f := strings.Split(strings.TrimPrefix(line, q.lineTag()+"P "), "|")
			for len(f) < 8 {
				f = append(f, "")
			}
			pct := num(f[0])
			item := clean(f[6])
			if item != lastItem {
				lastItem, part, lastPct = item, 1, -1
			}
			if lastPct >= 95 && pct >= 0 && pct < 5 {
				part++ // بدأ يحمّل الجزء التاني (غالباً الصوت)
			}
			if pct >= 0 {
				lastPct = pct
			}
			if time.Since(last) < 400*time.Millisecond && pct < 100 {
				return
			}
			last = time.Now()
			total := num(f[4])
			if total <= 0 {
				total = num(f[5])
			}
			ev := map[string]any{
				"percent": pct, "speed": clean(f[1]), "eta": clean(f[2]),
				"downloaded": num(f[3]), "total": total, "part": part,
			}
			if n := num(f[7]); n > 0 && q.Playlist {
				ev["item"] = num(f[6])
				ev["items"] = n
			}
			event(q.JobID, "progress", ev)
		case src == "stdout" && strings.HasPrefix(line, q.lineTag()+"F "):
			if v, ok := tagged(line, q.lineTag(), "F"); ok && v != "" {
				files = append(files, v)
			}
		case src == "stdout" && strings.HasPrefix(line, q.lineTag()+"T "):
			if v, ok := tagged(line, q.lineTag(), "T"); ok {
				title = strings.Join(strings.Fields(v), " ") // one line, however the site wrote it
				if r := []rune(title); len(r) > 200 {
					title = string(r[:200])
				}
				event(q.JobID, "title", map[string]any{"title": title})
			}
		default:
			if c := q.clip(); c > 0 {
				if m := ffTimeRe.FindStringSubmatch(line); m != nil {
					h, _ := strconv.ParseFloat(m[1], 64)
					mi, _ := strconv.ParseFloat(m[2], 64)
					se, _ := strconv.ParseFloat(m[3], 64)
					pct := min(99.0, (h*3600+mi*60+se)/c*100)
					if lastPct >= 90 && pct < 10 {
						part++ // the audio part after the video
					}
					lastPct = pct
					if time.Since(last) >= 400*time.Millisecond {
						last = time.Now()
						event(q.JobID, "progress", map[string]any{"percent": pct, "speed": "", "eta": "", "part": part, "stage": "clip"})
					}
					return
				}
			}
			log.Printf("job %s %s: %s", q.JobID, src, redactURLs(line))
			if src == "stderr" {
				errLines = append(errLines, strings.TrimSpace(line))
				if len(errLines) > 30 {
					errLines = errLines[1:]
				}
			}
		}
	})
	err = waitJob(j, cmd)
	// Some servers (LinkedIn) send a plain video with a type like "video/iso.segment"; yt-dlp then
	// refuses the odd extension for safety. A single direct link doesn't need yt-dlp: ffmpeg saves it.
	if err != nil && !j.isCanceled() && !q.Playlist && unsafeExt(errLines) && tool("ffmpeg") != "" {
		log.Printf("job %s: unusual extension from the server, saving with ffmpeg instead", q.JobID)
		discardWork(outDir, q)
		if name == "" {
			name = safeFileName(title)
		}
		if name == "" {
			name = "video"
		}
		runMerge(q, j, outDir, name)
		return
	}
	// a playlist where some videos failed (deleted, private…): the ones that came are a success
	if err != nil && q.Playlist && len(files) > 0 && !j.isCanceled() {
		log.Printf("job %s: playlist finished with some failures: %v", q.JobID, err)
		err = nil
	}
	if err == nil && !q.Playlist {
		j.mu.Lock()
		j.finishing = true
		j.mu.Unlock()
	}
	// yt-dlp said it was fine but saved nothing (filtered out, already in an archive…): not "done"
	if err == nil && !q.Playlist && len(files) == 0 && !j.isCanceled() {
		err = errors.New(tr("ماتحفظش أي ملف للفيديو ده", "nothing was saved for this video"))
	}
	// subtitles drawn into the picture: one more ffmpeg pass over the finished video
	warning := ""
	if err == nil && q.SubMode == "burn" && q.Subs && !q.Playlist && q.AudioFormat == "" && !q.AudioOnly && len(files) > 0 && !j.isCanceled() {
		if out, berr := burnSubs(q, j, files[len(files)-1]); berr == nil {
			files[len(files)-1] = out
		} else if !j.isCanceled() {
			log.Printf("job %s: burning subtitles failed: %v", q.JobID, berr) // the video is still there, with its .srt next to it
			warning = "subsNotBurned"
		}
	}
	// made ready to send (WhatsApp / Reels): one more pass; if it fails, the download is still there
	if err == nil && q.Export != "" && !q.Playlist && q.AudioFormat == "" && !q.AudioOnly && len(files) > 0 && !j.isCanceled() {
		if out, xerr := exportVideo(q, j, files[len(files)-1]); xerr == nil {
			files[len(files)-1] = out
		} else if !j.isCanceled() {
			log.Printf("job %s: export failed: %v", q.JobID, xerr)
			warning = "exportFailed"
		}
	}
	// the real name: the one asked for, else the video's title; "name (2)" if that file is already there
	if err == nil && !q.Playlist && len(files) > 0 && !j.isCanceled() {
		want := name
		if want == "" {
			want = safeFileName(title)
			if want == "" && q.clip() > 0 {
				want = "video"
			}
			if want != "" {
				want += clipLabel(q) + exportLabel(q)
			}
		}
		if final, rerr := giveRealName(outDir, workName(q), want, files[len(files)-1]); rerr == nil && final != "" {
			files[len(files)-1] = final
		} else if rerr != nil {
			log.Printf("job %s: renaming failed: %v", q.JobID, rerr)
		}
	}
	finish(q, j, err, errLines, func() map[string]any {
		out := map[string]any{"files": len(files)}
		if warning != "" {
			out["warning"] = warning
		}
		switch {
		case q.Playlist && len(files) > 0:
			out["file"] = filepath.Dir(files[0])
		case len(files) > 0:
			out["file"] = files[len(files)-1]
		}
		return out
	}, func() {
		discardWork(outDir, q)
	})
	if err == nil {
		os.RemoveAll(workDir(q, outDir)) // empty by now
	}
}

var notAlnum = regexp.MustCompile(`[^A-Za-z0-9]`)

// workName: the file name a single download uses while it runs (the same job keeps it, so a resumed
// download continues its .part file)
func workName(q *Req) string {
	id := notAlnum.ReplaceAllString(q.JobID, "")
	if len(id) > 12 {
		id = id[:12]
	}
	if id == "" {
		id = "job"
	}
	return "hudhud-" + id
}

// giveRealName renames every file of the job (the video, .srt subtitles…) from the work name to
// `want`, or "want (2)"… when a file with that name is already in the folder. Returns the video's new path.
func giveRealName(dir, work, want, reported string) (string, error) {
	if want == "" {
		want = "video"
	}
	nameMu.Lock() // two jobs finishing at once must not pick the same free name
	defer nameMu.Unlock()
	all, _ := filepath.Glob(filepath.Join(dir, globEscape(work)+".*"))
	var mine []string
	for _, f := range all {
		if !strings.HasSuffix(f, ".part") && !strings.HasSuffix(f, ".ytdl") {
			mine = append(mine, f)
		}
	}
	if len(mine) == 0 {
		return "", nil
	}
	taken := func(base string) bool {
		for _, f := range mine {
			if _, err := os.Lstat(filepath.Join(dir, base+strings.TrimPrefix(filepath.Base(f), work))); err == nil {
				return true
			}
		}
		return false
	}
	n := 1
	for {
		base := want
		if n > 1 {
			base = fmt.Sprintf("%s (%d)", want, n)
		}
		n++
		if n > 1000 {
			return "", errors.New("no free name")
		}
		if taken(base) {
			continue
		}
		video := ""
		clash := false
		for i, f := range mine {
			to := filepath.Join(dir, base+strings.TrimPrefix(filepath.Base(f), work))
			if err := renameNoReplace(f, to); err != nil {
				if errors.Is(err, fs.ErrExist) && i == 0 {
					clash = true // someone else (another program) took it just now: next number
					break
				}
				return "", err
			}
			if filepath.Base(f) == filepath.Base(reported) || (video == "" && !strings.HasSuffix(to, ".srt") && !strings.HasSuffix(to, ".vtt")) {
				video = to
			}
		}
		if !clash {
			return video, nil
		}
	}
}

var nameMu sync.Mutex

// renameNoReplace moves from → to, but never over an existing file. Retries a little when the
// file is held for a moment (antivirus, a player, Windows indexing).
func renameNoReplace(from, to string) error {
	var err error
	for try := 0; try < 6; try++ {
		if try > 0 {
			time.Sleep(time.Duration(try) * 200 * time.Millisecond)
		}
		if _, e := os.Lstat(to); e == nil {
			return fs.ErrExist
		}
		// a hard link fails if "to" exists, so nothing is ever replaced (where links aren't
		// possible, e.g. FAT drives, fall back to a rename right after the check above)
		if err = os.Link(from, to); err == nil {
			os.Remove(from)
			return nil
		}
		if errors.Is(err, fs.ErrExist) {
			return fs.ErrExist
		}
		if err = os.Rename(from, to); err == nil {
			return nil
		}
	}
	return err
}

// safeFileName: a title as a file name that works on Windows, macOS and Linux
func safeFileName(s string) string {
	s = strings.Map(func(r rune) rune {
		if r < 32 || strings.ContainsRune(`<>:"/\|?*`, r) {
			return ' '
		}
		return r
	}, s)
	s = strings.Join(strings.Fields(s), " ")
	for len(s) > 150 { // bytes, cut on a character boundary
		_, size := utf8.DecodeLastRuneInString(s)
		s = s[:len(s)-size]
	}
	s = strings.Trim(s, ". ") // no hidden ".name" files, and Windows drops trailing dots
	if winReserved(s) {
		s = "_" + s
	}
	return s
}

func unsafeExt(lines []string) bool {
	for _, l := range lines {
		if strings.Contains(l, "is unusual and will be skipped") || strings.Contains(l, "unsafe file extension") {
			return true
		}
	}
	return false
}

func finish(q *Req, j *job, err error, errLines []string, doneData func() map[string]any, cleanup func()) {
	switch {
	case j.isPaused():
		// yt-dlp keeps its .part file and continues it when the same request runs again
		if q.Cmd == "merge" {
			cleanup() // ffmpeg can't continue a file: it starts over on resume
		}
		event(q.JobID, "paused", nil)
	case j.isCanceled():
		cleanup()
		event(q.JobID, "canceled", nil)
	case err == nil:
		event(q.JobID, "done", doneData())
	default:
		// a failed download is retried as a new job: its half files would never be used again
		cleanup()
		msg := pickError(errLines)
		if msg == "" {
			msg = err.Error()
		}
		event(q.JobID, "error", map[string]any{"message": explain(msg, errLines)})
	}
	log.Printf("job %s finished err=%v canceled=%v", q.JobID, err, j.isCanceled())
}

// ───────────── الدمج بـffmpeg (صورة + صوت منفصلين، زي فيسبوك وانستجرام) ─────────────

var durRe = regexp.MustCompile(`Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)`)

func runMerge(q *Req, j *job, outDir, name string) {
	audio := q.AudioOnly || q.AudioFormat != ""
	ext := "mp4"
	if audio {
		ext = "m4a"
		if q.AudioFormat == "mp3" {
			ext = "mp3"
		}
	}
	out := filepath.Join(outDir, workName(q)+"."+ext) // the real name comes at the end
	hdr := ""
	if q.UserAgent != "" {
		hdr += "User-Agent: " + q.UserAgent + "\r\n"
	}
	if q.Referer != "" {
		hdr += "Referer: " + q.Referer + "\r\n"
	}
	args := []string{"-hide_banner", "-nostdin", "-y"}
	inputs := []string{q.URL}
	if q.AudioURL != "" {
		inputs = append(inputs, q.AudioURL)
	}
	for _, u := range inputs {
		if hdr != "" {
			args = append(args, "-headers", hdr)
		}
		args = append(args, "-i", u)
	}
	switch {
	case audio && ext == "mp3":
		args = append(args, "-vn", "-c:a", "libmp3lame", "-q:a", "0")
	case audio:
		args = append(args, "-vn", "-c:a", "copy", "-movflags", "+faststart")
	default:
		if q.AudioURL != "" {
			args = append(args, "-map", "0:v:0", "-map", "1:a:0")
		}
		args = append(args, "-c", "copy", "-movflags", "+faststart")
	}
	args = append(args, "-progress", "pipe:1", "-nostats", out)

	cmd := exec.Command(tool("ffmpeg"), args...)
	cmd.Dir = outDir
	stdout, stderr, err := startProc(j, cmd)
	if err == errCanceled {
		event(q.JobID, stopEvent(j), nil)
		return
	}
	if err != nil {
		event(q.JobID, "error", map[string]any{"message": err.Error()})
		return
	}
	log.Printf("job %s ffmpeg pid=%d", q.JobID, cmd.Process.Pid)
	event(q.JobID, "started", map[string]any{"dir": outDir})

	var (
		duration float64
		errLines []string
		last     time.Time
		size     float64
		start    = time.Now()
	)
	pump(stdout, stderr, func(line, src string) {
		if src == "stderr" {
			if duration == 0 {
				if m := durRe.FindStringSubmatch(line); m != nil {
					h, _ := strconv.ParseFloat(m[1], 64)
					mi, _ := strconv.ParseFloat(m[2], 64)
					s, _ := strconv.ParseFloat(m[3], 64)
					duration = h*3600 + mi*60 + s
				}
			}
			errLines = append(errLines, strings.TrimSpace(line))
			if len(errLines) > 30 {
				errLines = errLines[1:]
			}
			return
		}
		k, v, ok := strings.Cut(line, "=")
		if !ok {
			return
		}
		switch k {
		case "total_size":
			size = num(v)
		case "out_time_us", "out_time_ms": // الاتنين بالميكروثانية في ffmpeg
			t := num(v) / 1e6
			pct := -1.0
			if duration > 0 && t >= 0 {
				pct = t / duration * 100
				if pct > 99.9 {
					pct = 99.9
				}
			}
			if time.Since(last) < 400*time.Millisecond {
				return
			}
			last = time.Now()
			// ffmpeg only knows the time it reached; turn the bytes written so far into a speed,
			// an estimated total size and the time left, like yt-dlp shows them
			ev := map[string]any{"percent": pct, "speed": "", "eta": "", "downloaded": size, "total": -1, "part": 1}
			if el := time.Since(start).Seconds(); el > 1 && size > 0 {
				rate := size / el
				ev["speed"] = fmtRate(rate)
				if pct > 1 {
					total := size * 100 / pct
					ev["total"] = total
					ev["eta"] = fmtClock((total - size) / rate)
				}
			}
			event(q.JobID, "progress", ev)
		}
	})
	err = waitJob(j, cmd)
	if err == nil && !j.isCanceled() {
		if final, rerr := giveRealName(outDir, workName(q), name, out); rerr == nil && final != "" {
			out = final
		} else if rerr != nil {
			log.Printf("job %s: renaming failed: %v", q.JobID, rerr)
		}
	}
	finish(q, j, err, ffmpegErrors(errLines), func() map[string]any {
		return map[string]any{"file": out, "files": 1}
	}, func() { os.Remove(out) })
}

// burnSubs draws the video's .srt into the picture (re-encodes the video, keeps the sound).
// It works in the video's folder with a plain file name, so no path ever needs escaping for ffmpeg's filter.
func burnSubs(q *Req, j *job, video string) (string, error) {
	ff := tool("ffmpeg")
	if ff == "" {
		return "", errors.New("ffmpeg missing")
	}
	dir, base := filepath.Dir(video), strings.TrimSuffix(filepath.Base(video), filepath.Ext(video))
	subs, _ := filepath.Glob(filepath.Join(dir, globEscape(base)+".*.srt"))
	if len(subs) == 0 {
		return "", errors.New("no subtitle file")
	}
	tmpSub := filepath.Join(dir, workName(q)+"-subs.srt") // per job: two burns in one folder don't meet
	data, err := os.ReadFile(subs[0])
	if err != nil {
		return "", err
	}
	if err := os.WriteFile(tmpSub, data, 0o644); err != nil {
		return "", err
	}
	defer os.Remove(tmpSub)
	tmpOut := filepath.Join(dir, workName(q)+"-burn.mp4")
	cmd := exec.Command(ff, "-y", "-hide_banner", "-i", filepath.Base(video), "-vf", "subtitles="+filepath.Base(tmpSub),
		"-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-c:a", "copy", "-movflags", "+faststart",
		"-progress", "pipe:1", "-nostats", filepath.Base(tmpOut))
	cmd.Dir = dir
	stdout, stderr, err := startProc(j, cmd)
	if err != nil {
		return "", err
	}
	var durMu sync.Mutex
	var duration float64
	errDone := make(chan struct{})
	go func() {
		defer close(errDone)
		readLines(stderr, func(line string) {
			if m := durRe.FindStringSubmatch(line); m != nil {
				h, _ := strconv.ParseFloat(m[1], 64)
				mi, _ := strconv.ParseFloat(m[2], 64)
				se, _ := strconv.ParseFloat(m[3], 64)
				durMu.Lock()
				if duration == 0 {
					duration = h*3600 + mi*60 + se
				}
				durMu.Unlock()
			}
		})
	}()
	last := time.Time{}
	readLines(stdout, func(line string) {
		k, v, ok := strings.Cut(line, "=")
		durMu.Lock()
		d := duration
		durMu.Unlock()
		if !ok || (k != "out_time_us" && k != "out_time_ms") || d <= 0 || time.Since(last) < 400*time.Millisecond {
			return
		}
		us, _ := strconv.ParseFloat(v, 64)
		last = time.Now()
		event(q.JobID, "progress", map[string]any{"percent": min(99.0, us/1e6/d*100), "stage": "burn", "speed": "", "eta": ""})
	})
	<-errDone // all of ffmpeg's output read before waiting on it
	if err := waitJob(j, cmd); err != nil {
		os.Remove(tmpOut)
		return "", err
	}
	// the new picture is H.264 in MP4: a .webm/.mkv source becomes .mp4 (never MP4 data under .webm)
	dst := video
	if ext := filepath.Ext(video); !strings.EqualFold(ext, ".mp4") {
		dst = strings.TrimSuffix(video, ext) + ".mp4"
	}
	if err := os.Rename(tmpOut, dst); err != nil {
		os.Remove(tmpOut)
		return "", err
	}
	if dst != video {
		os.Remove(video)
	}
	for _, s := range subs {
		os.Remove(s) // drawn into the picture now
	}
	return dst, nil
}

// globEscape: a file name used as a literal inside filepath.Glob
func globEscape(s string) string {
	r := strings.NewReplacer("[", "[[]", "*", "[*]", "?", "[?]")
	return r.Replace(s)
}

func fmtRate(bps float64) string {
	u := []string{"B/s", "KiB/s", "MiB/s", "GiB/s"}
	i := 0
	for bps >= 1024 && i < len(u)-1 {
		bps /= 1024
		i++
	}
	return fmt.Sprintf("%.2f%s", bps, u[i])
}

func fmtClock(sec float64) string {
	if sec < 0 {
		sec = 0
	}
	n := int(sec + 0.5)
	if n >= 3600 {
		return fmt.Sprintf("%d:%02d:%02d", n/3600, n/60%60, n%60)
	}
	return fmt.Sprintf("%02d:%02d", n/60, n%60)
}

func ffmpegErrors(lines []string) []string {
	var out []string
	for _, l := range lines {
		if strings.Contains(l, "Error") || strings.Contains(l, "error") || strings.Contains(l, "403") || strings.Contains(l, "404") || strings.Contains(l, "Invalid") {
			out = append(out, "ERROR: "+l)
		}
	}
	if len(out) == 0 {
		return lines
	}
	return out
}

// ───────────── مساعدات ─────────────

func num(s string) float64 {
	s = strings.TrimSpace(strings.TrimSuffix(strings.TrimSpace(s), "%"))
	f, err := strconv.ParseFloat(s, 64)
	if err != nil {
		return -1
	}
	return f
}

func clean(s string) string {
	s = strings.TrimSpace(s)
	if s == "NA" || s == "N/A" || s == "None" || strings.HasPrefix(s, "Unknown") {
		return ""
	}
	return s
}

// رسالة أوضح للأخطاء المعروفة
func explain(msg string, lines []string) string {
	all := strings.Join(lines, "\n") + "\n" + msg
	noJS := strings.Contains(all, "JavaScript runtime") || strings.Contains(all, "Signature solving failed") || strings.Contains(all, "n challenge")
	switch {
	case noJS && tool("deno") == "":
		return msg + tr("\n← يوتيوب محتاج Deno: شغّل "+installer+" تاني عشان يتحمّل.", "\n→ YouTube needs Deno: run "+installer+" again.")
	case noJS:
		return msg + tr("\n← جرّب تحديث yt-dlp من الإعدادات.", "\n→ Try updating yt-dlp from the settings.")
	case strings.Contains(all, "Sign in to confirm"), strings.Contains(all, "login required"), strings.Contains(all, "rate-limit reached"):
		return msg + tr("\n← افتح الموقع في المتصفح وسجّل دخول، وبعدين جرّب تاني.", "\n→ Open the site in your browser, sign in, then try again.")
	case strings.Contains(all, "403"):
		return msg + tr("\n← اللينك ممكن يكون انتهى: اعمل ريفريش للصفحة، أو حدّث yt-dlp من الإعدادات.", "\n→ The link may have expired: refresh the page, or update yt-dlp from the settings.")
	case strings.Contains(all, "Unsupported URL"):
		return msg + tr("\n← yt-dlp مش بيدعم الموقع ده؛ شغّل الفيديو وحمّله من أيقونة هدهد.", "\n→ yt-dlp doesn't support this site; play the video and use the Hudhud icon.")
	}
	return msg
}

func pickError(lines []string) string {
	for i := len(lines) - 1; i >= 0; i-- {
		if strings.HasPrefix(lines[i], "ERROR:") {
			return strings.TrimSpace(strings.TrimPrefix(lines[i], "ERROR:"))
		}
	}
	if len(lines) > 0 {
		return lines[len(lines)-1]
	}
	return ""
}

// workDir: this job's hidden folder for half-done files, inside the folder it saves to
func workDir(q *Req, outDir string) string { return filepath.Join(outDir, "."+workName(q)) }

// discardWork removes everything this job left behind: its hidden work folder, and finished files
// still under the job's own work name (cancelled while they were being finished). Nothing else:
// only names that start with this job's id are touched.
func discardWork(outDir string, q *Req) {
	if ownedElsewhere(q, outDir) {
		return // another helper is still using these files
	}
	os.RemoveAll(workDir(q, outDir))
	left, _ := filepath.Glob(filepath.Join(outDir, globEscape(workName(q))+".*"))
	for _, f := range left {
		os.Remove(f)
	}
}

func cancelJob(id string) { stopJob(id, false) }

// stopJob cancels (or pauses) a job; false when a pause came too late (the job is being finished)
func stopJob(id string, pause bool) bool {
	jobsMu.Lock()
	j := jobs[id]
	jobsMu.Unlock()
	if j == nil {
		return true
	}
	j.mu.Lock()
	if pause && j.finishing {
		j.mu.Unlock()
		return false // almost done: let it finish
	}
	j.canceled = true
	j.paused = pause
	cmd := j.cmd
	j.mu.Unlock()
	lim.mu.Lock()        // under the lock, or a waiter between its check and its Wait() would miss it
	lim.cond.Broadcast() // لو كان مستني في الطابور
	lim.mu.Unlock()
	// only a program that is still running: after it ended, its process number can already belong
	// to something else (Windows reuses them quickly)
	if cmd != nil && cmd.Process != nil {
		killTree(cmd)
	}
	return true
}

// ───────────── فحص الصفحة (yt-dlp -J) ─────────────

type ytInfo struct {
	Type          string                     `json:"_type"`
	Title         string                     `json:"title"`
	Duration      float64                    `json:"duration"`
	Extractor     string                     `json:"extractor_key"`
	IsLive        bool                       `json:"is_live"`
	Thumbnail     string                     `json:"thumbnail"`
	Uploader      string                     `json:"uploader"`
	Channel       string                     `json:"channel"`
	PlaylistCount int                        `json:"playlist_count"`
	Entries       []json.RawMessage          `json:"entries"`
	Formats       []ytFormat                 `json:"formats"`
	Subtitles     map[string]json.RawMessage `json:"subtitles"`
	AutoCaptions  map[string]json.RawMessage `json:"automatic_captions"`
}

// subtitle languages worth offering: everything the uploader added, and the automatic ones only
// in the video's own language (yt-dlp lists ~100 machine translations otherwise)
func subLangs(in ytInfo) []map[string]any {
	out := []map[string]any{}
	seen := map[string]bool{}
	langs := make([]string, 0, len(in.Subtitles))
	for l := range in.Subtitles {
		langs = append(langs, l)
	}
	sort.Strings(langs)
	for _, l := range langs {
		if l == "live_chat" || seen[l] {
			continue
		}
		seen[l] = true
		out = append(out, map[string]any{"lang": l, "auto": false})
	}
	auto := make([]string, 0)
	for l := range in.AutoCaptions {
		if strings.HasSuffix(l, "-orig") {
			auto = append(auto, l)
		}
	}
	sort.Strings(auto)
	for _, l := range auto {
		base := strings.TrimSuffix(l, "-orig")
		if !seen[base] {
			seen[base] = true
			out = append(out, map[string]any{"lang": l, "auto": true})
		}
	}
	return out
}

type ytFormat struct {
	Height         *int    `json:"height"`
	Vcodec         string  `json:"vcodec"`
	Acodec         string  `json:"acodec"`
	Ext            string  `json:"ext"`
	Filesize       float64 `json:"filesize"`
	FilesizeApprox float64 `json:"filesize_approx"`
	Tbr            float64 `json:"tbr"`
	// storyboards (YouTube): sheets of small frames, rows×columns each, one sheet per fragment
	FormatNote string `json:"format_note"`
	Width      *int   `json:"width"`
	Rows       int    `json:"rows"`
	Columns    int    `json:"columns"`
	Fragments  []struct {
		URL      string  `json:"url"`
		Duration float64 `json:"duration"`
	} `json:"fragments"`
}

// filmstrip: n frames spread over the video, cut from the storyboard sheets yt-dlp lists, for the
// clip timeline. nil when the site has none.
func filmstrip(formats []ytFormat, duration float64, n int) map[string]any {
	var best *ytFormat
	for i := range formats {
		f := &formats[i]
		if f.FormatNote != "storyboard" || f.Rows <= 0 || f.Columns <= 0 || f.Width == nil || f.Height == nil || len(f.Fragments) == 0 {
			continue
		}
		// the smallest sheet whose frames are at least 80 px wide
		if best == nil || (*best.Width < 80 && *f.Width > *best.Width) || (*f.Width >= 80 && *f.Width < *best.Width) {
			best = f
		}
	}
	if best == nil || duration <= 0 {
		return nil
	}
	per := best.Rows * best.Columns
	full := best.Fragments[0].Duration // every sheet but the last covers this long
	tiles := []map[string]any{}
	for i := 0; i < n; i++ {
		t := (float64(i) + 0.5) / float64(n) * duration
		start := 0.0
		k := 0
		for k < len(best.Fragments)-1 && start+best.Fragments[k].Duration <= t {
			start += best.Fragments[k].Duration
			k++
		}
		fr := best.Fragments[k]
		frames := per // frames on this sheet: the last one is cut short with its fragment
		if full > 0 && fr.Duration < full {
			frames = max(1, int(math.Round(fr.Duration/full*float64(per))))
		}
		idx := 0
		if full > 0 {
			idx = min(frames-1, max(0, int((t-start)/full*float64(per))))
		}
		if !validURL(fr.URL) {
			return nil
		}
		rows := (frames + best.Columns - 1) / best.Columns
		tiles = append(tiles, map[string]any{"url": fr.URL, "x": idx % best.Columns, "y": idx / best.Columns, "rows": rows})
	}
	return map[string]any{"w": *best.Width, "h": *best.Height, "cols": best.Columns, "rows": best.Rows, "tiles": tiles}
}

// size of one format in bytes: exact, yt-dlp's estimate, or bitrate × duration. approx tells which.
func (f ytFormat) size(duration float64) (bytes float64, approx bool) {
	switch {
	case f.Filesize > 0:
		return f.Filesize, false
	case f.FilesizeApprox > 0:
		return f.FilesizeApprox, true
	case f.Tbr > 0 && duration > 0:
		return f.Tbr * 1000 / 8 * duration, true
	}
	return 0, true
}

func hasV(f ytFormat) bool { return f.Vcodec != "" && f.Vcodec != "none" }
func hasA(f ytFormat) bool { return f.Acodec != "" && f.Acodec != "none" }

// better reports whether a is preferred over b the way "-S res,ext:mp4:m4a" picks: wanted ext first, then bitrate.
func better(a, b ytFormat, ext string) bool {
	if (a.Ext == ext) != (b.Ext == ext) {
		return a.Ext == ext
	}
	return a.Tbr > b.Tbr
}

// estimateSizes: the expected file size for each height (best video of that height + best audio, as
// formatFor/-S choose them) and for audio only. 0 = unknown. Sizes are rounded estimates for the menu.
func estimateSizes(formats []ytFormat, duration float64) (map[int]map[string]any, map[string]any) {
	var bestA *ytFormat
	for i, f := range formats {
		if hasA(f) && !hasV(f) && (bestA == nil || better(f, *bestA, "m4a")) {
			bestA = &formats[i]
		}
	}
	aSize, aApprox := 0.0, true
	if bestA != nil {
		aSize, aApprox = bestA.size(duration)
	}
	bestV := map[int]ytFormat{}
	for _, f := range formats {
		if f.Height == nil || *f.Height <= 0 || !hasV(f) {
			continue
		}
		if cur, ok := bestV[*f.Height]; !ok || better(f, cur, "mp4") {
			bestV[*f.Height] = f
		}
	}
	out := map[int]map[string]any{}
	for h, f := range bestV {
		v, approx := f.size(duration)
		if v > 0 && !hasA(f) {
			if aSize > 0 {
				v += aSize
				approx = approx || aApprox
			} else {
				approx = true
			}
		}
		out[h] = map[string]any{"bytes": int64(v), "approx": approx}
	}
	audio := map[string]any{"m4a": int64(aSize), "approx": aApprox}
	// MP3 at --audio-quality 0 is VBR around 245 kb/s
	if duration > 0 {
		audio["mp3"] = int64(245000 / 8 * duration)
	} else {
		audio["mp3"] = int64(0)
	}
	return out, audio
}

func runJSON(q *Req, playlist bool) (*ytInfo, error) {
	cookieFile, err := writeCookies(q.Cookies)
	if err != nil {
		return nil, err
	}
	if cookieFile != "" {
		defer os.Remove(cookieFile)
	}
	qq := *q
	qq.Playlist = playlist
	args := append(commonArgs(&qq, cookieFile), "-J", "--flat-playlist", "--no-warnings", "--", q.URL)
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, tool("yt-dlp"), args...)
	cmd.Env = append(os.Environ(), "PYTHONIOENCODING=utf-8", "PYTHONUTF8=1")
	hideWindow(cmd)
	stopTreeOnTimeout(cmd)
	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr
	if err := cmd.Run(); err != nil {
		lines := strings.Split(strings.TrimSpace(stderr.String()), "\n")
		msg := pickError(lines)
		if msg == "" {
			msg = err.Error()
		}
		return nil, errors.New(explain(msg, lines))
	}
	var in ytInfo
	if err := json.Unmarshal(stdout.Bytes(), &in); err != nil {
		return nil, fmt.Errorf(tr("رد غير مفهوم من yt-dlp: %v", "unreadable yt-dlp output: %v"), err)
	}
	return &in, nil
}

func probe(q *Req) (map[string]any, error) {
	if !validURL(q.URL) {
		return nil, errors.New(tr("لينك غير صحيح", "invalid link"))
	}
	if tool("yt-dlp") == "" {
		return nil, errors.New(tr("yt-dlp مش موجود", "yt-dlp is missing"))
	}
	in, err := runJSON(q, false)
	if err != nil {
		return nil, err
	}
	res := map[string]any{
		"title": in.Title, "duration": int(in.Duration), "extractor": in.Extractor,
		"live": in.IsLive, "thumbnail": in.Thumbnail, "uploader": in.Uploader, "channel": in.Channel, "heights": []int{}, "hasAudio": false,
		"isPlaylist": false, "playlistCount": 0, "playlistTitle": "",
	}
	if in.Type == "playlist" {
		res["isPlaylist"] = true
		res["playlistTitle"] = in.Title
		res["playlistCount"] = max(in.PlaylistCount, len(in.Entries))
		return res, nil
	}
	seen := map[int]bool{}
	var heights []int
	hasAudio := false
	for _, f := range in.Formats {
		if f.Acodec != "" && f.Acodec != "none" {
			hasAudio = true
		}
		if f.Height != nil && *f.Height > 0 && f.Vcodec != "none" && !seen[*f.Height] {
			seen[*f.Height] = true
			heights = append(heights, *f.Height)
		}
	}
	sort.Sort(sort.Reverse(sort.IntSlice(heights)))
	if heights == nil {
		heights = []int{}
	}
	res["heights"] = heights
	res["subs"] = subLangs(*in)
	if fs := filmstrip(in.Formats, in.Duration, 10); fs != nil {
		res["filmstrip"] = fs
	}
	res["hasAudio"] = hasAudio || len(in.Formats) == 0
	sizes, audio := estimateSizes(in.Formats, in.Duration)
	bySize := map[string]any{}
	for h, s := range sizes {
		bySize[strconv.Itoa(h)] = s
	}
	res["sizes"] = bySize
	res["audioSizes"] = audio
	// فيديو جوه playlist (زي youtube.com/watch?v=..&list=..): نعرض الاختيارين
	if strings.Contains(q.URL, "list=") {
		if pl, err := runJSON(q, true); err == nil && pl.Type == "playlist" {
			res["playlistTitle"] = pl.Title
			res["playlistCount"] = max(pl.PlaylistCount, len(pl.Entries))
		}
	}
	return res, nil
}
