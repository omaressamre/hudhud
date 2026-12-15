package main

import (
	"archive/zip"
	"bytes"
	"crypto/ed25519"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func makeZip(t *testing.T, files map[string]string) []byte {
	t.Helper()
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	for name, body := range files {
		w, err := zw.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		w.Write([]byte(body))
	}
	zw.Close()
	return buf.Bytes()
}

func setupInstall(t *testing.T) (dir string) {
	t.Helper()
	dir = t.TempDir()
	exeDir = dir
	exe := filepath.Join(dir, filepath.Base(helperEntry()))
	os.WriteFile(exe, []byte("old-helper"), 0o755)
	exePath = func() string { return exe }
	os.MkdirAll(filepath.Join(dir, "extension", "lib"), 0o755)
	os.WriteFile(filepath.Join(dir, "extension", "manifest.json"), []byte(`{"version":"0.8.1"}`), 0o644)
	os.WriteFile(filepath.Join(dir, "extension", "lib", "gone.js"), []byte("old"), 0o644)
	os.WriteFile(filepath.Join(dir, "install-id"), []byte("abc123\n"), 0o644)
	return dir
}

func serveRelease(t *testing.T, zipBytes []byte, badSum bool) {
	serveReleaseAs(t, "hudhud-v9.9.9-"+osLabel()+".zip", zipBytes, badSum)
}

func serveReleaseAs(t *testing.T, name string, zipBytes []byte, badSum bool) {
	serveReleaseOpts(t, name, zipBytes, badSum, "v9.9.9", "good")
}

// serveReleaseOpts: a fake release on 127.0.0.1, signed with a test key the helper is told to
// trust (sign: "good", "bad" = signed by another key, "none" = no signature file)
func serveReleaseOpts(t *testing.T, name string, zipBytes []byte, badSum bool, tag, sign string) {
	t.Helper()
	pub, priv, _ := ed25519.GenerateKey(nil)
	_, other, _ := ed25519.GenerateKey(nil)
	t.Setenv("HUDHUD_TEST_PUBKEY", base64.StdEncoding.EncodeToString(pub))
	sum := sha256.Sum256(zipBytes)
	hexsum := hex.EncodeToString(sum[:])
	if badSum {
		hexsum = strings.Repeat("0", 64)
	}
	mux := http.NewServeMux()
	var srv *httptest.Server
	sums := fmt.Sprintf("%s  %s\n%s  other.zip\n", hexsum, name, strings.Repeat("1", 64))
	key := priv
	if sign == "bad" {
		key = other
	}
	sig := base64.StdEncoding.EncodeToString(ed25519.Sign(key, []byte(sums)))
	mux.HandleFunc("/latest", func(w http.ResponseWriter, r *http.Request) {
		assets := []map[string]string{
			{"name": name, "browser_download_url": srv.URL + "/pkg"},
			{"name": "hudhud-v9.9.9-extension-only.zip", "browser_download_url": srv.URL + "/nope"},
			{"name": "SHA256SUMS.txt", "browser_download_url": srv.URL + "/sums"},
		}
		if sign != "none" {
			assets = append(assets, map[string]string{"name": "SHA256SUMS.txt.sig", "browser_download_url": srv.URL + "/sig"})
		}
		json.NewEncoder(w).Encode(map[string]any{"tag_name": tag, "assets": assets})
	})
	mux.HandleFunc("/pkg", func(w http.ResponseWriter, r *http.Request) { w.Write(zipBytes) })
	mux.HandleFunc("/sums", func(w http.ResponseWriter, r *http.Request) { fmt.Fprint(w, sums) })
	mux.HandleFunc("/sig", func(w http.ResponseWriter, r *http.Request) { fmt.Fprint(w, sig) })
	srv = httptest.NewServer(mux)
	t.Cleanup(srv.Close)
	releaseAPI = srv.URL + "/latest"
}

func TestSelfUpdate(t *testing.T) {
	dir := setupInstall(t)
	serveRelease(t, makeZip(t, map[string]string{
		helperEntry():                  "new-helper",
		"extension/manifest.json":      `{"version":"9.9.9"}`,
		"extension/popup.html":         "<html>",
		"extension/../evil.txt":        "nope",
		"install.sh":                   "#!/bin/sh",
		"bin/hudhud-helper-plan9-mips": "other arch",
	}), false)

	if info()["installId"] != "abc123" || info()["extVersion"] != "0.8.1" {
		t.Fatalf("info before: %v", info())
	}
	res, err := selfUpdate(false)
	if err != nil {
		t.Fatal(err)
	}
	if res["version"] != "9.9.9" {
		t.Fatalf("version %v", res)
	}
	b, _ := os.ReadFile(exePath())
	if string(b) != "new-helper" {
		t.Fatalf("helper not replaced: %q", b)
	}
	if managedExtensionVersion() != "9.9.9" {
		t.Fatal("extension not replaced")
	}
	if _, err := os.Stat(filepath.Join(dir, "extension", "lib", "gone.js")); err == nil {
		t.Fatal("old extension files left behind")
	}
	stamp, _ := os.ReadFile(filepath.Join(dir, "extension", "hudhud-install.json"))
	if !strings.Contains(string(stamp), `"abc123"`) {
		t.Fatalf("install stamp %q", stamp)
	}
	for _, p := range []string{"evil.txt", ".update", "extension.old"} {
		if _, err := os.Stat(filepath.Join(dir, p)); err == nil {
			t.Fatalf("%s should not exist", p)
		}
	}
	cleanupOldUpdate()
}

func TestSelfUpdateBadChecksum(t *testing.T) {
	dir := setupInstall(t)
	serveRelease(t, makeZip(t, map[string]string{helperEntry(): "new", "extension/manifest.json": `{"version":"9.9.9"}`}), true)
	if _, err := selfUpdate(false); err == nil || !strings.Contains(err.Error(), "checksum") {
		t.Fatalf("want checksum error, got %v", err)
	}
	b, _ := os.ReadFile(exePath())
	if string(b) != "old-helper" || managedExtensionVersion() != "0.8.1" {
		t.Fatal("install changed after a failed update")
	}
	_ = dir
}

func TestSelfUpdateNeedsManagedInstall(t *testing.T) {
	dir := setupInstall(t)
	os.Remove(filepath.Join(dir, "install-id"))
	if _, err := selfUpdate(false); err == nil {
		t.Fatal("want error without install-id")
	}
}

func TestSelfUpdateIncompletePackage(t *testing.T) {
	setupInstall(t)
	serveRelease(t, makeZip(t, map[string]string{"extension/manifest.json": `{"version":"9.9.9"}`}), false)
	if _, err := selfUpdate(false); err == nil {
		t.Fatal("want error for a package without the helper")
	}
	if managedExtensionVersion() != "0.8.1" {
		t.Fatal("install changed after a failed update")
	}
}

func TestSelfUpdateLegacyAssetName(t *testing.T) {
	// the old package name carries no version: never installed from a signed release
	setupInstall(t)
	serveReleaseAs(t, legacyAssetName(), makeZip(t, map[string]string{helperEntry(): "new-helper", "extension/manifest.json": `{"version":"9.9.9"}`}), false)
	if _, err := selfUpdate(false); err == nil {
		t.Fatal("installed a package without its version in the name")
	}
	if managedExtensionVersion() != "0.8.1" {
		t.Fatal("install changed")
	}
}

// An old signed package (its checksums and signature) under a newer tag is refused.
func TestSelfUpdateReplayOldPackage(t *testing.T) {
	setupInstall(t)
	old := makeZip(t, map[string]string{helperEntry(): "OLD", "extension/manifest.json": `{"version":"0.12.0"}`})
	// signed sums list hudhud-v0.12.0-<os>.zip; the release says v99.0.0
	serveReleaseOpts(t, "hudhud-v0.12.0-"+osLabel()+".zip", old, false, "v99.0.0", "good")
	if _, err := selfUpdate(false); err == nil {
		t.Fatal("an old signed package was installed as 99.0.0")
	}
	b, _ := os.ReadFile(exePath())
	if string(b) != "old-helper" {
		t.Fatal("helper replaced")
	}
}

func TestSelfUpdateHelperOnly(t *testing.T) {
	dir := setupInstall(t)
	os.Remove(filepath.Join(dir, "install-id")) // Firefox installs don't need the managed extension
	serveRelease(t, makeZip(t, map[string]string{helperEntry(): "new-helper"}), false)
	if _, err := selfUpdate(true); err != nil {
		t.Fatal(err)
	}
	b, _ := os.ReadFile(exePath())
	if string(b) != "new-helper" || managedExtensionVersion() != "0.8.1" {
		t.Fatalf("helper %q ext %s", b, managedExtensionVersion())
	}
}

// Only signed, newer releases are installed; the install stays as it was otherwise.
func TestSelfUpdateRefuses(t *testing.T) {
	setLang("en")
	defer setLang("ar")
	pkg := func(t *testing.T) []byte {
		return makeZip(t, map[string]string{helperEntry(): "new", "extension/manifest.json": `{"version":"9.9.9"}`})
	}
	for _, c := range []struct{ name, tag, sign, want string }{
		{"unsigned", "v9.9.9", "none", "signed"},
		{"signed by someone else", "v9.9.9", "bad", "signature"},
		{"older version", "v0.0.1", "good", "latest"},
		{"same version", "v" + Version, "good", "latest"},
	} {
		t.Run(c.name, func(t *testing.T) {
			setupInstall(t)
			serveReleaseOpts(t, "hudhud-"+c.tag+"-"+osLabel()+".zip", pkg(t), false, c.tag, c.sign)
			_, err := selfUpdate(false)
			if err == nil || !strings.Contains(err.Error(), c.want) {
				t.Fatalf("want %q error, got %v", c.want, err)
			}
			b, _ := os.ReadFile(exePath())
			if string(b) != "old-helper" || managedExtensionVersion() != "0.8.1" {
				t.Fatal("install changed")
			}
		})
	}
}

// A test key is only trusted for a release served from this computer.
func TestTestKeyOnlyLocally(t *testing.T) {
	pub, _, _ := ed25519.GenerateKey(nil)
	t.Setenv("HUDHUD_TEST_PUBKEY", base64.StdEncoding.EncodeToString(pub))
	old := releaseAPI
	defer func() { releaseAPI = old }()
	releaseAPI = "https://evil.example/latest"
	if base64.StdEncoding.EncodeToString(releaseKey()) != releasePubKey {
		t.Fatal("test key trusted for a remote address")
	}
	if !newerVersion("0.13.10", "0.13.9") || newerVersion("0.13.1", "0.13.1") || newerVersion("0.8.0", "0.13.1") {
		t.Fatal("version compare")
	}
}
