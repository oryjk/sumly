package markethttp

import (
	"gitee.com/oryjk/sumly/sumly_go/internal/market/domain"
	shared "gitee.com/oryjk/sumly/sumly_go/internal/shared/adapters/httpapi"
	sharederror "gitee.com/oryjk/sumly/sumly_go/internal/shared/domain"
	"github.com/gin-gonic/gin"
	"strconv"
)

type technicalPoint struct {
	Date string      `json:"date"`
	MA5  *float64    `json:"ma5"`
	MA10 *float64    `json:"ma10"`
	MA20 *float64    `json:"ma20"`
	Boll *[3]float64 `json:"boll"`
	MACD *[3]float64 `json:"macd"`
	KDJ  *[3]float64 `json:"kdj"`
	RSI  *float64    `json:"rsi"`
}

// technicalRegime 是近 20 日走势形态与箱体的协议 DTO；样本不足时整体省略。
type technicalRegime struct {
	State                 string  `json:"state"`
	WindowDays            int     `json:"window_days"`
	AsOfDate              string  `json:"as_of_date"`
	ADX14                 float64 `json:"adx14"`
	PlusDI14              float64 `json:"plus_di14"`
	MinusDI14             float64 `json:"minus_di14"`
	EfficiencyRatio       float64 `json:"efficiency_ratio"`
	BoxStartDate          string  `json:"box_start_date"`
	BoxEndDate            string  `json:"box_end_date"`
	BoxLow                float64 `json:"box_low"`
	BoxHigh               float64 `json:"box_high"`
	BoxWidthPct           float64 `json:"box_width_pct"`
	BreakoutDirection     string  `json:"breakout_direction"`
	OscillatorSuitability string  `json:"oscillator_suitability"`
}

type technicalsResponse struct {
	Instrument string           `json:"instrument"`
	Unit       string           `json:"unit"`
	Points     []technicalPoint `json:"points"`
	Regime     *technicalRegime `json:"regime,omitempty"`
}

func newTechnicalRegime(r *domain.MarketRegime) *technicalRegime {
	if r == nil {
		return nil
	}
	const day = "2006-01-02"
	return &technicalRegime{
		State:                 string(r.State),
		WindowDays:            r.WindowDays,
		AsOfDate:              r.AsOfDate.Format(day),
		ADX14:                 r.ADX14,
		PlusDI14:              r.PlusDI14,
		MinusDI14:             r.MinusDI14,
		EfficiencyRatio:       r.EfficiencyRatio,
		BoxStartDate:          r.BoxStartDate.Format(day),
		BoxEndDate:            r.BoxEndDate.Format(day),
		BoxLow:                r.BoxLow,
		BoxHigh:               r.BoxHigh,
		BoxWidthPct:           r.BoxWidthPct,
		BreakoutDirection:     string(r.BreakoutDirection),
		OscillatorSuitability: string(r.OscillatorSuitability),
	}
}

func (h *InstrumentsHandler) Technicals(c *gin.Context) {
	limit, err := strconv.Atoi(c.DefaultQuery("limit", "365"))
	if err != nil || limit < 1 || limit > 10000 {
		shared.WriteError(c, sharederror.New(sharederror.KindValidation, "limit must be 1..10000"))
		return
	}
	inst, bars, err := h.service.Daily(c.Request.Context(), c.Param("instrument"))
	if err != nil {
		shared.WriteError(c, err)
		return
	}
	// 形态识别基于完整日线，必须在 limit 截断之前完成。
	regime := newTechnicalRegime(domain.DetectMarketRegime(bars))
	rows := domain.DailyTechnicals(bars)
	if len(rows) > limit {
		rows = rows[len(rows)-limit:]
	}
	points := make([]technicalPoint, 0, len(rows))
	for _, r := range rows {
		points = append(points, technicalPoint{Date: r.Date.Format("2006-01-02"), MA5: r.MA5, MA10: r.MA10, MA20: r.MA20, Boll: r.Boll, MACD: r.MACD, KDJ: r.KDJ, RSI: r.RSI})
	}
	shared.WriteSuccess(c, technicalsResponse{Instrument: inst.ID, Unit: inst.Unit, Points: points, Regime: regime})
}
