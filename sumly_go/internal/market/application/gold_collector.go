package application

import (
	"context"
	"fmt"
	"log/slog"
	"math"
	"sync"
	"time"

	"gitee.com/oryjk/sumly/sumly_go/internal/market/domain"
	"gitee.com/oryjk/sumly/sumly_go/internal/market/ports"
)

const (
	DefaultAnomalyThreshold = 0.05
	DefaultAnomalyWindow    = 10 * time.Minute
)

// GoldCollector owns ingestion; it never receives a read port or query service.
type GoldCollector struct {
	source  ports.GoldSource
	store   ports.GoldWriteStore
	native  bool
	now     func() time.Time
	dailyMu sync.Mutex

	quoteMu          sync.Mutex
	hasLastQuote     bool
	lastQuote        domain.GoldQuote
	anomalyThreshold float64
	anomalyWindow    time.Duration
	onAnomaly        func(ctx context.Context, prev, curr domain.GoldQuote)

	healthMu          sync.Mutex
	lastSampleAt      *time.Time
	lastSampleErr     string
	lastAnomalyAt     *time.Time
	lastAnomalyDetail string
	lastIntradayAt    *time.Time
	lastIntradayErr   string
	lastDailyAt       *time.Time
	lastDailyErr      string
}

func NewGoldCollector(source ports.GoldSource, store ports.GoldWriteStore) *GoldCollector {
	return &GoldCollector{
		source:           source,
		store:            store,
		now:              time.Now,
		anomalyThreshold: DefaultAnomalyThreshold,
		anomalyWindow:    DefaultAnomalyWindow,
	}
}
func NewNativeGoldCollector(source ports.GoldSource, store ports.GoldWriteStore) *GoldCollector {
	c := NewGoldCollector(source, store)
	c.native = true
	return c
}

// SetAnomalyGuard 配置实时报价异常跳变护栏阈值、时间窗口及告警回调。
func (c *GoldCollector) SetAnomalyGuard(threshold float64, window time.Duration, onAnomaly func(ctx context.Context, prev, curr domain.GoldQuote)) *GoldCollector {
	if threshold <= 0 {
		threshold = DefaultAnomalyThreshold
	}
	if window <= 0 {
		window = DefaultAnomalyWindow
	}
	c.quoteMu.Lock()
	c.anomalyThreshold = threshold
	c.anomalyWindow = window
	c.onAnomaly = onAnomaly
	c.quoteMu.Unlock()
	return c
}

// SetOnAnomaly 仅配置异常跳变告警回调，保留当前阈值与时间窗口。
func (c *GoldCollector) SetOnAnomaly(fn func(ctx context.Context, prev, curr domain.GoldQuote)) *GoldCollector {
	c.quoteMu.Lock()
	c.onAnomaly = fn
	c.quoteMu.Unlock()
	return c
}

// Health 返回采集器进程内的只读运行健康状态快照。
func (c *GoldCollector) Health() domain.CollectorHealth {
	c.healthMu.Lock()
	defer c.healthMu.Unlock()
	cloneTime := func(src *time.Time) *time.Time {
		if src == nil {
			return nil
		}
		t := *src
		return &t
	}
	return domain.CollectorHealth{
		LastSampleAt:      cloneTime(c.lastSampleAt),
		LastSampleErr:     c.lastSampleErr,
		LastAnomalyAt:     cloneTime(c.lastAnomalyAt),
		LastAnomalyDetail: c.lastAnomalyDetail,
		LastIntradayAt:    cloneTime(c.lastIntradayAt),
		LastIntradayErr:   c.lastIntradayErr,
		LastDailyAt:       cloneTime(c.lastDailyAt),
		LastDailyErr:      c.lastDailyErr,
	}
}

func (c *GoldCollector) recordSampleOutcome(now time.Time, err error) {
	c.healthMu.Lock()
	defer c.healthMu.Unlock()
	if err == nil {
		t := now
		c.lastSampleAt = &t
		c.lastSampleErr = ""
		return
	}
	c.lastSampleErr = err.Error()
}

func (c *GoldCollector) recordAnomaly(now time.Time, detail string) {
	c.healthMu.Lock()
	t := now
	c.lastAnomalyAt = &t
	c.lastAnomalyDetail = detail
	c.healthMu.Unlock()
}

func (c *GoldCollector) recordIntradayOutcome(now time.Time, err error) {
	c.healthMu.Lock()
	defer c.healthMu.Unlock()
	if err == nil {
		t := now
		c.lastIntradayAt = &t
		c.lastIntradayErr = ""
		return
	}
	c.lastIntradayErr = err.Error()
}

func (c *GoldCollector) recordDailyOutcome(now time.Time, err error) {
	c.healthMu.Lock()
	defer c.healthMu.Unlock()
	if err == nil {
		t := now
		c.lastDailyAt = &t
		c.lastDailyErr = ""
		return
	}
	c.lastDailyErr = err.Error()
}

func (c *GoldCollector) checkQuoteAnomaly(ctx context.Context, curr domain.GoldQuote) error {
	c.quoteMu.Lock()
	hasPrev := c.hasLastQuote
	prev := c.lastQuote
	threshold := c.anomalyThreshold
	window := c.anomalyWindow
	onAnomaly := c.onAnomaly
	c.quoteMu.Unlock()

	if !hasPrev || prev.Price <= 0 {
		return nil
	}
	if threshold <= 0 {
		threshold = DefaultAnomalyThreshold
	}
	if window <= 0 {
		window = DefaultAnomalyWindow
	}
	delta := curr.AsOf.Sub(prev.AsOf)
	if delta < 0 {
		delta = -delta
	}
	if delta > window {
		return nil
	}
	ratio := math.Abs(curr.Price-prev.Price) / prev.Price
	if ratio <= threshold {
		return nil
	}
	if onAnomaly != nil {
		onAnomaly(ctx, prev, curr)
	}
	detail := fmt.Sprintf(
		"quote anomaly rejected for %s: price %.4f deviates %.2f%% from prev %.4f within %s",
		curr.Symbol, curr.Price, ratio*100, prev.Price, delta,
	)
	c.recordAnomaly(c.now(), detail)
	return fmt.Errorf("%s", detail)
}

func (c *GoldCollector) recordSavedQuote(quote domain.GoldQuote) {
	c.quoteMu.Lock()
	c.hasLastQuote = true
	c.lastQuote = quote
	c.quoteMu.Unlock()
}

func (c *GoldCollector) Sample(ctx context.Context) (retErr error) {
	defer func() {
		c.recordSampleOutcome(c.now(), retErr)
	}()
	quote, err := c.source.FetchGoldQuote(ctx)
	if err != nil {
		return err
	}
	now := c.now()
	if !validPrice(quote.Price) || quote.AsOf.IsZero() || quote.AsOf.After(now.Add(domain.MaxClockSkew)) {
		return fmt.Errorf("invalid source quote")
	}
	quote.AsOf = domain.ClampSourceTime(quote.AsOf, now)
	if err := c.checkQuoteAnomaly(ctx, quote); err != nil {
		return err
	}
	if err := c.store.SaveQuote(ctx, quote); err != nil {
		return err
	}
	c.recordSavedQuote(quote)
	if domain.ValidRealtime(quote, now, c.native) {
		point := domain.RealtimePoint{Time: domain.SampleTime(quote, now), SourceTime: quote.AsOf, Price: domain.RealtimePrice(quote, c.native)}
		if err := c.store.SaveRealtime(ctx, point); err != nil {
			return err
		}
	}
	return c.store.PruneRealtime(ctx)
}

const (
	intradayActiveInterval = time.Minute
	intradayIdleInterval   = 5 * time.Minute
	intradayMaxBackoff     = 5 * time.Minute
	intradayStaleThreshold = 10 * time.Minute
	intradayTimeout        = 15 * time.Second
)

func (c *GoldCollector) SyncIntraday(ctx context.Context) error {
	_, err := c.syncIntraday(ctx)
	return err
}

func (c *GoldCollector) syncIntraday(ctx context.Context) (latest time.Time, retErr error) {
	source, ok := c.source.(ports.GoldIntradaySource)
	if !ok {
		return time.Time{}, nil
	}
	defer func() {
		c.recordIntradayOutcome(c.now(), retErr)
	}()
	points, err := source.FetchGoldIntraday(ctx)
	if err != nil {
		return time.Time{}, err
	}
	now := c.now()
	valid := make([]domain.IntradayPoint, 0, len(points))
	for _, p := range points {
		if p.Time.IsZero() || p.Time.After(now.Add(domain.MaxClockSkew)) || !validPrice(p.Price) {
			continue
		}
		p.Time = domain.ClampSourceTime(p.Time, now)
		if len(valid) > 0 && valid[len(valid)-1].Time.Equal(p.Time) {
			valid[len(valid)-1] = p
			continue
		}
		valid = append(valid, p)
	}
	if len(valid) == 0 {
		return time.Time{}, fmt.Errorf("source returned no valid intraday points")
	}
	if err := c.store.SaveIntraday(ctx, valid); err != nil {
		return time.Time{}, err
	}
	return valid[len(valid)-1].Time, nil
}

func nextIntradayDelay(now, latestEvent time.Time, consecutiveErrs int) time.Duration {
	if consecutiveErrs > 0 {
		shift := consecutiveErrs - 1
		if shift > 4 {
			shift = 4
		}
		delay := intradayActiveInterval << shift
		if delay > intradayMaxBackoff {
			return intradayMaxBackoff
		}
		return delay
	}
	if !latestEvent.IsZero() && now.Sub(latestEvent) > intradayStaleThreshold {
		return intradayIdleInterval
	}
	return intradayActiveInterval
}
func collect(ctx context.Context, interval, timeout time.Duration, name string, run func(context.Context) error) {
	tick := time.NewTicker(interval)
	defer tick.Stop()
	refresh := func() {
		request, cancel := context.WithTimeout(ctx, timeout)
		defer cancel()
		if err := run(request); err != nil && ctx.Err() == nil {
			slog.Warn(name, "error", err)
		}
	}
	refresh()
	for {
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
			refresh()
		}
	}
}
func (c *GoldCollector) CollectRealtime(ctx context.Context) {
	collect(ctx, RealtimeInterval, 4*time.Second, "collect gold realtime failed", c.Sample)
}
func (c *GoldCollector) CollectDaily(ctx context.Context) {
	collect(ctx, time.Minute, 30*time.Second, "collect gold daily failed", c.SyncDaily)
}
func (c *GoldCollector) CollectIntraday(ctx context.Context) {
	if _, ok := c.source.(ports.GoldIntradaySource); !ok {
		return
	}
	consecutiveErrs := 0
	for {
		request, cancel := context.WithTimeout(ctx, intradayTimeout)
		latestEvent, err := c.syncIntraday(request)
		cancel()
		if err != nil {
			if ctx.Err() != nil {
				return
			}
			consecutiveErrs++
			slog.Warn("collect gold intraday failed", "error", err, "consecutive_errors", consecutiveErrs)
		} else {
			consecutiveErrs = 0
		}

		delay := nextIntradayDelay(c.now(), latestEvent, consecutiveErrs)
		timer := time.NewTimer(delay)
		select {
		case <-ctx.Done():
			timer.Stop()
			return
		case <-timer.C:
		}
	}
}
