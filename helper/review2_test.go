package main

import (
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
)

func TestReadLines(t *testing.T) {
	long := strings.Repeat("x", 200*1024)
	var got []string
	readLines(strings.NewReader("a\rb\n"+long+"\nlast"), func(s string) { got = append(got, s) })
	if len(got) != 4 || got[0] != "a" || got[1] != "b" || len(got[2]) != 64*1024 || got[3] != "last" {
		t.Fatalf("%d lines: %q %q … %q", len(got), got[0], got[1], got[len(got)-1])
	}
}

func TestIgnoresUserConfig(t *testing.T) {
	// a yt-dlp config on the machine (-o, --exec, a proxy…) must never change what the helper runs
	a := ytdlpArgs(&Req{JobID: "j", URL: "https://x.test/v"}, "/tmp", "", "")
	if a[0] != "--ignore-config" {
		t.Fatal(a[:3])
	}
}

func TestClaimWork(t *testing.T) {
	out := t.TempDir()
	q := &Req{JobID: "job-1", URL: "https://x.test/v"}
	if !claimWork(q, out) || ownedElsewhere(q, out) {
		t.Fatal("this helper can't own its own job")
	}
	owner := filepath.Join(workDir(q, out), ".owner")
	// another helper that's still running owns it (stand-in: the test runner that started this test)
	os.WriteFile(owner, []byte(strconv.Itoa(os.Getppid())), 0o644)
	if claimWork(q, out) || !ownedElsewhere(q, out) {
		t.Fatal("took a job another running helper owns")
	}
	discardWork(out, q)
	if _, err := os.Stat(owner); err != nil {
		t.Fatal("removed the files another helper is using")
	}
	// that helper has gone: the job is free again
	os.WriteFile(owner, []byte(strconv.Itoa(1<<30)), 0o644)
	if !claimWork(q, out) {
		t.Fatal("a dead helper still owns the job")
	}
}

func TestStopJobAfterTheEnd(t *testing.T) {
	jobsMu.Lock()
	j := &job{}
	jobs["ended"] = j
	jobsMu.Unlock()
	defer func() { jobsMu.Lock(); delete(jobs, "ended"); jobsMu.Unlock() }()
	j.mu.Lock()
	j.finishing = true
	j.mu.Unlock()
	if stopJob("ended", true) {
		t.Fatal("paused a job that is already finishing")
	}
}
