package markethttp

import (
	"encoding/json"
	"net/http/httptest"
	"testing"
	"time"

	"gitee.com/oryjk/sumly/sumly_go/internal/market/application"
	"gitee.com/oryjk/sumly/sumly_go/internal/market/domain"
	"github.com/gin-gonic/gin"
)

func TestTechnicalsRegimeUsesFullHistoryBeforeLimit(t *testing.T) {
	fixture := closedMarketFixture{}
	for i := range 60 {
		c := float64(100 + i)
		fixture.bars = append(fixture.bars, domain.DailyBar{Date: time.Date(2024, 1, i+1, 0, 0, 0, 0, time.UTC), Open: c, High: c + 0.5, Low: c - 0.5, Close: c})
	}
	router := gin.New()
	NewInstrumentsHandler(application.NewInstruments([]application.InstrumentMarket{{Instrument: domain.Instrument{ID: "au9999", Unit: "CNY/g"}, Service: application.NewNativeGoldQuery(fixture)}})).RegisterPublicRoutes(router.Group("/api"))
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, httptest.NewRequest("GET", "/api/market/gold/instruments/au9999/technicals?limit=1", nil))
	if rec.Code != 200 {
		t.Fatal(rec.Body.String())
	}
	var raw struct {
		Data map[string]json.RawMessage `json:"data"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &raw); err != nil {
		t.Fatal(err)
	}
	var points []technicalPoint
	if err := json.Unmarshal(raw.Data["points"], &points); err != nil || len(points) != 1 || points[0].Date != "2024-02-29" {
		t.Fatal(rec.Body.String())
	}
	if string(raw.Data["instrument"]) != `"au9999"` || string(raw.Data["unit"]) != `"CNY/g"` {
		t.Fatal(rec.Body.String())
	}
	var regime map[string]any
	if err := json.Unmarshal(raw.Data["regime"], &regime); err != nil {
		t.Fatal(rec.Body.String())
	}
	// 即使 limit=1，箱体仍覆盖完整历史末尾 20 个交易日，ADX 也基于全部 60 根完成预热。
	want := map[string]any{
		"state": "trending_up", "window_days": 20.0, "as_of_date": "2024-02-29",
		"adx14": 100.0, "plus_di14": 66.67, "minus_di14": 0.0, "efficiency_ratio": 1.0,
		"box_start_date": "2024-02-10", "box_end_date": "2024-02-29", "box_low": 139.5, "box_high": 159.5,
		"box_width_pct": 14.34, "breakout_direction": "up", "oscillator_suitability": "low",
	}
	if len(regime) != len(want) {
		t.Fatalf("regime fields: %v", regime)
	}
	for k, v := range want {
		if regime[k] != v {
			t.Fatalf("%s=%v want %v body=%s", k, regime[k], v, rec.Body.String())
		}
	}
}
