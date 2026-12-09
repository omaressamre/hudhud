package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestAlreadyThereAndFreeName(t *testing.T) {
	for line, want := range map[string]string{
		"[download] /x/رحلة على النيل.mp4 has already been downloaded": "/x/رحلة على النيل.mp4",
		"[ExtractAudio] Post-process file /x/a.mp3 exists, skipping":    "/x/a.mp3",
		"[download]  12.0% of 3.00MiB":                                   "",
	} {
		if got := alreadyThere(line); got != want {
			t.Errorf("%q → %q, want %q", line, got, want)
		}
	}
	d := t.TempDir()
	for _, f := range []string{"Clip.mp4", "Clip (2).mp4"} {
		os.WriteFile(filepath.Join(d, f), []byte("x"), 0o644)
	}
	if got := nextFreeBase(filepath.Join(d, "Clip.mp4")); got != "Clip (3)" {
		t.Fatalf("got %q", got)
	}
	if got := nextFreeBase(filepath.Join(d, "Clip (2).mp4")); got != "Clip (3)" {
		t.Fatalf("from (2): got %q", got)
	}
}
