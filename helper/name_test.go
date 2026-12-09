package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestGiveRealName(t *testing.T) {
	d := t.TempDir()
	w := func(n string) { os.WriteFile(filepath.Join(d, n), []byte("x"), 0o644) }
	w("Facebook.mp4") // an older download with the same title
	w("hudhud-abc.mp4")
	w("hudhud-abc.ar.srt")
	got, err := giveRealName(d, "hudhud-abc", "Facebook", filepath.Join(d, "hudhud-abc.mp4"))
	if err != nil || filepath.Base(got) != "Facebook (2).mp4" {
		t.Fatalf("got %q %v", got, err)
	}
	if _, err := os.Stat(filepath.Join(d, "Facebook (2).ar.srt")); err != nil {
		t.Fatal("subtitle file should follow the video's name")
	}
	if _, err := os.Stat(filepath.Join(d, "Facebook.mp4")); err != nil {
		t.Fatal("the older file must stay")
	}
	for in, want := range map[string]string{`a/b:c*?"d`: "a b c d", "  title. ": "title", ".hidden": "hidden", "CON": "CON_", "": ""} {
		if got := safeFileName(in); got != want {
			t.Errorf("safeFileName(%q) = %q, want %q", in, got, want)
		}
	}
}
