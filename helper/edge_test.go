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
		"‮evil‬", strings.Repeat("ع", 400), "  ", "name.", "COM1", "a:b*c?d\"e<f>g|h",
	} {
		got := safeFileName(in)
		if strings.HasPrefix(got, ".") || strings.ContainsAny(got, `/\:*?"<>|`) {
			t.Errorf("%q → %q", in, got)
		}
		switch strings.ToUpper(got) {
		case "CON", "NUL", "COM1":
			t.Errorf("%q → reserved %q", in, got)
		}
		if len(got) > 240 {
			t.Errorf("%q → too long (%d)", in, len(got))
		}
	}
}

// A paused job that's thrown away leaves no half files behind, and touches no one else's.
func TestDiscardPaused(t *testing.T) {
	d := t.TempDir()
	q := &Req{JobID: "job-123-abc"}
	w := workName(q)
	for _, n := range []string{w + ".mp4.part", w + ".f137.mp4.part", w + ".mp4.ytdl", "hudhudother.mp4.part", "keep.mp4"} {
		os.WriteFile(filepath.Join(d, n), []byte("x"), 0o644)
	}
	removePartials(d, w)
	left, _ := os.ReadDir(d)
	if len(left) != 2 {
		t.Fatalf("left %v", left)
	}
}

// Two jobs in one folder: their burn temp files never share a name.
func TestBurnTempNamesPerJob(t *testing.T) {
	a, b := workName(&Req{JobID: "1700000000-aaa"}), workName(&Req{JobID: "1700000000-bbb"})
	if a == b {
		t.Fatal("same work name for two jobs")
	}
}
