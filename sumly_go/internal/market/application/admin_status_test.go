package application

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"gitee.com/oryjk/sumly/sumly_go/internal/market/domain"
)

type scheduledWriteMarket struct {
	writeOnlyMarket
	acquired  bool
	tryErr    error
	finishErr error
}

func (s *scheduledWriteMarket) TryDailySync(context.Context, time.Time) (bool, error) {
	return s.acquired, s.tryErr
}

func (s *scheduledWriteMarket) FinishDailySync(context.Context, time.Time, bool) error {
	return s.finishErr
}

func TestSyncDailyRecordsCollectorHealth(t *testing.T) {
	t1 := time.Date(2026, 12, 18, 9, 0, 0, 0, time.UTC)
	bar := domain.DailyBar{
		Date:  time.Date(2026, 12, 17, 0, 0, 0, 0, time.UTC),
		Open:  750,
		High:  760,
		Low:   745,
		Close: 758,
	}

	t.Run("acquired false does not overwrite daily health", func(t *testing.T) {
		store := &scheduledWriteMarket{acquired: false}
		collector := NewNativeGoldCollector(&fakeSource{daily: []domain.DailyBar{bar}}, store)
		collector.now = func() time.Time { return t1 }

		if err := collector.SyncDaily(context.Background()); err != nil {
			t.Fatalf("unexpected error when not acquired: %v", err)
		}
		h := collector.Health()
		if h.LastDailyAt != nil || h.LastDailyErr != "" {
			t.Fatalf("expected untouched daily health when not acquired, got %+v", h)
		}
	})

	t.Run("acquired true records success then failure preserves last success time", func(t *testing.T) {
		store := &scheduledWriteMarket{acquired: true}
		src := &fakeSource{daily: []domain.DailyBar{bar}}
		collector := NewNativeGoldCollector(src, store)
		collector.now = func() time.Time { return t1 }

		if err := collector.SyncDaily(context.Background()); err != nil {
			t.Fatalf("expected first daily sync to succeed, got %v", err)
		}
		h := collector.Health()
		if h.LastDailyAt == nil || !h.LastDailyAt.Equal(t1) || h.LastDailyErr != "" {
			t.Fatalf("expected LastDailyAt=%s and empty err, got %+v", t1, h)
		}

		// 下一次拉取失败时保留 LastDailyAt，并记录 LastDailyErr
		t2 := t1.Add(time.Hour)
		collector.now = func() time.Time { return t2 }
		src.err = errors.New("upstream sge timeout")
		if err := collector.SyncDaily(context.Background()); err == nil {
			t.Fatal("expected daily sync failure")
		}
		h = collector.Health()
		if h.LastDailyAt == nil || !h.LastDailyAt.Equal(t1) {
			t.Fatalf("expected LastDailyAt to remain %s after failure, got %+v", t1, h.LastDailyAt)
		}
		if !strings.Contains(h.LastDailyErr, "upstream sge timeout") {
			t.Fatalf("expected LastDailyErr recorded, got %q", h.LastDailyErr)
		}

		// FinishDailySync 报错也会记录到 LastDailyErr
		src.err = nil
		store.finishErr = errors.New("lease commit failed")
		if err := collector.SyncDaily(context.Background()); err == nil {
			t.Fatal("expected FinishDailySync error propagated")
		}
		h = collector.Health()
		if !strings.Contains(h.LastDailyErr, "lease commit failed") {
			t.Fatalf("expected finish error recorded in LastDailyErr, got %q", h.LastDailyErr)
		}
	})
}

func TestAdminMarketStatusServiceTradingFallbackStaleAndAnomaly(t *testing.T) {
	// 北京时间周五 10:30（国内盘与国际盘均在交易中）
	nowBJ := time.Date(2026, 12, 18, 10, 30, 0, 0, shanghaiZone)
	anomalyAt := nowBJ.Add(-2 * time.Minute)
	sampleAt := nowBJ.Add(-5 * time.Second)
	intradaySyncAt := nowBJ.Add(-1 * time.Minute)
	dailySyncAt := nowBJ.Add(-30 * time.Minute)

	// 1. au9999：实时切备源降级 + 存在异常跳变记录；分时正常；日线正常
	auReader := &readOnlyMarket{
		found: true,
		quote: domain.GoldQuote{Symbol: "AU9999", Currency: "CNY", Price: 762.5, AsOf: nowBJ.Add(-10 * time.Second)},
		minutes: []domain.IntradayPoint{
			{Time: nowBJ.Add(-2 * time.Minute), Price: 761.0},
			{Time: nowBJ.Add(-1 * time.Minute), Price: 762.5},
		},
		bars: []domain.DailyBar{
			{Date: time.Date(2026, 12, 16, 0, 0, 0, 0, time.UTC), Close: 755.0},
			{Date: time.Date(2026, 12, 17, 0, 0, 0, 0, time.UTC), Close: 760.2},
		},
	}

	// 2. xauusd：实时超 60s 滞后（95s）；无分时链路；日线缺失 -> error
	xauReader := &readOnlyMarket{
		found: true,
		quote: domain.GoldQuote{Symbol: "XAUUSD", Currency: "USD", Price: 2655.4, AsOf: nowBJ.Add(-95 * time.Second)},
		bars:  nil,
	}

	svc := NewAdminMarketStatusService([]MarketInstrumentProbe{
		{
			Instrument:        domain.Instrument{ID: "au9999", Name: "国内黄金", Symbol: "AU9999", Unit: "CNY/g", QuoteSource: "sina", DailySource: "sge"},
			UsedByIOS:         true,
			HasIntraday:       true,
			PrimaryQuote:      "sina",
			SecondaryQuote:    "jijinhao",
			PrimaryIntraday:   "jijinhao",
			SecondaryIntraday: "eastmoney",
			DailySourceName:   "sge",
			Reader:            auReader,
			CollectorHealth: func() domain.CollectorHealth {
				return domain.CollectorHealth{
					LastSampleAt:      &sampleAt,
					LastAnomalyAt:     &anomalyAt,
					LastAnomalyDetail: "quote anomaly rejected for AU9999: price 850.0000 deviates 11.48% from prev 762.5000 within 5s",
					LastIntradayAt:    &intradaySyncAt,
					LastDailyAt:       &dailySyncAt,
				}
			},
			QuoteFailover: func() domain.FeedFailoverStatus {
				return domain.FeedFailoverStatus{
					PrimaryName:         "sina",
					SecondaryName:       "jijinhao",
					ActiveSource:        "jijinhao",
					InFallback:          true,
					ConsecutiveFailures: 3,
					LastSwitchReason:    "sina 502 bad gateway",
					LastError:           "sina 502 bad gateway",
				}
			},
			IntradayFailover: func() domain.FeedFailoverStatus {
				return domain.FeedFailoverStatus{
					PrimaryName:   "jijinhao",
					SecondaryName: "eastmoney",
					ActiveSource:  "jijinhao",
					InFallback:    false,
				}
			},
		},
		{
			Instrument:      domain.Instrument{ID: "xauusd", Name: "伦敦现货黄金", Symbol: "XAUUSD", Unit: "USD/troy_oz", QuoteSource: "sina", DailySource: "sina"},
			UsedByIOS:       true,
			HasIntraday:     false,
			PrimaryQuote:    "sina",
			SecondaryQuote:  "jijinhao",
			DailySourceName: "sina",
			Reader:          xauReader,
			CollectorHealth: func() domain.CollectorHealth {
				return domain.CollectorHealth{
					LastSampleErr: "sina timeout",
					LastDailyErr:  "empty daily payload",
				}
			},
		},
	})
	svc.now = func() time.Time { return nowBJ }

	got, err := svc.Status(context.Background())
	if err != nil {
		t.Fatalf("Status failed: %v", err)
	}

	// 汇总计数：au9999(degraded, ok, ok) + xauusd(stale, error) + static(static) = 6 total
	// healthy: ok(2) + static(1) = 3; degraded: 1; stale: 1; error: 1
	if got.TotalFeeds != 6 || got.HealthyCount != 3 || got.DegradedCount != 1 || got.StaleCount != 1 || got.ErrorCount != 1 {
		t.Fatalf("unexpected summary counts: total=%d healthy=%d degraded=%d stale=%d error=%d",
			got.TotalFeeds, got.HealthyCount, got.DegradedCount, got.StaleCount, got.ErrorCount)
	}
	if len(got.Instruments) != 2 {
		t.Fatalf("expected 2 instruments, got %d", len(got.Instruments))
	}

	// 检查 au9999
	au := got.Instruments[0]
	if !au.Trading || au.SessionLabel != "交易中" || len(au.Feeds) != 3 {
		t.Fatalf("unexpected au9999 header: %+v", au)
	}
	auRT := au.Feeds[0]
	if auRT.ID != "au9999:realtime" || auRT.Status != domain.FeedHealthDegraded || !auRT.InFallback || auRT.ActiveSource != "jijinhao" || auRT.ConsecutiveFailures != 3 {
		t.Fatalf("unexpected au9999 realtime feed: %+v", auRT)
	}
	if auRT.LastError != "sina 502 bad gateway" {
		t.Fatalf("expected fallback last_error preserved, got %q", auRT.LastError)
	}
	if auRT.LastAnomalyAt == nil || !auRT.LastAnomalyAt.Equal(anomalyAt.UTC()) || !strings.Contains(auRT.LastAnomalyDetail, "quote anomaly rejected") {
		t.Fatalf("expected anomaly details on realtime feed, got at=%v detail=%q", auRT.LastAnomalyAt, auRT.LastAnomalyDetail)
	}
	if auRT.LatestValue == nil || *auRT.LatestValue != 762.5 || auRT.LatestDataDate != "2026-12-18" {
		t.Fatalf("unexpected au9999 latest quote fields: val=%v date=%q", auRT.LatestValue, auRT.LatestDataDate)
	}

	auIntra := au.Feeds[1]
	if auIntra.ID != "au9999:intraday" || auIntra.Status != domain.FeedHealthOK || auIntra.RowCount != 2 || auIntra.LatestValue == nil || *auIntra.LatestValue != 762.5 {
		t.Fatalf("unexpected au9999 intraday feed: %+v", auIntra)
	}

	auDaily := au.Feeds[2]
	if auDaily.ID != "au9999:daily" || auDaily.Status != domain.FeedHealthOK || auDaily.RowCount != 2 || auDaily.LatestDataDate != "2026-12-17" || auDaily.LatestValue == nil || *auDaily.LatestValue != 760.2 {
		t.Fatalf("unexpected au9999 daily feed: %+v", auDaily)
	}

	// 检查 xauusd（无 intraday）
	xau := got.Instruments[1]
	if !xau.Trading || len(xau.Feeds) != 2 {
		t.Fatalf("unexpected xauusd header/feeds: %+v", xau)
	}
	if xau.Feeds[0].ID != "xauusd:realtime" || xau.Feeds[0].Status != domain.FeedHealthStale || xau.Feeds[0].LagSeconds == nil || *xau.Feeds[0].LagSeconds != 95 {
		t.Fatalf("expected xauusd realtime stale 95s, got %+v", xau.Feeds[0])
	}
	if xau.Feeds[1].ID != "xauusd:daily" || xau.Feeds[1].Status != domain.FeedHealthError || xau.Feeds[1].LastError != "empty daily payload" {
		t.Fatalf("expected xauusd daily error, got %+v", xau.Feeds[1])
	}

	// 检查静态基线
	if len(got.StaticFeeds) != 1 {
		t.Fatalf("expected 1 static feed, got %d", len(got.StaticFeeds))
	}
	st := got.StaticFeeds[0]
	if st.ID != "xauusd:annual" || st.InstrumentID != "xauusd" || st.InstrumentName != "百年历史年线" ||
		st.Kind != "static" || st.KindLabel != "静态基线" || !st.UsedByIOS ||
		st.PrimarySource != "usgs_csv" || st.ActiveSource != "usgs_csv" ||
		st.Status != domain.FeedHealthStatic || st.StatusLabel != "静态基线" ||
		st.StatusReason != "1900–2015 历史年均价静态基线" || st.Unit != "USD/troy_oz" ||
		st.LatestDataDate != "2015-12-31" || st.StaleThresholdLabel != "内置静态文件" || st.RowCount != 116 {
		t.Fatalf("static feed contract mismatch: %+v", st)
	}
}

func TestAdminMarketStatusServiceClosedMarketAndStoreError(t *testing.T) {
	// 北京时间周六 11:00（国内盘与国际盘均休市）
	nowBJ := time.Date(2026, 12, 19, 11, 0, 0, 0, shanghaiZone)

	closedReader := &readOnlyMarket{
		found: true,
		quote: domain.GoldQuote{Symbol: "AU9999", Currency: "CNY", Price: 760.0, AsOf: nowBJ.Add(-9 * time.Hour)},
		minutes: []domain.IntradayPoint{
			{Time: nowBJ.Add(-9 * time.Hour), Price: 760.0},
		},
		bars: []domain.DailyBar{
			{Date: time.Date(2026, 12, 18, 0, 0, 0, 0, time.UTC), Close: 760.0},
		},
	}
	brokenReader := &readOnlyMarket{err: errors.New("connection refused")}

	svc := NewAdminMarketStatusService([]MarketInstrumentProbe{
		{
			Instrument:      domain.Instrument{ID: "au9999", Name: "国内黄金", Symbol: "AU9999", Unit: "CNY/g"},
			UsedByIOS:       true,
			HasIntraday:     true,
			PrimaryQuote:    "sina",
			PrimaryIntraday: "jijinhao",
			DailySourceName: "sge",
			Reader:          closedReader,
		},
		{
			Instrument:      domain.Instrument{ID: "comex-gold", Name: "纽约黄金期货", Symbol: "GC=F", Unit: "USD/troy_oz"},
			UsedByIOS:       false,
			HasIntraday:     false,
			PrimaryQuote:    "yahoo",
			DailySourceName: "yahoo",
			Reader:          brokenReader,
		},
	})
	svc.now = func() time.Time { return nowBJ }

	got, err := svc.Status(context.Background())
	if err != nil {
		t.Fatalf("Status failed: %v", err)
	}

	au := got.Instruments[0]
	if au.Trading || au.SessionLabel != "休市中" {
		t.Fatalf("expected au9999 closed on Saturday, got trading=%v label=%q", au.Trading, au.SessionLabel)
	}
	if au.Feeds[0].Status != domain.FeedHealthClosed || au.Feeds[1].Status != domain.FeedHealthClosed || au.Feeds[2].Status != domain.FeedHealthOK {
		t.Fatalf("expected closed/closed/ok for weekend au9999, got %s/%s/%s", au.Feeds[0].Status, au.Feeds[1].Status, au.Feeds[2].Status)
	}

	comex := got.Instruments[1]
	if comex.Feeds[0].Status != domain.FeedHealthError || comex.Feeds[1].Status != domain.FeedHealthError {
		t.Fatalf("expected error feeds when reader fails, got %+v", comex.Feeds)
	}
	if !strings.Contains(comex.Feeds[0].LastError, "connection refused") {
		t.Fatalf("expected db error surfaced on feed, got %q", comex.Feeds[0].LastError)
	}

	// healthy: au(closed*2 + ok*1) + static(1) = 4; error: comex(2)
	if got.TotalFeeds != 6 || got.HealthyCount != 4 || got.ErrorCount != 2 {
		t.Fatalf("unexpected counts: total=%d healthy=%d error=%d", got.TotalFeeds, got.HealthyCount, got.ErrorCount)
	}

	// canceled context returns error immediately
	canceledCtx, cancel := context.WithCancel(context.Background())
	cancel()
	if _, err := svc.Status(canceledCtx); !errors.Is(err, context.Canceled) {
		t.Fatalf("expected context.Canceled, got %v", err)
	}
}
