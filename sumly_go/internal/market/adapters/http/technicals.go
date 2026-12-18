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
	rows := domain.DailyTechnicals(bars)
	if len(rows) > limit {
		rows = rows[len(rows)-limit:]
	}
	points := make([]technicalPoint, 0, len(rows))
	for _, r := range rows {
		points = append(points, technicalPoint{Date: r.Date.Format("2006-01-02"), MA5: r.MA5, MA10: r.MA10, MA20: r.MA20, Boll: r.Boll, MACD: r.MACD, KDJ: r.KDJ, RSI: r.RSI})
	}
	shared.WriteSuccess(c, gin.H{"instrument": inst.ID, "unit": inst.Unit, "points": points})
}
