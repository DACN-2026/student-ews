package auth

import (
	"testing"
	"time"
)

func TestLoginLimiterBlocksAfterFiveFailuresAndResetsAfterWindow(t *testing.T) {
	limiter := newLoginLimiter()
	start := time.Date(2026, 9, 23, 8, 0, 0, 0, time.UTC)

	for attempt := 0; attempt < loginFailureLimit; attempt++ {
		if limiter.blocked("admin\x00127.0.0.1", start) {
			t.Fatalf("attempt %d was blocked before the failure threshold", attempt+1)
		}
		limiter.failed("admin\x00127.0.0.1", start)
	}

	if !limiter.blocked("admin\x00127.0.0.1", start.Add(time.Second)) {
		t.Fatal("expected requests to be blocked after five failures")
	}
	if limiter.blocked("admin\x00127.0.0.1", start.Add(loginWindow+time.Second)) {
		t.Fatal("expected the limiter to reset after the cooldown")
	}

	limiter.failed("admin\x00127.0.0.1", start.Add(loginWindow+2*time.Second))
	limiter.succeeded("admin\x00127.0.0.1")
	if limiter.blocked("admin\x00127.0.0.1", start.Add(loginWindow+3*time.Second)) {
		t.Fatal("successful login should clear failures")
	}
}
