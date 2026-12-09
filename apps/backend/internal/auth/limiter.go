package auth

import (
	"sync"
	"time"
)

const (
	loginFailureLimit = 5
	loginWindow       = 15 * time.Minute
)

type loginLimiter struct {
	mu       sync.Mutex
	failures map[string]loginFailures
}

type loginFailures struct {
	attempts     []time.Time
	blockedUntil time.Time
}

func newLoginLimiter() *loginLimiter {
	return &loginLimiter{failures: make(map[string]loginFailures)}
}

func (l *loginLimiter) blocked(key string, now time.Time) bool {
	l.mu.Lock()
	defer l.mu.Unlock()
	state := l.recentFailures(key, now)
	if now.Before(state.blockedUntil) {
		return true
	}
	return len(state.attempts) >= loginFailureLimit
}

func (l *loginLimiter) failed(key string, now time.Time) {
	l.mu.Lock()
	defer l.mu.Unlock()
	state := l.recentFailures(key, now)
	state.attempts = append(state.attempts, now)
	if len(state.attempts) >= loginFailureLimit {
		state.blockedUntil = now.Add(loginWindow)
	}
	l.failures[key] = state
}

func (l *loginLimiter) succeeded(key string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	delete(l.failures, key)
}

func (l *loginLimiter) recentFailures(key string, now time.Time) loginFailures {
	cutoff := now.Add(-loginWindow)
	state := l.failures[key]
	if now.Before(state.blockedUntil) {
		return state
	}
	if !state.blockedUntil.IsZero() && !now.Before(state.blockedUntil) {
		delete(l.failures, key)
		return loginFailures{}
	}
	failures := state.attempts
	firstRecent := 0
	for firstRecent < len(failures) && !failures[firstRecent].After(cutoff) {
		firstRecent++
	}
	state.attempts = failures[firstRecent:]
	if len(state.attempts) == 0 {
		delete(l.failures, key)
		return loginFailures{}
	}
	l.failures[key] = state
	return state
}
