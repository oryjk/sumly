package domain

import (
	"math"
	"sort"
	"time"
)

// DailyTechnical is keyed to the trading date, never to the visible chart window.
// Triples are upper/middle/lower, DIF/DEA/2*(DIF-DEA), and K/D/J respectively.
type DailyTechnical struct {
	Date            time.Time
	MA5, MA10, MA20 *float64
	Boll, MACD, KDJ *[3]float64
	RSI             *float64
}

// DailyTechnicals uses closed bars in native quote units. Missing high/low
// invalidates KDJ alone. The caller trims the result only after warm-up.
func DailyTechnicals(input []DailyBar) []DailyTechnical {
	bars := make([]DailyBar, 0, len(input))
	for _, bar := range input {
		if !bar.Date.IsZero() && bar.Close > 0 && !math.IsInf(bar.Close, 0) {
			bars = append(bars, bar)
		}
	}
	sort.SliceStable(bars, func(i, j int) bool { return bars[i].Date.Before(bars[j].Date) })
	out := make([]DailyTechnical, len(bars))
	var fast, slow, dea, gain, loss float64
	k, d := 50., 50.
	for i, b := range bars {
		p := &out[i]
		p.Date = b.Date
		mean := func(n int) *float64 {
			if i+1 < n {
				return nil
			}
			s := 0.
			for _, v := range bars[i+1-n : i+1] {
				s += v.Close
			}
			s /= float64(n)
			return &s
		}
		p.MA5, p.MA10, p.MA20 = mean(5), mean(10), mean(20)
		if p.MA20 != nil {
			mid := *p.MA20
			variance := 0.
			for _, v := range bars[i-19 : i+1] {
				delta := v.Close - mid
				variance += delta * delta
			}
			band := 2 * math.Sqrt(variance/20)
			p.Boll = &[3]float64{mid + band, mid, mid - band}
		}
		if i == 0 {
			fast, slow = b.Close, b.Close
		}
		fast += (b.Close - fast) * 2 / 13
		slow += (b.Close - slow) * 2 / 27
		dif := fast - slow
		dea += (dif - dea) * 2 / 10
		if i >= 33 {
			p.MACD = &[3]float64{dif, dea, 2 * (dif - dea)}
		}
		if i > 0 {
			delta := b.Close - bars[i-1].Close
			up, down := math.Max(delta, 0), math.Max(-delta, 0)
			if i <= 14 {
				gain += up / 14
				loss += down / 14
			} else {
				gain = (13*gain + up) / 14
				loss = (13*loss + down) / 14
			}
			if i >= 14 {
				value := 50.
				if gain+loss > 0 {
					value = 100 * gain / (gain + loss)
				}
				p.RSI = &value
			}
		}
		if i >= 8 {
			lo, hi := b.Low, b.High
			valid := true
			for _, v := range bars[i-8 : i+1] {
				if !(v.Low > 0 && v.Low <= v.Close && v.Close <= v.High) || math.IsInf(v.High, 0) {
					valid = false
					break
				}
				lo, hi = math.Min(lo, v.Low), math.Max(hi, v.High)
			}
			if !valid {
				k, d = 50, 50
				continue
			}
			rsv := 50.
			if hi > lo {
				rsv = (b.Close - lo) / (hi - lo) * 100
			}
			k = (2*k + rsv) / 3
			d = (2*d + k) / 3
			p.KDJ = &[3]float64{k, d, 3*k - 2*d}
		}
	}
	return out
}
