package feed

import (
	"context"
	"errors"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"gitee.com/oryjk/sumly/sumly_go/internal/market/domain"
)

type stubQuoteSource struct {
	mu    sync.Mutex
	calls int
	quote domain.GoldQuote
	err   error
	fn    func(ctx context.Context) (domain.GoldQuote, error)
}

func (s *stubQuoteSource) FetchGoldQuote(ctx context.Context) (domain.GoldQuote, error) {
	s.mu.Lock()
	s.calls++
	fn := s.fn
	q := s.quote
	err := s.err
	s.mu.Unlock()
	if fn != nil {
		return fn(ctx)
	}
	return q, err
}

func (s *stubQuoteSource) callCount() int {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.calls
}

func (s *stubQuoteSource) setResult(q domain.GoldQuote, err error) {
	s.mu.Lock()
	s.quote = q
	s.err = err
	s.mu.Unlock()
}

type stubIntradaySource struct {
	mu     sync.Mutex
	calls  int
	points []domain.IntradayPoint
	err    error
}

func (s *stubIntradaySource) FetchGoldIntraday(ctx context.Context) ([]domain.IntradayPoint, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.calls++
	return s.points, s.err
}

func TestFallbackQuoteSourceNormalPrimaryAndFailureReset(t *testing.T) {
	primaryErr := errors.New("sina timeout")
	primary := &stubQuoteSource{quote: domain.GoldQuote{Symbol: "AU9999", Price: 760.1}}
	secondary := &stubQuoteSource{quote: domain.GoldQuote{Symbol: "AU9999", Price: 760.2}}

	var events []SwitchEvent
	src := &FallbackQuoteSource{
		Name:          "au9999-quote",
		Primary:       primary,
		Secondary:     secondary,
		PrimaryName:   "sina",
		SecondaryName: "eastmoney",
		OnSwitch: func(_ context.Context, event SwitchEvent) {
			events = append(events, event)
		},
	}

	// 正常主源
	got, err := src.FetchGoldQuote(context.Background())
	if err != nil || got.Price != 760.1 {
		t.Fatalf("unexpected primary quote: got=%+v err=%v", got, err)
	}
	if secondary.callCount() != 0 || len(events) != 0 {
		t.Fatalf("secondary should not be called on healthy primary")
	}

	// 连续失败 2 次不切换
	primary.setResult(domain.GoldQuote{}, primaryErr)
	for i := 1; i <= 2; i++ {
		if _, err := src.FetchGoldQuote(context.Background()); !errors.Is(err, primaryErr) {
			t.Fatalf("failure %d: expected primaryErr, got %v", i, err)
		}
	}
	if secondary.callCount() != 0 || len(events) != 0 {
		t.Fatalf("should not switch before threshold=3: secCalls=%d events=%d", secondary.callCount(), len(events))
	}

	// 主源恢复一次应重置失败计数
	primary.setResult(domain.GoldQuote{Symbol: "AU9999", Price: 761.0}, nil)
	if got, err := src.FetchGoldQuote(context.Background()); err != nil || got.Price != 761.0 {
		t.Fatalf("expected recovered primary, got=%+v err=%v", got, err)
	}

	// 再失败 2 次仍不切换
	primary.setResult(domain.GoldQuote{}, primaryErr)
	for i := 1; i <= 2; i++ {
		if _, err := src.FetchGoldQuote(context.Background()); !errors.Is(err, primaryErr) {
			t.Fatalf("post-reset failure %d: expected primaryErr, got %v", i, err)
		}
	}
	if secondary.callCount() != 0 || len(events) != 0 {
		t.Fatalf("failure count was not reset after primary success")
	}
}

func TestFallbackQuoteSourceSwitchesOnThirdFailureCoolsDownAndRecovers(t *testing.T) {
	now := time.Date(2026, 12, 19, 10, 0, 0, 0, time.UTC)
	primaryErr := errors.New("sina 503")
	primary := &stubQuoteSource{err: primaryErr}
	secondary := &stubQuoteSource{quote: domain.GoldQuote{Symbol: "AU9999", Price: 760.5}}

	var events []SwitchEvent
	src := &FallbackQuoteSource{
		Name:          "au9999-quote",
		Primary:       primary,
		Secondary:     secondary,
		PrimaryName:   "sina",
		SecondaryName: "eastmoney",
		FailThreshold: 3,
		Cooldown:      60 * time.Second,
		Now:           func() time.Time { return now },
		OnSwitch: func(_ context.Context, event SwitchEvent) {
			events = append(events, event)
		},
	}

	// 第 1、2 次失败仍走主源不切
	for range 2 {
		if _, err := src.FetchGoldQuote(context.Background()); !errors.Is(err, primaryErr) {
			t.Fatalf("expected primary error, got %v", err)
		}
	}
	if primary.callCount() != 2 || secondary.callCount() != 0 {
		t.Fatalf("unexpected calls before switch: primary=%d secondary=%d", primary.callCount(), secondary.callCount())
	}

	// 第 3 次失败触发切换并立即走备源返回成功
	got, err := src.FetchGoldQuote(context.Background())
	if err != nil || got.Price != 760.5 {
		t.Fatalf("3rd failure should fallback to secondary: got=%+v err=%v", got, err)
	}
	if primary.callCount() != 3 || secondary.callCount() != 1 {
		t.Fatalf("unexpected calls on switch: primary=%d secondary=%d", primary.callCount(), secondary.callCount())
	}
	if len(events) != 1 || events[0].From != "sina" || events[0].To != "eastmoney" || events[0].ConsecutiveFailures != 3 || events[0].Name != "au9999-quote" {
		t.Fatalf("unexpected switch event: %+v", events)
	}

	// 冷却期内（30s、59s）直连备源，不探测主源
	now = now.Add(30 * time.Second)
	if got, err := src.FetchGoldQuote(context.Background()); err != nil || got.Price != 760.5 {
		t.Fatalf("cooldown call failed: got=%+v err=%v", got, err)
	}
	now = now.Add(29 * time.Second)
	if got, err := src.FetchGoldQuote(context.Background()); err != nil || got.Price != 760.5 {
		t.Fatalf("cooldown call failed: got=%+v err=%v", got, err)
	}
	if primary.callCount() != 3 || secondary.callCount() != 3 {
		t.Fatalf("cooldown should bypass primary: primary=%d secondary=%d", primary.callCount(), secondary.callCount())
	}

	// 冷却到期（60s）探测主源，若仍失败则延长冷却并走备源，不重复触发 switch 事件
	now = now.Add(1 * time.Second)
	if got, err := src.FetchGoldQuote(context.Background()); err != nil || got.Price != 760.5 {
		t.Fatalf("failed probe should still fallback to secondary: got=%+v err=%v", got, err)
	}
	if primary.callCount() != 4 || secondary.callCount() != 4 || len(events) != 1 {
		t.Fatalf("failed probe state mismatch: primary=%d secondary=%d events=%d", primary.callCount(), secondary.callCount(), len(events))
	}

	// 新冷却期内（再过 30s）仍直连备源
	now = now.Add(30 * time.Second)
	if _, err := src.FetchGoldQuote(context.Background()); err != nil {
		t.Fatalf("extended cooldown call failed: %v", err)
	}
	if primary.callCount() != 4 || secondary.callCount() != 5 {
		t.Fatalf("extended cooldown should bypass primary: primary=%d secondary=%d", primary.callCount(), secondary.callCount())
	}

	// 再次冷却到期后主源恢复，探测成功切回主源并触发恢复回调
	now = now.Add(30 * time.Second)
	primary.setResult(domain.GoldQuote{Symbol: "AU9999", Price: 762.0}, nil)
	got, err = src.FetchGoldQuote(context.Background())
	if err != nil || got.Price != 762.0 {
		t.Fatalf("expected primary recovery: got=%+v err=%v", got, err)
	}
	if primary.callCount() != 5 || secondary.callCount() != 5 {
		t.Fatalf("recovery call counts mismatch: primary=%d secondary=%d", primary.callCount(), secondary.callCount())
	}
	if len(events) != 2 || events[1].From != "eastmoney" || events[1].To != "sina" || events[1].ConsecutiveFailures != 0 {
		t.Fatalf("unexpected recovery event: %+v", events)
	}

	// 切回主源后再次请求直接走主源
	if got, err := src.FetchGoldQuote(context.Background()); err != nil || got.Price != 762.0 {
		t.Fatalf("post-recovery primary call failed: got=%+v err=%v", got, err)
	}
	if primary.callCount() != 6 || secondary.callCount() != 5 {
		t.Fatalf("post-recovery should stay on primary: primary=%d secondary=%d", primary.callCount(), secondary.callCount())
	}
}

func TestFallbackQuoteSourceBothSourcesFailReturnsCombinedError(t *testing.T) {
	primaryErr := errors.New("sina offline")
	secondaryErr := errors.New("eastmoney offline")
	src := &FallbackQuoteSource{
		Name:          "xauusd-quote",
		Primary:       &stubQuoteSource{err: primaryErr},
		Secondary:     &stubQuoteSource{err: secondaryErr},
		PrimaryName:   "sina",
		SecondaryName: "eastmoney",
		FailThreshold: 1,
	}

	_, err := src.FetchGoldQuote(context.Background())
	if err == nil {
		t.Fatal("expected combined error when both sources fail")
	}
	if !errors.Is(err, primaryErr) || !errors.Is(err, secondaryErr) {
		t.Fatalf("expected error to wrap both primary and secondary errors, got: %v", err)
	}
}

func TestFallbackIntradaySourceLifecycle(t *testing.T) {
	now := time.Date(2026, 12, 19, 10, 0, 0, 0, time.UTC)
	pErr := errors.New("jijinhao down")
	primary := &stubIntradaySource{err: pErr}
	secondaryPts := []domain.IntradayPoint{{Time: now, Price: 760.1}}
	primaryPts := []domain.IntradayPoint{{Time: now, Price: 760.8}}
	secondary := &stubIntradaySource{points: secondaryPts}

	var events []SwitchEvent
	src := &FallbackIntradaySource{
		Name:          "au9999-intraday",
		Primary:       primary,
		Secondary:     secondary,
		PrimaryName:   "jijinhao",
		SecondaryName: "eastmoney",
		FailThreshold: 3,
		Cooldown:      60 * time.Second,
		Now:           func() time.Time { return now },
		OnSwitch: func(_ context.Context, event SwitchEvent) {
			events = append(events, event)
		},
	}

	// 前 2 次失败不切
	for range 2 {
		if _, err := src.FetchGoldIntraday(context.Background()); !errors.Is(err, pErr) {
			t.Fatalf("expected primary error, got %v", err)
		}
	}
	// 第 3 次切换并回退备源
	got, err := src.FetchGoldIntraday(context.Background())
	if err != nil || len(got) != 1 || got[0].Price != 760.1 {
		t.Fatalf("expected secondary intraday points: got=%+v err=%v", got, err)
	}
	if len(events) != 1 || events[0].To != "eastmoney" {
		t.Fatalf("unexpected events: %+v", events)
	}

	// 冷却后探测主源恢复
	now = now.Add(60 * time.Second)
	primary.mu.Lock()
	primary.err = nil
	primary.points = primaryPts
	primary.mu.Unlock()

	got, err = src.FetchGoldIntraday(context.Background())
	if err != nil || len(got) != 1 || got[0].Price != 760.8 {
		t.Fatalf("expected recovered primary intraday points: got=%+v err=%v", got, err)
	}
	if len(events) != 2 || events[1].To != "jijinhao" {
		t.Fatalf("unexpected recovery events: %+v", events)
	}
}

func TestFallbackQuoteSourceConcurrentSafety(t *testing.T) {
	var primaryCalls atomic.Int32
	primary := &stubQuoteSource{
		fn: func(ctx context.Context) (domain.GoldQuote, error) {
			if primaryCalls.Add(1) <= 5 {
				return domain.GoldQuote{}, errors.New("primary unstable")
			}
			return domain.GoldQuote{Symbol: "AU9999", Price: 760}, nil
		},
	}
	secondary := &stubQuoteSource{quote: domain.GoldQuote{Symbol: "AU9999", Price: 761}}

	var mu sync.Mutex
	now := time.Date(2026, 12, 19, 10, 0, 0, 0, time.UTC)
	src := &FallbackQuoteSource{
		Name:      "concurrent-test",
		Primary:   primary,
		Secondary: secondary,
		Cooldown:  10 * time.Second,
		Now: func() time.Time {
			mu.Lock()
			defer mu.Unlock()
			return now
		},
	}

	var wg sync.WaitGroup
	for i := range 32 {
		wg.Add(1)
		go func(idx int) {
			defer wg.Done()
			if idx%8 == 0 {
				mu.Lock()
				now = now.Add(15 * time.Second)
				mu.Unlock()
			}
			_, _ = src.FetchGoldQuote(context.Background())
		}(i)
	}
	wg.Wait()
}
