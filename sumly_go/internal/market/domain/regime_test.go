package domain

import (
	"math"
	"reflect"
	"testing"
	"time"
)

func regimeDay(i int) time.Time { return time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC).AddDate(0, 0, i) }

func ohlcBars(closes []float64, halfRange float64) []DailyBar {
	bars := make([]DailyBar, len(closes))
	for i, c := range closes {
		bars[i] = DailyBar{Date: regimeDay(i), Open: c, High: c + halfRange, Low: c - halfRange, Close: c}
	}
	return bars
}

// oscillation 返回周期为 8 的正弦震荡收盘价，振幅 2。
func oscillation(n int) []float64 {
	out := make([]float64, n)
	for i := range out {
		out[i] = 100 + 2*math.Sin(2*math.Pi*float64(i)/8)
	}
	return out
}

func linear(n int, start, step float64) []float64 {
	out := make([]float64, n)
	for i := range out {
		out[i] = start + step*float64(i)
	}
	return out
}

func TestDetectMarketRegimeRequiresWarmup(t *testing.T) {
	if r := DetectMarketRegime(ohlcBars(linear(27, 100, 1), 0.5)); r != nil {
		t.Fatalf("27 bars must not compute regime: %+v", r)
	}
	if r := DetectMarketRegime(nil); r != nil {
		t.Fatal("nil input")
	}
	if r := DetectMarketRegime(ohlcBars(linear(28, 100, 1), 0.5)); r == nil {
		t.Fatal("28 bars must compute regime")
	}
}

func TestDetectMarketRegimeRejectsMissingOrInvalidOHLC(t *testing.T) {
	closeOnly := make([]DailyBar, 60)
	for i := range closeOnly {
		closeOnly[i] = DailyBar{Date: regimeDay(i), Close: 100 + float64(i)}
	}
	if r := DetectMarketRegime(closeOnly); r != nil {
		t.Fatalf("missing high/low must return nil: %+v", r)
	}
	// 40 根中只有 27 根有效：各类非法日线都必须被过滤，不得补算。
	bars := ohlcBars(linear(40, 100, 1), 0.5)
	bad := []func(*DailyBar){
		func(b *DailyBar) { b.High = 0 },
		func(b *DailyBar) { b.Low = 0 },
		func(b *DailyBar) { b.Low = b.Close + 1 },
		func(b *DailyBar) { b.High = b.Close - 0.1 },
		func(b *DailyBar) { b.Close = math.NaN() },
		func(b *DailyBar) { b.High = math.Inf(1) },
		func(b *DailyBar) { b.Low = math.NaN() },
		func(b *DailyBar) { b.Date = time.Time{} },
		func(b *DailyBar) { b.Close = 0 },
		func(b *DailyBar) { b.Close, b.Low, b.High = -1, -2, 0 },
		func(b *DailyBar) { b.High = math.NaN() },
		func(b *DailyBar) { b.Close = math.Inf(1) },
		func(b *DailyBar) { b.Low = -1 },
	}
	for i, mutate := range bad {
		mutate(&bars[i])
	}
	if r := DetectMarketRegime(bars); r != nil {
		t.Fatalf("only 27 valid bars must return nil: %+v", r)
	}
}

func TestDetectMarketRegimeFlatIsRanging(t *testing.T) {
	bars := ohlcBars(linear(40, 5, 0), 0)
	r := DetectMarketRegime(bars)
	want := &MarketRegime{
		State: RegimeRanging, WindowDays: 20, AsOfDate: regimeDay(39),
		BoxStartDate: regimeDay(20), BoxEndDate: regimeDay(39), BoxLow: 5, BoxHigh: 5,
		BreakoutDirection: BreakoutNone, OscillatorSuitability: OscillatorHigh,
	}
	if !reflect.DeepEqual(r, want) {
		t.Fatalf("got %+v", r)
	}
	if math.Signbit(r.ADX14) || math.Signbit(r.PlusDI14) || math.Signbit(r.MinusDI14) || math.Signbit(r.BoxWidthPct) || math.Signbit(r.EfficiencyRatio) {
		t.Fatalf("negative zero leaked: %+v", r)
	}
}

func TestDetectMarketRegimeBoxOscillationIsRanging(t *testing.T) {
	bars := ohlcBars(oscillation(40), 0.8)
	r := DetectMarketRegime(bars)
	if r == nil || r.State != RegimeRanging || r.OscillatorSuitability != OscillatorHigh || r.BreakoutDirection != BreakoutNone {
		t.Fatalf("got %+v", r)
	}
	if r.ADX14 >= 20 || r.EfficiencyRatio >= 0.30 {
		t.Fatalf("indicators out of ranging zone: %+v", r)
	}
	if r.WindowDays != 20 || !r.BoxStartDate.Equal(regimeDay(20)) || !r.BoxEndDate.Equal(regimeDay(39)) || !r.AsOfDate.Equal(regimeDay(39)) {
		t.Fatalf("box window: %+v", r)
	}
	if r.BoxLow != 97.2 || r.BoxHigh != 102.8 || r.BoxWidthPct != roundTo(5.6/97.2*100, 2) {
		t.Fatalf("box bounds: %+v", r)
	}
}

func TestDetectMarketRegimeStrongUptrend(t *testing.T) {
	r := DetectMarketRegime(ohlcBars(linear(40, 100, 1), 0.5))
	// TR=max(1, 1.5, 0.5)=1.5，+DM=1，-DM=0 → +DI=66.67，-DI=0，DX=ADX=100，ER=1。
	want := &MarketRegime{
		State: RegimeTrendingUp, WindowDays: 20, AsOfDate: regimeDay(39),
		ADX14: 100, PlusDI14: 66.67, MinusDI14: 0, EfficiencyRatio: 1,
		BoxStartDate: regimeDay(20), BoxEndDate: regimeDay(39), BoxLow: 119.5, BoxHigh: 139.5,
		BoxWidthPct: roundTo(20/119.5*100, 2), BreakoutDirection: BreakoutUp, OscillatorSuitability: OscillatorLow,
	}
	if !reflect.DeepEqual(r, want) {
		t.Fatalf("got %+v\nwant %+v", r, want)
	}
}

func TestDetectMarketRegimeStrongDowntrend(t *testing.T) {
	r := DetectMarketRegime(ohlcBars(linear(40, 200, -1), 0.5))
	want := &MarketRegime{
		State: RegimeTrendingDown, WindowDays: 20, AsOfDate: regimeDay(39),
		ADX14: 100, PlusDI14: 0, MinusDI14: 66.67, EfficiencyRatio: 1,
		BoxStartDate: regimeDay(20), BoxEndDate: regimeDay(39), BoxLow: 160.5, BoxHigh: 180.5,
		BoxWidthPct: roundTo(20/160.5*100, 2), BreakoutDirection: BreakoutDown, OscillatorSuitability: OscillatorLow,
	}
	if !reflect.DeepEqual(r, want) {
		t.Fatalf("got %+v\nwant %+v", r, want)
	}
}

func TestDetectMarketRegimeBoxBreakoutDowngradesToTransition(t *testing.T) {
	for _, tc := range []struct {
		close float64
		want  BreakoutDirection
	}{{103.2, BreakoutUp}, {96.8, BreakoutDown}} {
		closes := oscillation(40)
		closes[39] = tc.close
		bars := ohlcBars(closes, 0.3)
		r := DetectMarketRegime(bars)
		if r == nil || r.State != RegimeTransition || r.OscillatorSuitability != OscillatorMedium || r.BreakoutDirection != tc.want {
			t.Fatalf("close %.1f: got %+v", tc.close, r)
		}
		if r.ADX14 >= 20 || r.EfficiencyRatio >= 0.30 {
			t.Fatalf("breakout alone must drive transition: %+v", r)
		}
	}
	// 收盘恰好等于前 19 日最高价不算突破。
	closes := oscillation(40)
	bars := ohlcBars(closes, 0.3)
	_, prevHigh := boxRange(bars[20:39])
	bars[39].Close, bars[39].High = prevHigh, prevHigh+0.3
	if r := DetectMarketRegime(bars); r == nil || r.BreakoutDirection != BreakoutNone {
		t.Fatalf("equal close: %+v", r)
	}
}

func TestDetectMarketRegimeSortsWithoutMutatingInputOrTechnicals(t *testing.T) {
	sorted := ohlcBars(oscillation(45), 0.8)
	shuffled := make([]DailyBar, len(sorted))
	for i := range sorted {
		shuffled[i] = sorted[len(sorted)-1-i]
	}
	snapshot := append([]DailyBar(nil), shuffled...)
	before := DailyTechnicals(shuffled)

	a, b := DetectMarketRegime(sorted), DetectMarketRegime(shuffled)
	if a == nil || !reflect.DeepEqual(a, b) {
		t.Fatalf("order dependence: %+v vs %+v", a, b)
	}
	if !reflect.DeepEqual(shuffled, snapshot) {
		t.Fatal("input mutated")
	}
	if !reflect.DeepEqual(DailyTechnicals(shuffled), before) {
		t.Fatal("technicals changed")
	}
	// 缺高低价的日线仍参与 DailyTechnicals，但不进入形态识别。
	withGap := append([]DailyBar{{Date: regimeDay(-1), Close: 50}}, sorted...)
	if got := DetectMarketRegime(withGap); !reflect.DeepEqual(got, a) {
		t.Fatalf("close-only bar leaked into regime: %+v", got)
	}
	if len(DailyTechnicals(withGap)) != len(sorted)+1 {
		t.Fatal("technicals must keep close-only bar")
	}
}

func TestWilderADXMatchesReferenceWindows(t *testing.T) {
	// 前 14 根上涨、后续震荡：ADX 首值在 i=27 由 14 个 DX 均值得出，再 Wilder 平滑。
	closes := linear(15, 100, 1)
	for _, v := range oscillation(25) {
		closes = append(closes, v+14)
	}
	bars := ohlcBars(closes, 0.5)
	adx, plus, minus := wilderADX(bars)
	// 独立的朴素实现交叉校验。
	n := len(bars)
	tr, pdm, mdm := make([]float64, n), make([]float64, n), make([]float64, n)
	for i := 1; i < n; i++ {
		h, l, pc := bars[i].High, bars[i].Low, bars[i-1].Close
		tr[i] = math.Max(h-l, math.Max(math.Abs(h-pc), math.Abs(l-pc)))
		up, down := h-bars[i-1].High, bars[i-1].Low-l
		if up > down && up > 0 {
			pdm[i] = up
		}
		if down > up && down > 0 {
			mdm[i] = down
		}
	}
	var s [3]float64
	var dxs []float64
	var p, m float64
	for i := 1; i < n; i++ {
		for k, v := range [3]float64{tr[i], pdm[i], mdm[i]} {
			if i <= 14 {
				s[k] += v
			} else {
				s[k] = s[k] - s[k]/14 + v
			}
		}
		if i >= 14 {
			p, m = 100*s[1]/s[0], 100*s[2]/s[0]
			dx := 0.
			if p+m > 0 {
				dx = 100 * math.Abs(p-m) / (p + m)
			}
			dxs = append(dxs, dx)
		}
	}
	ref := 0.
	for _, v := range dxs[:14] {
		ref += v / 14
	}
	for _, v := range dxs[14:] {
		ref = (ref*13 + v) / 14
	}
	if math.Abs(adx-ref) > 1e-9 || math.Abs(plus-p) > 1e-9 || math.Abs(minus-m) > 1e-9 {
		t.Fatalf("adx=%v/%v plus=%v/%v minus=%v/%v", adx, ref, plus, p, minus, m)
	}
	if adx <= 0 || adx >= 100 {
		t.Fatalf("decaying adx expected in (0,100): %v", adx)
	}
}
