package main

import (
	"sync"
	"testing"
	"time"
)

// waiting jobs start in line order, and reorder changes who goes next
func TestLimiterOrder(t *testing.T) {
	l := newLimiter(1)
	if !l.acquire("run", func() bool { return false }, func() {}) {
		t.Fatal("first job should start")
	}
	var mu sync.Mutex
	started := []string{}
	var wg sync.WaitGroup
	for _, id := range []string{"a", "b", "c"} {
		wg.Add(1)
		go func(id string) {
			defer wg.Done()
			l.acquire(id, func() bool { return false }, func() {})
			mu.Lock()
			started = append(started, id)
			mu.Unlock()
			time.Sleep(10 * time.Millisecond)
			l.release()
		}(id)
		time.Sleep(15 * time.Millisecond) // a, b, c join the line in that order
	}
	l.reorder([]string{"c"}) // c first now
	l.release()
	wg.Wait()
	if len(started) != 3 || started[0] != "c" || started[1] != "a" || started[2] != "b" {
		t.Fatalf("order %v", started)
	}
}

// a job paused while it waits leaves the line and says "paused"
func TestPausedWhileQueued(t *testing.T) {
	l := newLimiter(1)
	l.acquire("run", func() bool { return false }, func() {})
	j := &job{}
	done := make(chan bool)
	go func() { done <- l.acquire("w", j.isCanceled, func() {}) }()
	time.Sleep(20 * time.Millisecond)
	j.mu.Lock()
	j.canceled, j.paused = true, true
	j.mu.Unlock()
	l.cond.Broadcast()
	if <-done || stopEvent(j) != "paused" || len(l.queue()) != 0 {
		t.Fatal("paused job should leave the queue")
	}
}
