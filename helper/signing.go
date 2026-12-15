package main

// Updates are signed. The release workflow signs SHA256SUMS.txt with a private key that lives only in
// the repository's Actions secrets; the helper checks that signature with this public key before it
// trusts any checksum. Someone who could publish a release (a stolen token, a bad build tool) still
// can't make helpers install their files.

import (
	"crypto/ed25519"
	"encoding/base64"
	"net/url"
	"os"
	"strings"
)

const releasePubKey = "nq70auH0GoQb7FKUnHtvQssyZt01TOtdZisvfk2UvwU="

// releaseKey: the public key above. Tests that serve a fake release from this computer may give
// their own (HUDHUD_TEST_PUBKEY) — only together with a release address on 127.0.0.1.
func releaseKey() ed25519.PublicKey {
	if k := os.Getenv("HUDHUD_TEST_PUBKEY"); k != "" && localTestServer(releaseAPI) {
		if b, err := base64.StdEncoding.DecodeString(k); err == nil && len(b) == ed25519.PublicKeySize {
			return b
		}
	}
	b, _ := base64.StdEncoding.DecodeString(releasePubKey)
	return b
}

func localTestServer(u string) bool {
	p, err := url.Parse(u)
	return err == nil && p.Scheme == "http" && (p.Hostname() == "127.0.0.1" || p.Hostname() == "localhost")
}

// signedBy: sig (base64, as in SHA256SUMS.txt.sig) is a signature of data by key
func signedBy(key ed25519.PublicKey, data []byte, sig string) bool {
	b, err := base64.StdEncoding.DecodeString(strings.TrimSpace(sig))
	return err == nil && len(key) == ed25519.PublicKeySize && ed25519.Verify(key, data, b)
}

// newerVersion: a > b, comparing numbers (0.13.10 > 0.13.9)
func newerVersion(a, b string) bool {
	pa, pb := strings.Split(strings.TrimPrefix(a, "v"), "."), strings.Split(strings.TrimPrefix(b, "v"), ".")
	for i := 0; i < 3; i++ {
		x, y := 0, 0
		if i < len(pa) {
			x = atoiPrefix(pa[i])
		}
		if i < len(pb) {
			y = atoiPrefix(pb[i])
		}
		if x != y {
			return x > y
		}
	}
	return false
}

func atoiPrefix(s string) int {
	n := 0
	for _, c := range s {
		if c < '0' || c > '9' {
			break
		}
		n = n*10 + int(c-'0')
	}
	return n
}
