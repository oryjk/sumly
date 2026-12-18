package domain

import "math"

type QuoteMove struct {
	Close   *float64 `json:"close"`
	Change  *float64 `json:"change"`
	Percent *float64 `json:"percent"`
}
type QuoteDisplay struct {
	Open          *float64  `json:"open"`
	High          *float64  `json:"high"`
	Low           *float64  `json:"low"`
	Session       QuoteMove `json:"session"`
	Day           QuoteMove `json:"day"`
	International *float64  `json:"international"`
	Spread        *float64  `json:"spread"`
	SpreadPct     *float64  `json:"spread_pct"`
}

// Display publishes CNY/g metrics without altering the native quote.
// Day and Session use different closes during the domestic night session.
func (q GoldQuote) Display(dayClose, london float64) QuoteDisplay {
	price := q.CNYPerGram()
	valid := func(x float64) bool { return x > 0 && !math.IsInf(x, 0) }
	if !valid(price) || !valid(q.Price) {
		return QuoteDisplay{}
	}
	convert := func(v float64) *float64 {
		if !valid(v) {
			return nil
		}
		if q.Currency != "CNY" {
			v = v / GramsPerTroyOunce * q.USDCNY
		}
		if !valid(v) {
			return nil
		}
		return &v
	}
	move := func(close *float64) QuoteMove {
		if close == nil {
			return QuoteMove{}
		}
		change := price - *close
		pct := change / *close * 100
		if math.IsInf(pct, 0) {
			return QuoteMove{}
		}
		return QuoteMove{close, &change, &pct}
	}
	session := move(convert(q.PrevClose))
	d := QuoteDisplay{Open: convert(q.Open), High: convert(q.High), Low: convert(q.Low), Session: session, Day: session}
	if q.Currency == "CNY" {
		if valid(dayClose) {
			d.Day = move(&dayClose)
		}
		if valid(london) {
			m := move(&london)
			d.International, d.Spread, d.SpreadPct = m.Close, m.Change, m.Percent
		}
	}
	return d
}
