package main

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

func TestExportArgs(t *testing.T) {
	a := strings.Join(exportArgs("whatsapp", 600), " ")
	// 10 minutes in 60 MB: about 700 kb/s of picture
	if !strings.Contains(a, "-b:v 710k") || !strings.Contains(a, "libx264") || !strings.Contains(a, "+faststart") || strings.Contains(a, "crop=") {
		t.Fatal(a)
	}
	if a := strings.Join(exportArgs("whatsapp", 20), " "); !strings.Contains(a, "-b:v 2500k") {
		t.Fatal("short video: capped at 2500k:", a)
	}
	if a := strings.Join(exportArgs("whatsapp", 4*3600), " "); !strings.Contains(a, "-b:v 300k") {
		t.Fatal("very long video: floor 300k:", a)
	}
	if a := strings.Join(exportArgs("reels", 30), " "); !strings.Contains(a, "crop=") || !strings.Contains(a, "scale=720:1280") {
		t.Fatal(a)
	}
	if exportLabel(&Req{Export: "whatsapp"}) != " (WhatsApp)" || exportLabel(&Req{Export: "reels"}) != " (Reels)" || exportLabel(&Req{}) != "" {
		t.Fatal("labels")
	}
}

// A real export with ffmpeg: a 1080p webm landscape video becomes H.264 MP4 ≤ 1280 wide; reels: 720x1280.
func TestExportVideo(t *testing.T) {
	ff, err := exec.LookPath("ffmpeg")
	if err != nil {
		t.Skip("no ffmpeg")
	}
	dir := t.TempDir()
	src := filepath.Join(dir, "in.webm")
	if out, err := exec.Command(ff, "-v", "error", "-f", "lavfi", "-i", "testsrc=size=1920x1080:rate=25:duration=3", "-f", "lavfi", "-i", "sine=duration=3",
		"-c:v", "libvpx-vp9", "-deadline", "realtime", "-c:a", "libopus", "-shortest", src).CombinedOutput(); err != nil {
		t.Skip("can't make a webm here:", string(out))
	}
	for _, c := range []struct{ mode, size string }{{"whatsapp", "1280x720"}, {"reels", "720x1280"}} {
		in := filepath.Join(dir, c.mode+".webm")
		b, _ := os.ReadFile(src)
		os.WriteFile(in, b, 0o644)
		q := &Req{JobID: "x-" + c.mode, Export: c.mode}
		out, err := exportVideo(q, &job{}, in)
		if err != nil {
			t.Fatal(c.mode, err)
		}
		if filepath.Ext(out) != ".mp4" {
			t.Fatal(out)
		}
		if _, err := os.Stat(in); err == nil {
			t.Fatal("the original is still there")
		}
		info, _ := exec.Command(ff, "-hide_banner", "-i", out).CombinedOutput()
		s := string(info)
		if !strings.Contains(s, "h264") || !strings.Contains(s, "aac") || !strings.Contains(s, c.size) {
			t.Fatal(c.mode, s)
		}
	}
}
