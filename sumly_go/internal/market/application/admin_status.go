package application

import (
	"context"
	"strings"
	"time"

	"gitee.com/oryjk/sumly/sumly_go/internal/market/domain"
	"gitee.com/oryjk/sumly/sumly_go/internal/market/ports"
)

// MarketInstrumentProbe 描述单个行情品种在管理台状态检查所需的只读探针配置。
// 严禁直接持有采集器或数据源适配器，仅通过只读端口与只读回调函数获取快照。
type MarketInstrumentProbe struct {
	Instrument        domain.Instrument
	UsedByIOS         bool
	HasIntraday       bool
	PrimaryQuote      string
	SecondaryQuote    string
	PrimaryIntraday   string
	SecondaryIntraday string
	DailySourceName   string
	Reader            ports.GoldReadStore
	CollectorHealth   func() domain.CollectorHealth
	QuoteFailover     func() domain.FeedFailoverStatus
	IntradayFailover  func() domain.FeedFailoverStatus
}

// AdminMarketStatusService 聚合各行情品种的只读存储与进程内健康快照，供管理台「数据管理」展示。
type AdminMarketStatusService struct {
	probes []MarketInstrumentProbe
	now    func() time.Time
}

func NewAdminMarketStatusService(probes []MarketInstrumentProbe) *AdminMarketStatusService {
	copied := make([]MarketInstrumentProbe, len(probes))
	copy(copied, probes)
	return &AdminMarketStatusService{
		probes: copied,
		now:    time.Now,
	}
}

func (s *AdminMarketStatusService) Status(ctx context.Context) (domain.AdminMarketStatus, error) {
	now := s.now().UTC()
	out := domain.AdminMarketStatus{
		CheckedAt:   now,
		Instruments: make([]domain.MarketInstrumentStatus, 0, len(s.probes)),
		StaticFeeds: make([]domain.MarketFeedItem, 0, 1),
	}

	for _, probe := range s.probes {
		if err := ctx.Err(); err != nil {
			return domain.AdminMarketStatus{}, err
		}

		trading := domain.IsMarketTrading(probe.Instrument.ID, now)
		sessionLabel := "休市中"
		if trading {
			sessionLabel = "交易中"
		}

		var health domain.CollectorHealth
		if probe.CollectorHealth != nil {
			health = probe.CollectorHealth()
		}
		var quoteFailover *domain.FeedFailoverStatus
		if probe.QuoteFailover != nil {
			st := probe.QuoteFailover()
			quoteFailover = &st
		}
		var intradayFailover *domain.FeedFailoverStatus
		if probe.IntradayFailover != nil {
			st := probe.IntradayFailover()
			intradayFailover = &st
		}

		feedCap := 2
		if probe.HasIntraday {
			feedCap = 3
		}
		feeds := make([]domain.MarketFeedItem, 0, feedCap)

		realtimeFeed, err := probeRealtimeFeed(ctx, now, trading, probe, quoteFailover, health)
		if err != nil {
			return domain.AdminMarketStatus{}, err
		}
		feeds = append(feeds, realtimeFeed)
		accumulateFeedCounts(&out, realtimeFeed)

		if probe.HasIntraday {
			intradayFeed, err := probeIntradayFeed(ctx, now, trading, probe, intradayFailover, health)
			if err != nil {
				return domain.AdminMarketStatus{}, err
			}
			feeds = append(feeds, intradayFeed)
			accumulateFeedCounts(&out, intradayFeed)
		}

		dailyFeed, err := probeDailyFeed(ctx, now, trading, probe, health)
		if err != nil {
			return domain.AdminMarketStatus{}, err
		}
		feeds = append(feeds, dailyFeed)
		accumulateFeedCounts(&out, dailyFeed)

		out.Instruments = append(out.Instruments, domain.MarketInstrumentStatus{
			ID:           probe.Instrument.ID,
			Name:         probe.Instrument.Name,
			Symbol:       probe.Instrument.Symbol,
			Unit:         probe.Instrument.Unit,
			UsedByIOS:    probe.UsedByIOS,
			Trading:      trading,
			SessionLabel: sessionLabel,
			Feeds:        feeds,
		})
	}

	staticAnnual := domain.MarketFeedItem{
		ID:                  "xauusd:annual",
		InstrumentID:        "xauusd",
		InstrumentName:      "百年历史年线",
		Kind:                "static",
		KindLabel:           "静态基线",
		UsedByIOS:           true,
		PrimarySource:       "usgs_csv",
		ActiveSource:        "usgs_csv",
		Status:              domain.FeedHealthStatic,
		StatusLabel:         "静态基线",
		StatusReason:        "1900–2015 历史年均价静态基线",
		Unit:                "USD/troy_oz",
		LatestDataDate:      "2015-12-31",
		StaleThresholdLabel: "内置静态文件",
		RowCount:            116,
	}
	out.StaticFeeds = append(out.StaticFeeds, staticAnnual)
	accumulateFeedCounts(&out, staticAnnual)

	return out, nil
}

func probeRealtimeFeed(
	ctx context.Context,
	now time.Time,
	trading bool,
	probe MarketInstrumentProbe,
	failover *domain.FeedFailoverStatus,
	health domain.CollectorHealth,
) (domain.MarketFeedItem, error) {
	failoverPrimary, failoverSecondary, failoverActive, failoverErr, inFallback, consecutiveFailures := extractFailoverFields(failover)
	primary := firstNonEmpty(probe.PrimaryQuote, failoverPrimary, probe.Instrument.QuoteSource)
	secondary := firstNonEmpty(probe.SecondaryQuote, failoverSecondary)
	active := firstNonEmpty(failoverActive, primary)

	item := domain.MarketFeedItem{
		ID:                  probe.Instrument.ID + ":realtime",
		InstrumentID:        probe.Instrument.ID,
		InstrumentName:      probe.Instrument.Name,
		Kind:                "realtime",
		KindLabel:           "实时报价",
		UsedByIOS:           probe.UsedByIOS,
		PrimarySource:       primary,
		SecondarySource:     secondary,
		ActiveSource:        active,
		InFallback:          inFallback,
		Trading:             trading,
		Unit:                probe.Instrument.Unit,
		LastSyncedAt:        cloneTimePtr(health.LastSampleAt),
		StaleThresholdLabel: "交易时段 60 秒",
		ConsecutiveFailures: consecutiveFailures,
		LastError:           firstNonEmpty(health.LastSampleErr, failoverErr),
		LastAnomalyAt:       cloneTimePtr(health.LastAnomalyAt),
		LastAnomalyDetail:   health.LastAnomalyDetail,
	}

	var (
		quote    domain.GoldQuote
		hasQuote bool
	)
	if probe.Reader != nil {
		var err error
		quote, hasQuote, err = probe.Reader.LoadQuote(ctx)
		if err != nil {
			if ctx.Err() != nil {
				return domain.MarketFeedItem{}, err
			}
			item.Status = domain.FeedHealthError
			item.StatusLabel = "故障"
			item.StatusReason = "读取实时报价失败：" + err.Error()
			item.LastError = err.Error()
			return item, nil
		}
	}

	if hasQuote {
		v := quote.Price
		item.LatestValue = &v
		item.RowCount = 1
		if !quote.AsOf.IsZero() {
			t := quote.AsOf.UTC()
			item.LatestDataAt = &t
			item.LatestDataDate = quote.AsOf.In(shanghaiZone).Format("2006-01-02")
		}
	}

	item.Status, item.StatusLabel, item.StatusReason, item.LagSeconds = domain.EvaluateRealtimeHealth(
		trading, now, hasQuote, quote.AsOf, failover, health,
	)
	return item, nil
}

func probeIntradayFeed(
	ctx context.Context,
	now time.Time,
	trading bool,
	probe MarketInstrumentProbe,
	failover *domain.FeedFailoverStatus,
	health domain.CollectorHealth,
) (domain.MarketFeedItem, error) {
	failoverPrimary, failoverSecondary, failoverActive, failoverErr, inFallback, consecutiveFailures := extractFailoverFields(failover)
	primary := firstNonEmpty(probe.PrimaryIntraday, failoverPrimary)
	secondary := firstNonEmpty(probe.SecondaryIntraday, failoverSecondary)
	active := firstNonEmpty(failoverActive, primary)

	item := domain.MarketFeedItem{
		ID:                  probe.Instrument.ID + ":intraday",
		InstrumentID:        probe.Instrument.ID,
		InstrumentName:      probe.Instrument.Name,
		Kind:                "intraday",
		KindLabel:           "分时 K 线",
		UsedByIOS:           probe.UsedByIOS,
		PrimarySource:       primary,
		SecondarySource:     secondary,
		ActiveSource:        active,
		InFallback:          inFallback,
		Trading:             trading,
		Unit:                probe.Instrument.Unit,
		LastSyncedAt:        cloneTimePtr(health.LastIntradayAt),
		StaleThresholdLabel: "交易时段 10 分钟",
		ConsecutiveFailures: consecutiveFailures,
		LastError:           firstNonEmpty(health.LastIntradayErr, failoverErr),
	}

	var points []domain.IntradayPoint
	if probe.Reader != nil {
		var err error
		points, err = probe.Reader.LoadIntraday(ctx)
		if err != nil {
			if ctx.Err() != nil {
				return domain.MarketFeedItem{}, err
			}
			item.Status = domain.FeedHealthError
			item.StatusLabel = "故障"
			item.StatusReason = "读取分时数据失败：" + err.Error()
			item.LastError = err.Error()
			return item, nil
		}
	}

	var latestPoint domain.IntradayPoint
	var hasLatest bool
	for _, p := range points {
		if p.Time.IsZero() {
			continue
		}
		if !hasLatest || p.Time.After(latestPoint.Time) {
			latestPoint = p
			hasLatest = true
		}
	}
	item.RowCount = len(points)
	if hasLatest {
		v := latestPoint.Price
		item.LatestValue = &v
		t := latestPoint.Time.UTC()
		item.LatestDataAt = &t
		item.LatestDataDate = latestPoint.Time.In(shanghaiZone).Format("2006-01-02")
	}

	item.Status, item.StatusLabel, item.StatusReason, item.LagSeconds = domain.EvaluateIntradayHealth(
		trading, now, len(points), latestPoint.Time, failover, health,
	)
	return item, nil
}

func probeDailyFeed(
	ctx context.Context,
	now time.Time,
	trading bool,
	probe MarketInstrumentProbe,
	health domain.CollectorHealth,
) (domain.MarketFeedItem, error) {
	primary := firstNonEmpty(probe.DailySourceName, probe.Instrument.DailySource)

	item := domain.MarketFeedItem{
		ID:                  probe.Instrument.ID + ":daily",
		InstrumentID:        probe.Instrument.ID,
		InstrumentName:      probe.Instrument.Name,
		Kind:                "daily",
		KindLabel:           "历史日线",
		UsedByIOS:           probe.UsedByIOS,
		PrimarySource:       primary,
		ActiveSource:        primary,
		Trading:             trading,
		Unit:                probe.Instrument.Unit,
		LastSyncedAt:        cloneTimePtr(health.LastDailyAt),
		StaleThresholdLabel: "4 个自然日",
		LastError:           health.LastDailyErr,
	}

	var bars []domain.DailyBar
	if probe.Reader != nil {
		var err error
		bars, err = probe.Reader.LoadDaily(ctx)
		if err != nil {
			if ctx.Err() != nil {
				return domain.MarketFeedItem{}, err
			}
			item.Status = domain.FeedHealthError
			item.StatusLabel = "故障"
			item.StatusReason = "读取历史日线失败：" + err.Error()
			item.LastError = err.Error()
			return item, nil
		}
	}

	var latestBar domain.DailyBar
	var hasLatest bool
	for _, b := range bars {
		if b.Date.IsZero() {
			continue
		}
		if !hasLatest || b.Date.After(latestBar.Date) {
			latestBar = b
			hasLatest = true
		}
	}
	item.RowCount = len(bars)
	if hasLatest {
		v := latestBar.Close
		item.LatestValue = &v
		item.LatestDataDate = latestBar.Date.In(shanghaiZone).Format("2006-01-02")
	}

	item.Status, item.StatusLabel, item.StatusReason, item.LagSeconds = domain.EvaluateDailyHealth(
		now, len(bars), latestBar.Date, health,
	)
	return item, nil
}

func accumulateFeedCounts(summary *domain.AdminMarketStatus, item domain.MarketFeedItem) {
	summary.TotalFeeds++
	switch item.Status {
	case domain.FeedHealthOK, domain.FeedHealthClosed, domain.FeedHealthStatic:
		summary.HealthyCount++
	case domain.FeedHealthDegraded:
		summary.DegradedCount++
	case domain.FeedHealthStale:
		summary.StaleCount++
	case domain.FeedHealthError:
		summary.ErrorCount++
	}
}

func extractFailoverFields(failover *domain.FeedFailoverStatus) (primary, secondary, active, lastErr string, inFallback bool, consecutiveFailures int) {
	if failover == nil {
		return "", "", "", "", false, 0
	}
	return failover.PrimaryName, failover.SecondaryName, failover.ActiveSource, failover.LastError, failover.InFallback, failover.ConsecutiveFailures
}

func firstNonEmpty(values ...string) string {
	for _, v := range values {
		if trimmed := strings.TrimSpace(v); trimmed != "" {
			return trimmed
		}
	}
	return ""
}

func cloneTimePtr(src *time.Time) *time.Time {
	if src == nil || src.IsZero() {
		return nil
	}
	t := src.UTC()
	return &t
}
