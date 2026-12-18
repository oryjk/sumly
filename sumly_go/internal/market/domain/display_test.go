package domain

import (
	"math"
	"testing"
)

func TestQuoteDisplay(t *testing.T) {
	q := GoldQuote{Currency: "CNY", Price: 779, PrevClose: 784, Open: 785, High: 787, Low: 778}
	m := q.Display(764.5, 775)
	if *m.Session.Change != -5 || *m.Day.Change != 14.5 || *m.Spread != 4 || *m.SpreadPct != 4.0/775*100 || *m.Open != 785 {
		t.Fatal(m)
	}
	fx := GoldQuote{Currency: "USD", Price: 3000, PrevClose: 2900, USDCNY: 7}
	international := fx.Display(0, 0)
	if math.Abs(*international.Session.Change-100*7/GramsPerTroyOunce) > 1e-8 || international.Spread != nil {
		t.Fatal(international)
	}
	fx.USDCNY = 0
	if fx.Display(0, 0).Session.Change != nil || (GoldQuote{Currency: "CNY", Price: 600}).Display(0, 0).Session.Percent != nil {
		t.Fatal("missing input")
	}
}
