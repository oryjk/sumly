package domain

import (
	"math"
	"sort"
	"time"
)

// RegimeState 描述近端日线所处的走势形态。
type RegimeState string

const (
	RegimeRanging      RegimeState = "ranging"
	RegimeTrendingUp   RegimeState = "trending_up"
	RegimeTrendingDown RegimeState = "trending_down"
	RegimeTransition   RegimeState = "transition"
)

// BreakoutDirection 描述箱体末日收盘相对前 19 日箱体的突破方向。
type BreakoutDirection string

const (
	BreakoutNone BreakoutDirection = "none"
	BreakoutUp   BreakoutDirection = "up"
	BreakoutDown BreakoutDirection = "down"
)

// OscillatorSuitability 描述 KDJ/RSI 等震荡指标在当前形态下的参考适用度。
type OscillatorSuitability string

const (
	OscillatorHigh   OscillatorSuitability = "high"
	OscillatorMedium OscillatorSuitability = "medium"
	OscillatorLow    OscillatorSuitability = "low"
)

const (
	regimeDIPeriod  = 14
	regimeERPeriod  = 20
	regimeBoxWindow = 20
	// RegimeMinBars 是完成 Wilder ADX(14) 预热所需的最少有效日线数。
	RegimeMinBars = 2 * regimeDIPeriod
)

// MarketRegime 是基于全部有效 OHLC 日线识别的最新走势形态与近 20 日箱体。
// 价格保持原生报价单位；日期为交易日。
type MarketRegime struct {
	State                 RegimeState
	WindowDays            int
	AsOfDate              time.Time
	ADX14                 float64
	PlusDI14              float64
	MinusDI14             float64
	EfficiencyRatio       float64
	BoxStartDate          time.Time
	BoxEndDate            time.Time
	BoxLow                float64
	BoxHigh               float64
	BoxWidthPct           float64
	BreakoutDirection     BreakoutDirection
	OscillatorSuitability OscillatorSuitability
}

// DetectMarketRegime 仅使用完整有效的 OHLC 日线；有效样本不足 28 根时返回 nil，
// 不补算、不插值。它不修改入参，也不依赖 DailyTechnicals 的结果。
func DetectMarketRegime(input []DailyBar) *MarketRegime {
	bars := make([]DailyBar, 0, len(input))
	for _, bar := range input {
		if validRegimeBar(bar) {
			bars = append(bars, bar)
		}
	}
	if len(bars) < RegimeMinBars {
		return nil
	}
	sort.SliceStable(bars, func(i, j int) bool { return bars[i].Date.Before(bars[j].Date) })
	n := len(bars)

	adx, plusDI, minusDI := wilderADX(bars)
	er := efficiencyRatio(bars[n-regimeERPeriod-1:])

	w := bars[n-regimeBoxWindow:]
	last := w[len(w)-1]
	prevLow, prevHigh := boxRange(w[:len(w)-1])
	boxLow, boxHigh := math.Min(prevLow, last.Low), math.Max(prevHigh, last.High)
	breakout := BreakoutNone
	switch {
	case last.Close > prevHigh:
		breakout = BreakoutUp
	case last.Close < prevLow:
		breakout = BreakoutDown
	}

	r := &MarketRegime{
		WindowDays:        regimeBoxWindow,
		AsOfDate:          last.Date,
		ADX14:             roundTo(adx, 2),
		PlusDI14:          roundTo(plusDI, 2),
		MinusDI14:         roundTo(minusDI, 2),
		EfficiencyRatio:   roundTo(er, 4),
		BoxStartDate:      w[0].Date,
		BoxEndDate:        last.Date,
		BoxLow:            roundTo(boxLow, 4),
		BoxHigh:           roundTo(boxHigh, 4),
		BoxWidthPct:       roundTo((boxHigh-boxLow)/boxLow*100, 2),
		BreakoutDirection: breakout,
	}
	// 判定使用未舍入的原始值，避免阈值边界因展示精度漂移。
	switch {
	case adx >= 25 || (adx >= 20 && er >= 0.45):
		r.State = RegimeTrendingDown
		if plusDI >= minusDI {
			r.State = RegimeTrendingUp
		}
		r.OscillatorSuitability = OscillatorLow
	case adx < 20 && er < 0.30 && breakout == BreakoutNone:
		r.State, r.OscillatorSuitability = RegimeRanging, OscillatorHigh
	default:
		r.State, r.OscillatorSuitability = RegimeTransition, OscillatorMedium
	}
	return r
}

func validRegimeBar(b DailyBar) bool {
	for _, v := range [...]float64{b.High, b.Low, b.Close} {
		if math.IsNaN(v) || math.IsInf(v, 0) {
			return false
		}
	}
	return !b.Date.IsZero() && b.Close > 0 && b.Low > 0 && b.Low <= b.Close && b.Close <= b.High
}

// wilderADX 返回最后一根日线的经典 Wilder ADX(14)、+DI(14)、-DI(14)。
// 调用方保证 len(bars) >= 28。
func wilderADX(bars []DailyBar) (adx, plusDI, minusDI float64) {
	const p = float64(regimeDIPeriod)
	var smTR, smPlus, smMinus, dxSum float64
	for i := 1; i < len(bars); i++ {
		cur, prev := bars[i], bars[i-1]
		tr := math.Max(cur.High-cur.Low, math.Max(math.Abs(cur.High-prev.Close), math.Abs(cur.Low-prev.Close)))
		up, down := cur.High-prev.High, prev.Low-cur.Low
		var plusDM, minusDM float64
		if up > down && up > 0 {
			plusDM = up
		}
		if down > up && down > 0 {
			minusDM = down
		}
		if i <= regimeDIPeriod {
			smTR += tr
			smPlus += plusDM
			smMinus += minusDM
		} else {
			smTR = smTR - smTR/p + tr
			smPlus = smPlus - smPlus/p + plusDM
			smMinus = smMinus - smMinus/p + minusDM
		}
		if i < regimeDIPeriod {
			continue
		}
		plusDI, minusDI = 0, 0
		if smTR > 0 {
			plusDI = 100 * smPlus / smTR
			minusDI = 100 * smMinus / smTR
		}
		dx := 0.
		if sum := plusDI + minusDI; sum > 0 {
			dx = 100 * math.Abs(plusDI-minusDI) / sum
		}
		switch {
		case i < 2*regimeDIPeriod-1:
			dxSum += dx
		case i == 2*regimeDIPeriod-1:
			adx = (dxSum + dx) / p
		default:
			adx = (adx*(p-1) + dx) / p
		}
	}
	return adx, plusDI, minusDI
}

// efficiencyRatio 计算 Kaufman ER：首尾净变动 / 逐日绝对变动之和，结果限定在 [0,1]。
func efficiencyRatio(bars []DailyBar) float64 {
	path := 0.
	for i := 1; i < len(bars); i++ {
		path += math.Abs(bars[i].Close - bars[i-1].Close)
	}
	if path == 0 {
		return 0
	}
	net := math.Abs(bars[len(bars)-1].Close - bars[0].Close)
	return math.Min(math.Max(net/path, 0), 1)
}

func boxRange(bars []DailyBar) (low, high float64) {
	low, high = math.Inf(1), math.Inf(-1)
	for _, b := range bars {
		low, high = math.Min(low, b.Low), math.Max(high, b.High)
	}
	return low, high
}

// roundTo 四舍五入到指定小数位，并把 -0 规范为 0。
func roundTo(v float64, digits int) float64 {
	scale := math.Pow(10, float64(digits))
	r := math.Round(v*scale) / scale
	if r == 0 {
		return 0
	}
	return r
}
