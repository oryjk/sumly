package httpapi

import (
	"context"
	"math"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	sharedhttp "gitee.com/oryjk/sumly/sumly_go/internal/shared/http"
	"github.com/gin-gonic/gin"
)

const (
	defaultMaxRateLimitKeys = 4096
	rateLimitExceededMsg    = "too many requests"
)

// RateLimitOptions 配置轻量级内存滑动窗口限流中间件。
type RateLimitOptions struct {
	// Limit 为单个时间窗口内允许的最大请求数；<= 0 时不启用限流。
	Limit int
	// Window 为滑动统计窗口时长；<= 0 时不启用限流。
	Window time.Duration
	// KeyFunc 从请求提取限流键；为空时默认使用 c.ClientIP()。
	KeyFunc func(*gin.Context) string
	// Now 提供当前时间；为空时默认使用 time.Now。
	Now func() time.Time
	// MaxKeys 限制内存中保留的最大 key 数量以防内存泄漏；<= 0 时默认 4096。
	MaxKeys int
}

// RateLimiter 是线程安全的内存滑动窗口限流器，带定期清理与容量上限以防内存泄漏。
type RateLimiter struct {
	mu        sync.Mutex
	limit     int
	window    time.Duration
	keyFunc   func(*gin.Context) string
	now       func() time.Time
	maxKeys   int
	buckets   map[string][]time.Time
	lastSweep time.Time
}

// NewRateLimiter 构造一个新的内存滑动窗口限流器。
func NewRateLimiter(opts RateLimitOptions) *RateLimiter {
	nowFn := opts.Now
	if nowFn == nil {
		nowFn = time.Now
	}
	keyFn := opts.KeyFunc
	if keyFn == nil {
		keyFn = func(c *gin.Context) string {
			return c.ClientIP()
		}
	}
	maxKeys := opts.MaxKeys
	if maxKeys <= 0 {
		maxKeys = defaultMaxRateLimitKeys
	}
	return &RateLimiter{
		limit:     opts.Limit,
		window:    opts.Window,
		keyFunc:   keyFn,
		now:       nowFn,
		maxKeys:   maxKeys,
		buckets:   make(map[string][]time.Time),
		lastSweep: nowFn(),
	}
}

// NewRateLimitMiddleware 便捷构造直接可挂到 Gin 路由的限流中间件。
func NewRateLimitMiddleware(opts RateLimitOptions) gin.HandlerFunc {
	return NewRateLimiter(opts).Middleware()
}

// Allow 判断指定 key 是否允许通过；拒绝时返回建议等待的 retryAfter。
func (l *RateLimiter) Allow(key string) (bool, time.Duration) {
	if l == nil || l.limit <= 0 || l.window <= 0 {
		return true, 0
	}
	now := l.now()
	cutoff := now.Add(-l.window)

	l.mu.Lock()
	defer l.mu.Unlock()

	sweepInterval := l.window / 2
	if sweepInterval <= 0 {
		sweepInterval = l.window
	}
	if now.Sub(l.lastSweep) >= sweepInterval || len(l.buckets) >= l.maxKeys {
		l.sweepLocked(cutoff)
		l.lastSweep = now
	}

	timestamps := pruneRateLimitTimestamps(l.buckets[key], cutoff)
	if len(timestamps) >= l.limit {
		l.buckets[key] = timestamps
		retryAfter := timestamps[0].Add(l.window).Sub(now)
		if retryAfter < 0 {
			retryAfter = 0
		}
		return false, retryAfter
	}

	if _, exists := l.buckets[key]; !exists && len(l.buckets) >= l.maxKeys {
		l.evictOldestLocked()
	}

	timestamps = append(timestamps, now)
	l.buckets[key] = timestamps
	return true, 0
}

// Sweep 主动清理全部过期桶。
func (l *RateLimiter) Sweep() {
	if l == nil || l.window <= 0 {
		return
	}
	now := l.now()
	cutoff := now.Add(-l.window)

	l.mu.Lock()
	defer l.mu.Unlock()
	l.sweepLocked(cutoff)
	l.lastSweep = now
}

// StartCleanup 启动后台定期清理协程，直至 ctx 取消。
func (l *RateLimiter) StartCleanup(ctx context.Context, interval time.Duration) {
	if l == nil || ctx == nil {
		return
	}
	if interval <= 0 {
		interval = l.window
	}
	if interval <= 0 {
		return
	}
	go func() {
		ticker := time.NewTicker(interval)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				l.Sweep()
			}
		}
	}()
}

// KeyCount 返回当前仍在内存中的活跃 key 数量（用于观测与测试）。
func (l *RateLimiter) KeyCount() int {
	if l == nil {
		return 0
	}
	l.mu.Lock()
	defer l.mu.Unlock()
	return len(l.buckets)
}

// Middleware 返回 Gin 限流中间件。
// 超限时设置 Retry-After 响应头并返回 HTTP 429 与标准信封 { code: 429, message: "too many requests", data: null }。
func (l *RateLimiter) Middleware() gin.HandlerFunc {
	return func(c *gin.Context) {
		if l == nil || l.limit <= 0 || l.window <= 0 {
			c.Next()
			return
		}
		key := strings.TrimSpace(l.keyFunc(c))
		allowed, retryAfter := l.Allow(key)
		if !allowed {
			seconds := int(math.Ceil(retryAfter.Seconds()))
			if seconds < 1 {
				seconds = 1
			}
			c.Header("Retry-After", strconv.Itoa(seconds))
			c.AbortWithStatusJSON(http.StatusTooManyRequests, sharedhttp.Response[any]{
				Code:    http.StatusTooManyRequests,
				Message: rateLimitExceededMsg,
				Data:    nil,
			})
			return
		}
		c.Next()
	}
}

func (l *RateLimiter) sweepLocked(cutoff time.Time) {
	for k, ts := range l.buckets {
		kept := pruneRateLimitTimestamps(ts, cutoff)
		if len(kept) == 0 {
			delete(l.buckets, k)
		} else {
			l.buckets[k] = kept
		}
	}
}

func (l *RateLimiter) evictOldestLocked() {
	var oldestKey string
	var oldestTime time.Time
	first := true
	for k, ts := range l.buckets {
		if len(ts) == 0 {
			delete(l.buckets, k)
			return
		}
		lastSeen := ts[len(ts)-1]
		if first || lastSeen.Before(oldestTime) {
			oldestKey = k
			oldestTime = lastSeen
			first = false
		}
	}
	if !first {
		delete(l.buckets, oldestKey)
	}
}

func pruneRateLimitTimestamps(ts []time.Time, cutoff time.Time) []time.Time {
	if len(ts) == 0 {
		return nil
	}
	idx := 0
	for idx < len(ts) && !ts[idx].After(cutoff) {
		idx++
	}
	if idx == 0 {
		return ts
	}
	if idx == len(ts) {
		return nil
	}
	kept := make([]time.Time, len(ts)-idx)
	copy(kept, ts[idx:])
	return kept
}
