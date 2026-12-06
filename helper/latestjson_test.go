package main

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

// latest.json is read first; the API is only the fallback
func TestLatestReleaseFromJSON(t *testing.T) {
	api := 0
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/latest.json" {
			w.Write([]byte(`{"tag":"v9.1.0","assets":[{"name":"hudhud-v9.1.0-windows.zip","browser_download_url":"https://x/y.zip"}]}`))
			return
		}
		api++
		w.Write([]byte(`{"tag_name":"v9.0.0","assets":[]}`))
	}))
	defer srv.Close()
	oldJ, oldA := latestJSON, releaseAPI
	defer func() { latestJSON, releaseAPI = oldJ, oldA }()
	latestJSON, releaseAPI = srv.URL+"/latest.json", defaultReleaseAPI
	r, err := latestRelease()
	if err != nil || r.Tag != "v9.1.0" || r.asset("hudhud-v9.1.0-windows.zip") == "" || api != 0 {
		t.Fatalf("got %+v %v api=%d", r, err, api)
	}
	latestJSON = srv.URL + "/missing.json" // 404 → API (here: the test server's fallback path)
	releaseAPI = srv.URL + "/api"
	if r, err := latestRelease(); err != nil || r.Tag != "v9.0.0" {
		t.Fatalf("fallback: %+v %v", r, err)
	}
}
