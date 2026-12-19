package markethttp

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"gitee.com/oryjk/sumly/sumly_go/internal/market/application"
	"gitee.com/oryjk/sumly/sumly_go/internal/market/domain"
	"github.com/gin-gonic/gin"
)

type stubAdminStatusReader struct {
	quote    domain.GoldQuote
	hasQuote bool
	intraday []domain.IntradayPoint
	daily    []domain.DailyBar
}

func (r *stubAdminStatusReader) LoadQuote(context.Context) (domain.GoldQuote, bool, error) {
	return r.quote, r.hasQuote, nil
}
func (r *stubAdminStatusReader) LoadIntraday(context.Context) ([]domain.IntradayPoint, error) {
	return r.intraday, nil
}
func (r *stubAdminStatusReader) LoadRealtime(context.Context) ([]domain.RealtimePoint, error) {
	return nil, nil
}
func (r *stubAdminStatusReader) LoadDaily(context.Context) ([]domain.DailyBar, error) {
	return r.daily, nil
}

type stubAdminStatusUseCase struct {
	status domain.AdminMarketStatus
	err    error
}

func (s *stubAdminStatusUseCase) Status(context.Context) (domain.AdminMarketStatus, error) {
	return s.status, s.err
}

func TestAdminMarketStatusHTTPHandler(t *testing.T) {
	gin.SetMode(gin.TestMode)

	t.Run("fail closed 503 when AuthMiddleware is nil", func(t *testing.T) {
		h := NewAdminStatusHandler(&stubAdminStatusUseCase{})
		r := gin.New()
		h.RegisterAdminRoutes(r.Group("/api/v1/admin"), AdminStatusRouteConfig{})

		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/v1/admin/data/market-status", nil))
		if rec.Code != http.StatusServiceUnavailable {
			t.Fatalf("expected 503 when AuthMiddleware missing, got %d body=%s", rec.Code, rec.Body.String())
		}
		if rec.Header().Get("Cache-Control") != "no-store" {
			t.Fatalf("expected Cache-Control: no-store on 503, got %q", rec.Header().Get("Cache-Control"))
		}
		var env struct {
			Code    int    `json:"code"`
			Message string `json:"message"`
			Data    any    `json:"data"`
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &env); err != nil || env.Code != http.StatusServiceUnavailable || env.Data != nil {
			t.Fatalf("unexpected 503 envelope: err=%v env=%+v", err, env)
		}
	})

	t.Run("unauthorized middleware abort keeps Cache-Control no-store", func(t *testing.T) {
		h := NewAdminStatusHandler(&stubAdminStatusUseCase{})
		r := gin.New()
		h.RegisterAdminRoutes(r.Group("/api/v1/admin"), AdminStatusRouteConfig{
			AuthMiddleware: func(c *gin.Context) {
				c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{"code": 401, "message": "unauthorized", "data": nil})
			},
		})

		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/v1/admin/data/market-status", nil))
		if rec.Code != http.StatusUnauthorized || rec.Header().Get("Cache-Control") != "no-store" {
			t.Fatalf("expected 401 with no-store, got %d header=%q", rec.Code, rec.Header().Get("Cache-Control"))
		}
	})

	t.Run("full JSON contract with trading, fallback, stale, anomaly, and closed states", func(t *testing.T) {
		checkedAt := time.Date(2026, 12, 18, 2, 30, 0, 0, time.UTC) // 北京时间周五 10:30
		latestAt := checkedAt.Add(-5 * time.Second)
		staleAt := checkedAt.Add(-90 * time.Second)
		syncedAt := checkedAt.Add(-4 * time.Second)
		anomalyAt := checkedAt.Add(-3 * time.Minute)
		valAU := 762.5
		valXAU := 2650.2
		valClosed := 2660.0
		lagFresh := int64(4)
		lagStale := int64(90)
		lagClosed := int64(3600)

		status := domain.AdminMarketStatus{
			CheckedAt:     checkedAt,
			TotalFeeds:    4,
			HealthyCount:  2,
			DegradedCount: 1,
			StaleCount:    1,
			ErrorCount:    0,
			Instruments: []domain.MarketInstrumentStatus{
				{
					ID:           "au9999",
					Name:         "国内黄金",
					Symbol:       "AU9999",
					Unit:         "CNY/g",
					UsedByIOS:    true,
					Trading:      true,
					SessionLabel: "交易中",
					Feeds: []domain.MarketFeedItem{
						{
							ID:                  "au9999:realtime",
							InstrumentID:        "au9999",
							InstrumentName:      "国内黄金",
							Kind:                "realtime",
							KindLabel:           "实时报价",
							UsedByIOS:           true,
							PrimarySource:       "sina",
							SecondarySource:     "jijinhao",
							ActiveSource:        "jijinhao",
							InFallback:          true,
							Status:              domain.FeedHealthDegraded,
							StatusLabel:         "降级（备源）",
							StatusReason:        "已切换至备源 jijinhao：sina timeout",
							Trading:             true,
							LatestValue:         &valAU,
							Unit:                "CNY/g",
							LatestDataAt:        &latestAt,
							LatestDataDate:      "2026-12-18",
							LastSyncedAt:        &syncedAt,
							LagSeconds:          &lagFresh,
							StaleThresholdLabel: "交易时段 60 秒",
							RowCount:            1,
							ConsecutiveFailures: 3,
							LastError:           "sina timeout",
							LastAnomalyAt:       &anomalyAt,
							LastAnomalyDetail:   "quote anomaly rejected for AU9999: price 850.0000 deviates 11.48%",
						},
					},
				},
				{
					ID:           "xauusd",
					Name:         "伦敦现货黄金",
					Symbol:       "XAUUSD",
					Unit:         "USD/troy_oz",
					UsedByIOS:    true,
					Trading:      true,
					SessionLabel: "交易中",
					Feeds: []domain.MarketFeedItem{
						{
							ID:                  "xauusd:realtime",
							InstrumentID:        "xauusd",
							InstrumentName:      "伦敦现货黄金",
							Kind:                "realtime",
							KindLabel:           "实时报价",
							UsedByIOS:           true,
							PrimarySource:       "sina",
							SecondarySource:     "jijinhao",
							ActiveSource:        "sina",
							InFallback:          false,
							Status:              domain.FeedHealthStale,
							StatusLabel:         "滞后",
							StatusReason:        "交易时段超过 60 秒未更新（滞后 90 秒）",
							Trading:             true,
							LatestValue:         &valXAU,
							Unit:                "USD/troy_oz",
							LatestDataAt:        &staleAt,
							LatestDataDate:      "2026-12-18",
							LagSeconds:          &lagStale,
							StaleThresholdLabel: "交易时段 60 秒",
							RowCount:            1,
						},
					},
				},
				{
					ID:           "comex-gold",
					Name:         "纽约黄金期货",
					Symbol:       "GC=F",
					Unit:         "USD/troy_oz",
					UsedByIOS:    false,
					Trading:      false,
					SessionLabel: "休市中",
					Feeds: []domain.MarketFeedItem{
						{
							ID:                  "comex-gold:realtime",
							InstrumentID:        "comex-gold",
							InstrumentName:      "纽约黄金期货",
							Kind:                "realtime",
							KindLabel:           "实时报价",
							UsedByIOS:           false,
							PrimarySource:       "yahoo",
							ActiveSource:        "yahoo",
							Status:              domain.FeedHealthClosed,
							StatusLabel:         "正常（休市）",
							StatusReason:        "当前为休市时段，保留最近收盘报价",
							Trading:             false,
							LatestValue:         &valClosed,
							Unit:                "USD/troy_oz",
							LatestDataDate:      "2026-12-18",
							LagSeconds:          &lagClosed,
							StaleThresholdLabel: "交易时段 60 秒",
							RowCount:            1,
						},
					},
				},
			},
			StaticFeeds: []domain.MarketFeedItem{
				{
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
				},
			},
		}

		h := NewAdminStatusHandler(&stubAdminStatusUseCase{status: status})
		r := gin.New()
		h.RegisterAdminRoutes(r.Group("/api/v1/admin"), AdminStatusRouteConfig{
			AuthMiddleware: func(c *gin.Context) { c.Next() },
		})

		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/v1/admin/data/market-status", nil))
		if rec.Code != http.StatusOK || rec.Header().Get("Cache-Control") != "no-store" {
			t.Fatalf("GET market-status failed: code=%d cache=%q body=%s", rec.Code, rec.Header().Get("Cache-Control"), rec.Body.String())
		}

		// 校验强类型反序列化
		var env struct {
			Code    int                       `json:"code"`
			Message string                    `json:"message"`
			Data    AdminMarketStatusResponse `json:"data"`
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &env); err != nil {
			t.Fatalf("unmarshal response failed: %v", err)
		}
		if env.Code != 0 || env.Data.CheckedAt != "2026-12-18T02:30:00Z" || env.Data.TotalFeeds != 4 || env.Data.HealthyCount != 2 || env.Data.DegradedCount != 1 || env.Data.StaleCount != 1 {
			t.Fatalf("unexpected top-level response: %+v", env)
		}
		if len(env.Data.Instruments) != 3 || len(env.Data.StaticFeeds) != 1 {
			t.Fatalf("unexpected lengths: instruments=%d static=%d", len(env.Data.Instruments), len(env.Data.StaticFeeds))
		}
		auFeed := env.Data.Instruments[0].Feeds[0]
		if !auFeed.InFallback || auFeed.ActiveSource != "jijinhao" || auFeed.LastAnomalyAt == nil || *auFeed.LastAnomalyAt != "2026-12-18T02:27:00Z" || !strings.Contains(auFeed.LastAnomalyDetail, "quote anomaly") {
			t.Fatalf("unexpected au9999 feed: %+v", auFeed)
		}
		if env.Data.Instruments[2].SessionLabel != "休市中" || env.Data.Instruments[2].Trading {
			t.Fatalf("unexpected closed instrument: %+v", env.Data.Instruments[2])
		}

		// 校验原始 JSON 键名完全符合锁定 snake_case 契约
		var raw struct {
			Data map[string]any `json:"data"`
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &raw); err != nil {
			t.Fatalf("unmarshal raw map failed: %v", err)
		}
		requiredTopKeys := []string{
			"checked_at", "total_feeds", "healthy_count", "degraded_count", "stale_count", "error_count", "instruments", "static_feeds",
		}
		for _, k := range requiredTopKeys {
			if _, ok := raw.Data[k]; !ok {
				t.Errorf("missing top-level JSON key %q", k)
			}
		}

		instruments := raw.Data["instruments"].([]any)
		inst0 := instruments[0].(map[string]any)
		requiredInstKeys := []string{"id", "name", "symbol", "unit", "used_by_ios", "trading", "session_label", "feeds"}
		for _, k := range requiredInstKeys {
			if _, ok := inst0[k]; !ok {
				t.Errorf("missing instrument JSON key %q", k)
			}
		}

		feed0 := inst0["feeds"].([]any)[0].(map[string]any)
		requiredFeedKeys := []string{
			"id", "instrument_id", "instrument_name", "kind", "kind_label", "used_by_ios",
			"primary_source", "secondary_source", "active_source", "in_fallback",
			"status", "status_label", "status_reason", "trading",
			"latest_value", "unit", "latest_data_at", "latest_data_date", "last_synced_at",
			"lag_seconds", "stale_threshold_label", "row_count", "consecutive_failures",
			"last_error", "last_anomaly_at", "last_anomaly_detail",
		}
		for _, k := range requiredFeedKeys {
			if _, ok := feed0[k]; !ok {
				t.Errorf("missing feed JSON key %q", k)
			}
		}
	})

	t.Run("end-to-end wiring with AdminMarketStatusService", func(t *testing.T) {
		now := time.Now().UTC()
		svc := application.NewAdminMarketStatusService([]application.MarketInstrumentProbe{
			{
				Instrument:      domain.Instrument{ID: "au9999", Name: "国内黄金", Symbol: "AU9999", Unit: "CNY/g"},
				UsedByIOS:       true,
				HasIntraday:     true,
				PrimaryQuote:    "sina",
				SecondaryQuote:  "jijinhao",
				PrimaryIntraday: "jijinhao",
				DailySourceName: "sge",
				Reader: &stubAdminStatusReader{
					hasQuote: true,
					quote:    domain.GoldQuote{Symbol: "AU9999", Price: 765.0, AsOf: now.Add(-10 * time.Second)},
					intraday: []domain.IntradayPoint{{Time: now.Add(-1 * time.Minute), Price: 765.0}},
					daily:    []domain.DailyBar{{Date: now.AddDate(0, 0, -1), Close: 760.0}},
				},
			},
		})
		h := NewAdminStatusHandler(svc)
		r := gin.New()
		h.RegisterAdminRoutes(r.Group("/api/v1/admin"), AdminStatusRouteConfig{
			AuthMiddleware: func(c *gin.Context) { c.Next() },
		})

		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/v1/admin/data/market-status", nil))
		if rec.Code != http.StatusOK {
			t.Fatalf("expected 200, got %d body=%s", rec.Code, rec.Body.String())
		}
		var env struct {
			Code int                       `json:"code"`
			Data AdminMarketStatusResponse `json:"data"`
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &env); err != nil {
			t.Fatalf("unmarshal failed: %v", err)
		}
		if env.Code != 0 || env.Data.TotalFeeds != 4 || env.Data.HealthyCount != 4 || len(env.Data.StaticFeeds) != 1 {
			t.Fatalf("unexpected e2e response: %+v", env)
		}
		if _, err := time.Parse(time.RFC3339, env.Data.CheckedAt); err != nil || !strings.HasSuffix(env.Data.CheckedAt, "Z") {
			t.Fatalf("expected checked_at in RFC3339 UTC, got %q", env.Data.CheckedAt)
		}
	})
}
