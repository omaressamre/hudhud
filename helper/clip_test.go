package main

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestClipArgs(t *testing.T) {
	q := &Req{JobID: "j1", URL: "https://x.test/v", ClipStart: 80, ClipEnd: 110}
	a := strings.Join(ytdlpArgs(q, "/tmp", "", ""), " ")
	if !strings.Contains(a, "--download-sections *80.00-110.00") || !strings.Contains(a, "--force-keyframes-at-cuts") {
		t.Fatal(a)
	}
	q.ClipFast = true
	if strings.Contains(strings.Join(ytdlpArgs(q, "/tmp", "", ""), " "), "--force-keyframes-at-cuts") {
		t.Fatal("fast clip re-encodes")
	}
	q.Subs = true
	if strings.Contains(strings.Join(ytdlpArgs(q, "/tmp", "", ""), " "), "--write-subs") {
		t.Fatal("clip asked for subtitles with the full video's timing")
	}
	for _, bad := range []*Req{{ClipStart: 10, ClipEnd: 5}, {ClipStart: -1, ClipEnd: 5}, {ClipStart: 1, ClipEnd: 9, Playlist: true}} {
		if bad.clip() != 0 {
			t.Errorf("%+v is a clip", bad)
		}
	}
}

func TestClipLabel(t *testing.T) {
	cases := map[[2]float64]string{{80, 110}: " (1.20 - 1.50)", {0, 15}: " (0.00 - 0.15)", {3700, 3730.5}: " (1.01.40 - 1.02.10)"}
	for in, want := range cases {
		if got := clipLabel(&Req{ClipStart: in[0], ClipEnd: in[1]}); got != want {
			t.Errorf("%v → %q, want %q", in, got, want)
		}
	}
	if strings.ContainsAny(clipLabel(&Req{ClipStart: 1, ClipEnd: 2}), `:/\`) {
		t.Fatal("not a valid Windows name")
	}
}

func TestFilmstrip(t *testing.T) {
	raw := `[{"format_note":"storyboard","vcodec":"none","width":48,"height":27,"rows":10,"columns":10,"fragments":[{"url":"https://i.test/a.jpg","duration":100}]},
	{"format_note":"storyboard","vcodec":"none","width":160,"height":90,"rows":5,"columns":5,"fragments":[{"url":"https://i.test/s0.jpg","duration":50},{"url":"https://i.test/s1.jpg","duration":50}]},
	{"format_note":"storyboard","vcodec":"none","width":320,"height":180,"rows":3,"columns":3,"fragments":[{"url":"https://i.test/b.jpg","duration":100}]}]`
	var f []ytFormat
	if err := json.Unmarshal([]byte(raw), &f); err != nil {
		t.Fatal(err)
	}
	fs := filmstrip(f, 100, 10)
	if fs == nil || fs["w"] != 160 {
		t.Fatalf("picked %v", fs)
	}
	tiles := fs["tiles"].([]map[string]any)
	if len(tiles) != 10 || tiles[0]["url"] != "https://i.test/s0.jpg" || tiles[9]["url"] != "https://i.test/s1.jpg" || tiles[9]["y"] != 4 {
		t.Fatalf("tiles %v", tiles)
	}
	if filmstrip(nil, 100, 10) != nil {
		t.Fatal("no storyboard should give nil")
	}
}
