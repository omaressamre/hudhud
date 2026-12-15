package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// Titles from the wild: none may produce an empty, hidden, reserved or path-escaping name.
func TestSafeFileNameEdges(t *testing.T) {
	for _, in := range []string{
		"..", "...", ".hidden", "CON", "nul", "a/b\\c", "100% [Official] {4K}", "فيديو 🎬 جديد",
		"‮evil‬", strings.Repeat("ع", 400), "  ", "name.", "COM1", "a:b*c?d\"e<f>g|h", "com4", "NUL.txt", "LPT9", "Con .mp4",
	} {
		got := safeFileName(in)
		if strings.HasPrefix(got, ".") || strings.ContainsAny(got, `/\:*?"<>|`) {
			t.Errorf("%q → %q", in, got)
		}
		if winReserved(got) {
			t.Errorf("%q → reserved %q", in, got)
		}
		if seg := cleanSegment(in); winReserved(seg) || len(seg) > 150 {
			t.Errorf("folder %q → %q", in, seg)
		}
		if len(got) > 240 {
			t.Errorf("%q → too long (%d)", in, len(got))
		}
	}
}

// A job that's thrown away (cancelled, failed, a paused one removed) leaves nothing of its own
// behind, and touches nothing that isn't its own: not another download's .part, not the user's files.
func TestDiscardWork(t *testing.T) {
	d := t.TempDir()
	q := &Req{JobID: "job-123-abc"}
	w := workName(q)
	os.MkdirAll(workDir(q, d), 0o755)
	for _, n := range []string{"." + w + "/" + w + ".f137.mp4.part", "." + w + "/" + w + ".f140.m4a", "." + w + "/" + w + ".mp4.ytdl",
		w + ".mp4", w + ".ar.srt", "hudhudother.mp4.part", "keep.mp4", "PL holiday video.mp4.part"} {
		os.WriteFile(filepath.Join(d, n), []byte("x"), 0o644)
	}
	discardWork(d, q)
	left, _ := os.ReadDir(d)
	var names []string
	for _, e := range left {
		names = append(names, e.Name())
	}
	if strings.Join(names, ",") != "PL holiday video.mp4.part,hudhudother.mp4.part,keep.mp4" {
		t.Fatalf("left %v", names)
	}
}

// Two jobs in one folder: their burn temp files never share a name.
func TestBurnTempNamesPerJob(t *testing.T) {
	a, b := workName(&Req{JobID: "1700000000-aaa"}), workName(&Req{JobID: "1700000000-bbb"})
	if a == b {
		t.Fatal("same work name for two jobs")
	}
}
