package httpapi

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strconv"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
)

func TestRateLimiterMiddlewareEnforcesLimitRetryAfterAndEnvelope(t *testing.T) {
	gin.SetMode(gin.TestMode)

	now := time.Date(2026, 12, 19, 10, 0, 0, 0, time.UTC)
	limiter := NewRateLimiter(RateLimitOptions{
		Limit:  2,
		Window: time.Minute,
		Now:    func() time.Time { return now },
	})

	router := gin.New()
	router.POST("/test", limiter.Middleware(), func(c *gin.Context) {
		WriteSuccess(c, gin.H{"ok": true})
	})

	doReq := func(remoteAddr string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(http.MethodPost, "/test", nil)
		req.RemoteAddr = remoteAddr
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		return rec
	}

	// First two requests pass
	for i := 0; i < 2; i++ {
		rec := doReq("203.0.113.10:12345")
		if rec.Code != http.StatusOK {
			t.Fatalf("req %d status=%d want 200 body=%s", i+1, rec.Code, rec.Body.String())
		}
	}

	// Third request at +15s is rejected with 429 + Retry-After + standard envelope
	now = now.Add(15 * time.Second)
	rec := doReq("203.0.113.10:12345")
	if rec.Code != http.StatusTooManyRequests {
		t.Fatalf("3rd req status=%d want 429 body=%s", rec.Code, rec.Body.String())
	}
	retryAfter, err := strconv.Atoi(rec.Header().Get("Retry-After"))
	if err != nil || retryAfter != 45 {
		t.Fatalf("Retry-After=%q parsed=%d err=%v, want 45", rec.Header().Get("Retry-After"), retryAfter, err)
	}
	var env struct {
		Code    int             `json:"code"`
		Message string          `json:"message"`
		Data    json.RawMessage `json:"data"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &env); err != nil {
		t.Fatalf("unmarshal 429 body: %v", err)
	}
	if env.Code != http.StatusTooManyRequests || env.Message != "too many requests" || string(env.Data) != "null" {
		t.Fatalf("unexpected 429 envelope: %+v", env)
	}

	// Different IP is unaffected
	otherRec := doReq("203.0.113.11:54321")
	if otherRec.Code != http.StatusOK {
		t.Fatalf("other IP status=%d want 200", otherRec.Code)
	}

	// After window slides past original requests, original IP passes again
	now = now.Add(46 * time.Second)
	recoveredRec := doReq("203.0.113.10:12345")
	if recoveredRec.Code != http.StatusOK {
		t.Fatalf("recovered status=%d want 200 body=%s", recoveredRec.Code, recoveredRec.Body.String())
	}
}

func TestRateLimiterCustomKeyFunc(t *testing.T) {
	gin.SetMode(gin.TestMode)

	now := time.Date(2026, 12, 19, 10, 0, 0, 0, time.UTC)
	router := gin.New()
	router.POST("/custom", NewRateLimitMiddleware(RateLimitOptions{
		Limit:  1,
		Window: time.Minute,
		Now:    func() time.Time { return now },
		KeyFunc: func(c *gin.Context) string {
			return c.GetHeader("X-Tenant-ID")
		},
	}), func(c *gin.Context) {
		WriteSuccess(c, gin.H{"ok": true})
	})

	req1 := httptest.NewRequest(http.MethodPost, "/custom", nil)
	req1.Header.Set("X-Tenant-ID", "tenant-a")
	rec1 := httptest.NewRecorder()
	router.ServeHTTP(rec1, req1)
	if rec1.Code != http.StatusOK {
		t.Fatalf("tenant-a 1st status=%d want 200", rec1.Code)
	}

	req2 := httptest.NewRequest(http.MethodPost, "/custom", nil)
	req2.Header.Set("X-Tenant-ID", "tenant-a")
	rec2 := httptest.NewRecorder()
	router.ServeHTTP(rec2, req2)
	if rec2.Code != http.StatusTooManyRequests {
		t.Fatalf("tenant-a 2nd status=%d want 429", rec2.Code)
	}

	req3 := httptest.NewRequest(http.MethodPost, "/custom", nil)
	req3.Header.Set("X-Tenant-ID", "tenant-b")
	rec3 := httptest.NewRecorder()
	router.ServeHTTP(rec3, req3)
	if rec3.Code != http.StatusOK {
		t.Fatalf("tenant-b 1st status=%d want 200", rec3.Code)
	}
}

func TestRateLimiterSweepAndMaxKeysPreventMemoryLeak(t *testing.T) {
	now := time.Date(2026, 12, 19, 10, 0, 0, 0, time.UTC)
	limiter := NewRateLimiter(RateLimitOptions{
		Limit:   5,
		Window:  time.Minute,
		MaxKeys: 8,
		Now:     func() time.Time { return now },
	})

	// Flooding with 32 distinct IPs must stay bounded at MaxKeys
	for i := 0; i < 32; i++ {
		now = now.Add(time.Millisecond)
		allowed, _ := limiter.Allow(fmt.Sprintf("198.51.100.%d", i))
		if !allowed {
			t.Fatalf("first request for distinct IP %d should be allowed", i)
		}
		if count := limiter.KeyCount(); count > 8 {
			t.Fatalf("key count %d exceeded MaxKeys=8", count)
		}
	}

	// Advancing past window + sweep cleans all expired entries
	now = now.Add(2 * time.Minute)
	limiter.Sweep()
	if count := limiter.KeyCount(); count != 0 {
		t.Fatalf("expected 0 keys after sweep, got %d", count)
	}
}

func TestRateLimiterStartCleanupAndConcurrency(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	limiter := NewRateLimiter(RateLimitOptions{
		Limit:  25,
		Window: time.Minute,
	})
	limiter.StartCleanup(ctx, 10*time.Millisecond)

	var allowedCount atomic.Int32
	var rejectedCount atomic.Int32
	var wg sync.WaitGroup

	const workers = 16
	const perWorker = 5
	for i := 0; i < workers; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for j := 0; j < perWorker; j++ {
				ok, retryAfter := limiter.Allow("192.0.2.99")
				if ok {
					allowedCount.Add(1)
				} else {
					if retryAfter <= 0 {
						t.Errorf("expected positive retryAfter on rejection, got %v", retryAfter)
					}
					rejectedCount.Add(1)
				}
			}
		}()
	}
	wg.Wait()
	cancel()

	if got := allowedCount.Load(); got != 25 {
		t.Fatalf("allowed=%d want 25", got)
	}
	if got := rejectedCount.Load(); got != workers*perWorker-25 {
		t.Fatalf("rejected=%d want %d", got, workers*perWorker-25)
	}
}

func TestRateLimiterDisabledWhenZeroLimit(t *testing.T) {
	gin.SetMode(gin.TestMode)
	limiter := NewRateLimiter(RateLimitOptions{Limit: 0, Window: time.Minute})
	router := gin.New()
	router.GET("/open", limiter.Middleware(), func(c *gin.Context) {
		WriteSuccess(c, gin.H{"ok": true})
	})

	for i := 0; i < 5; i++ {
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/open", nil))
		if rec.Code != http.StatusOK {
			t.Fatalf("disabled limiter blocked request %d: status=%d", i+1, rec.Code)
		}
	}
}
