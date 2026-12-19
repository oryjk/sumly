package application

import (
	"context"
	"errors"
	"strings"
	"sync"
	"testing"
	"time"

	"gitee.com/oryjk/sumly/sumly_go/internal/market/domain"
)

func TestCollectorAnomalyGuardRejectsSpikeAndTriggersCallback(t *testing.T) {
	base := time.Date(2026, 12, 19, 10, 0, 0, 0, time.UTC)
	now := base

	source := &fakeSource{
		quotes: []domain.GoldQuote{
			{Symbol: "AU9999", Currency: "CNY", Price: 760.00, AsOf: base},
			// 5s 后涨幅 5.00%（恰好等于 5%），应放行并更新基线为 798.00
			{Symbol: "AU9999", Currency: "CNY", Price: 798.00, AsOf: base.Add(5 * time.Second)},
			// 10s 后暴涨 +6.27%（848 vs 798），应拒绝
			{Symbol: "AU9999", Currency: "CNY", Price: 848.00, AsOf: base.Add(10 * time.Second)},
			// 10 分钟整暴跌 -6.02%（750 vs 798），仍在 <=10m 窗口内，应拒绝
			{Symbol: "AU9999", Currency: "CNY", Price: 750.00, AsOf: base.Add(10*time.Minute + 5*time.Second)},
			// 正常价回归（795 vs 798），由于异常未污染基线，应放行
			{Symbol: "AU9999", Currency: "CNY", Price: 795.00, AsOf: base.Add(10*time.Minute + 10*time.Second)},
		},
	}
	writer := &writeOnlyMarket{}

	type anomalyRecord struct {
		prev domain.GoldQuote
		curr domain.GoldQuote
	}
	var anomalies []anomalyRecord

	c := NewNativeGoldCollector(source, writer)
	c.now = func() time.Time { return now }
	c.SetOnAnomaly(func(_ context.Context, prev, curr domain.GoldQuote) {
		anomalies = append(anomalies, anomalyRecord{prev: prev, curr: curr})
	})

	// 1. 首条建立基线
	if err := c.Sample(context.Background()); err != nil {
		t.Fatalf("first sample failed: %v", err)
	}
	if writer.quotes != 1 || len(writer.points) != 1 {
		t.Fatalf("expected 1 saved quote and point, got quotes=%d points=%d", writer.quotes, len(writer.points))
	}

	// 2. 恰好 +5% 放行并更新基线
	now = base.Add(5 * time.Second)
	if err := c.Sample(context.Background()); err != nil {
		t.Fatalf("exact 5%% sample should pass, got: %v", err)
	}
	if writer.quotes != 2 || writer.quote.Price != 798.00 {
		t.Fatalf("expected baseline updated to 798.00, got quotes=%d price=%v", writer.quotes, writer.quote.Price)
	}

	// 3. 向上跳变 > 5% 被拒绝
	now = base.Add(10 * time.Second)
	err := c.Sample(context.Background())
	if err == nil || !strings.Contains(err.Error(), "quote anomaly") {
		t.Fatalf("expected anomaly error for upward spike, got: %v", err)
	}
	if writer.quotes != 2 || len(writer.points) != 2 {
		t.Fatalf("anomalous upward quote should not be saved: quotes=%d points=%d", writer.quotes, len(writer.points))
	}

	// 4. 窗口边界（恰好 10m）向下跳变 > 5% 被拒绝
	now = base.Add(10*time.Minute + 5*time.Second)
	err = c.Sample(context.Background())
	if err == nil || !strings.Contains(err.Error(), "quote anomaly") {
		t.Fatalf("expected anomaly error for downward spike at 10m boundary, got: %v", err)
	}
	if writer.quotes != 2 || len(writer.points) != 2 {
		t.Fatalf("anomalous downward quote should not be saved: quotes=%d points=%d", writer.quotes, len(writer.points))
	}

	// 5. 正常价恢复，基于未被污染的 798.00 基线放行
	now = base.Add(10*time.Minute + 10*time.Second)
	if err := c.Sample(context.Background()); err != nil {
		t.Fatalf("normal recovery sample failed: %v", err)
	}
	if writer.quotes != 3 || writer.quote.Price != 795.00 {
		t.Fatalf("expected normal recovery saved, got quotes=%d price=%v", writer.quotes, writer.quote.Price)
	}

	if len(anomalies) != 2 {
		t.Fatalf("expected 2 anomaly callbacks, got %d", len(anomalies))
	}
	if anomalies[0].prev.Price != 798.00 || anomalies[0].curr.Price != 848.00 {
		t.Fatalf("unexpected first anomaly callback: %+v", anomalies[0])
	}
	if anomalies[1].prev.Price != 798.00 || anomalies[1].curr.Price != 750.00 {
		t.Fatalf("unexpected second anomaly callback: %+v", anomalies[1])
	}
}

func TestCollectorAnomalyGuardAllowsGapAfterWindowAndUpdatesBaseline(t *testing.T) {
	base := time.Date(2026, 12, 19, 10, 0, 0, 0, time.UTC)
	now := base

	source := &fakeSource{
		quotes: []domain.GoldQuote{
			{Symbol: "XAUUSD", Currency: "USD", Price: 2600.0, USDCNY: 7.2, AsOf: base},
			// 10m1s 后跳空 +10%（跨休市或停服恢复），应放行并更新基线为 2860.0
			{Symbol: "XAUUSD", Currency: "USD", Price: 2860.0, USDCNY: 7.2, AsOf: base.Add(10*time.Minute + time.Second)},
			// 紧接着 5s 后跌回 2600（相对新基线 2860 偏离 -9.09%），应被拦截
			{Symbol: "XAUUSD", Currency: "USD", Price: 2600.0, USDCNY: 7.2, AsOf: base.Add(10*time.Minute + 6*time.Second)},
		},
	}
	writer := &writeOnlyMarket{}
	callbackHits := 0

	c := NewGoldCollector(source, writer)
	c.now = func() time.Time { return now }
	c.SetAnomalyGuard(0.05, 10*time.Minute, func(_ context.Context, _, _ domain.GoldQuote) {
		callbackHits++
	})

	if err := c.Sample(context.Background()); err != nil {
		t.Fatalf("initial sample failed: %v", err)
	}

	now = base.Add(10*time.Minute + time.Second)
	if err := c.Sample(context.Background()); err != nil {
		t.Fatalf("post-window gap sample should pass, got: %v", err)
	}
	if writer.quotes != 2 || writer.quote.Price != 2860.0 || callbackHits != 0 {
		t.Fatalf("expected post-window gap accepted: quotes=%d price=%v callbacks=%d", writer.quotes, writer.quote.Price, callbackHits)
	}

	now = base.Add(10*time.Minute + 6*time.Second)
	if err := c.Sample(context.Background()); err == nil {
		t.Fatal("expected spike against updated baseline to be rejected")
	}
	if writer.quotes != 2 || callbackHits != 1 {
		t.Fatalf("expected rejection with 1 callback: quotes=%d callbacks=%d", writer.quotes, callbackHits)
	}
}

func TestCollectorFailedSaveDoesNotUpdateAnomalyBaseline(t *testing.T) {
	base := time.Date(2026, 12, 19, 10, 0, 0, 0, time.UTC)
	now := base

	source := &fakeSource{
		quotes: []domain.GoldQuote{
			{Symbol: "AU9999", Currency: "CNY", Price: 760.0, AsOf: base},
			// 如果第一条保存失败未更新基线，则第二条 900.0 应视为无历史基线而放行
			{Symbol: "AU9999", Currency: "CNY", Price: 900.0, AsOf: base.Add(5 * time.Second)},
		},
	}
	writer := &writeOnlyMarket{err: errors.New("db temporarily down")}
	c := NewNativeGoldCollector(source, writer)
	c.now = func() time.Time { return now }

	if err := c.Sample(context.Background()); err == nil {
		t.Fatal("expected first save to fail")
	}

	writer.err = nil
	now = base.Add(5 * time.Second)
	if err := c.Sample(context.Background()); err != nil {
		t.Fatalf("second sample should pass since first save failed: %v", err)
	}
	if writer.quotes != 1 || writer.quote.Price != 900.0 {
		t.Fatalf("unexpected writer state: %+v", writer)
	}
}

func TestCollectorCustomAnomalyGuardAndConcurrency(t *testing.T) {
	base := time.Date(2026, 12, 19, 10, 0, 0, 0, time.UTC)
	source := &fakeSource{
		quotes: []domain.GoldQuote{
			{Symbol: "AU9999", Currency: "CNY", Price: 760.0, AsOf: base},
			// 自定义 2% 阈值，+3% 应被拦截
			{Symbol: "AU9999", Currency: "CNY", Price: 782.8, AsOf: base.Add(30 * time.Second)},
		},
	}
	writer := &writeOnlyMarket{}
	c := NewNativeGoldCollector(source, writer).SetAnomalyGuard(0.02, 2*time.Minute, nil)
	c.now = func() time.Time { return base.Add(30 * time.Second) }

	if err := c.Sample(context.Background()); err != nil {
		t.Fatalf("first sample failed: %v", err)
	}
	if err := c.Sample(context.Background()); err == nil {
		t.Fatal("expected +3% jump to violate custom 2% threshold")
	}

	// 并发安全验证
	var mu sync.Mutex
	safeWriter := &concurrentWriteOnlyMarket{mu: &mu}
	concurrentCollector := NewNativeGoldCollector(&concurrentSource{quote: domain.GoldQuote{Symbol: "AU9999", Currency: "CNY", Price: 760.0, AsOf: base}}, safeWriter)
	concurrentCollector.now = func() time.Time { return base }

	var wg sync.WaitGroup
	for range 16 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			_ = concurrentCollector.Sample(context.Background())
		}()
	}
	wg.Wait()
}

type concurrentSource struct {
	quote domain.GoldQuote
}

func (s *concurrentSource) FetchGoldQuote(context.Context) (domain.GoldQuote, error) {
	return s.quote, nil
}
func (s *concurrentSource) FetchGoldDailyKLines(context.Context) ([]domain.DailyBar, error) {
	return nil, nil
}

type concurrentWriteOnlyMarket struct {
	mu *sync.Mutex
}

func (w *concurrentWriteOnlyMarket) SaveQuote(context.Context, domain.GoldQuote) error {
	w.mu.Lock()
	defer w.mu.Unlock()
	return nil
}
func (w *concurrentWriteOnlyMarket) SaveIntraday(context.Context, []domain.IntradayPoint) error {
	return nil
}
func (w *concurrentWriteOnlyMarket) SaveRealtime(context.Context, domain.RealtimePoint) error {
	return nil
}
func (w *concurrentWriteOnlyMarket) PruneRealtime(context.Context) error                { return nil }
func (w *concurrentWriteOnlyMarket) SaveDaily(context.Context, []domain.DailyBar) error { return nil }
