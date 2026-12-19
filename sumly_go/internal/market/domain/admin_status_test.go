package domain

import (
	"testing"
	"time"
)

func TestIsMarketTradingSchedules(t *testing.T) {
	bj := time.FixedZone("CST", 8*3600)

	cases := []struct {
		name       string
		instrument string
		at         time.Time
		want       bool
	}{
		{"au9999 weekday morning", "au9999", time.Date(2026, 12, 18, 10, 0, 0, 0, bj), true},
		{"au9999 weekday lunch break", "au9999", time.Date(2026, 12, 18, 12, 30, 0, 0, bj), false},
		{"au9999 weekday night", "au9999", time.Date(2026, 12, 18, 21, 0, 0, 0, bj), true},
		{"au9999 saturday early morning night session", "au9999", time.Date(2026, 12, 19, 1, 30, 0, 0, bj), true},
		{"au9999 saturday closed", "au9999", time.Date(2026, 12, 19, 10, 30, 0, 0, bj), false},
		{"xauusd weekday trading", "xauusd", time.Date(2026, 12, 18, 14, 0, 0, 0, bj), true},
		{"xauusd saturday before close", "xauusd", time.Date(2026, 12, 19, 5, 30, 0, 0, bj), true},
		{"xauusd saturday closed", "xauusd", time.Date(2026, 12, 19, 10, 30, 0, 0, bj), false},
		{"xauusd sunday closed", "xauusd", time.Date(2026, 12, 20, 15, 0, 0, 0, bj), false},
		{"xauusd monday before open", "xauusd", time.Date(2026, 12, 21, 5, 30, 0, 0, bj), false},
		{"xauusd monday open", "xauusd", time.Date(2026, 12, 21, 6, 30, 0, 0, bj), true},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := IsMarketTrading(tc.instrument, tc.at); got != tc.want {
				t.Fatalf("IsMarketTrading(%q, %s) = %v, want %v", tc.instrument, tc.at, got, tc.want)
			}
		})
	}
}

func TestEvaluateRealtimeAndDailyHealth(t *testing.T) {
	bj := time.FixedZone("CST", 8*3600)
	now := time.Date(2026, 12, 19, 11, 30, 0, 0, bj) // Saturday closed

	// Closed market keeps old quote healthy
	status, _, _, _ := EvaluateRealtimeHealth(false, now, true, now.Add(-6*time.Hour), nil, CollectorHealth{})
	if status != FeedHealthClosed {
		t.Fatalf("expected closed during weekend, got %q", status)
	}

	// Trading market stale > 60s
	status, _, _, _ = EvaluateRealtimeHealth(true, now, true, now.Add(-90*time.Second), nil, CollectorHealth{})
	if status != FeedHealthStale {
		t.Fatalf("expected stale during trading when lag > 60s, got %q", status)
	}

	// Fallback active -> degraded even if fresh
	status, _, _, _ = EvaluateRealtimeHealth(true, now, true, now.Add(-5*time.Second), &FeedFailoverStatus{
		InFallback:       true,
		ActiveSource:     "jijinhao",
		LastSwitchReason: "sina timeout",
	}, CollectorHealth{})
	if status != FeedHealthDegraded {
		t.Fatalf("expected degraded when in fallback, got %q", status)
	}

	// Daily within 4 days is ok; > 4 days is stale
	status, _, _, _ = EvaluateDailyHealth(now, 100, time.Date(2026, 12, 17, 0, 0, 0, 0, bj), CollectorHealth{})
	if status != FeedHealthOK {
		t.Fatalf("expected daily ok within 2 days, got %q", status)
	}
	status, _, _, _ = EvaluateDailyHealth(now, 100, time.Date(2026, 12, 12, 0, 0, 0, 0, bj), CollectorHealth{})
	if status != FeedHealthStale {
		t.Fatalf("expected daily stale at 7 days lag, got %q", status)
	}
}
