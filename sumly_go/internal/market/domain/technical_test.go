package domain

import (
	"math"
	"testing"
	"time"
)

func TestDailyTechnicalWindows(t *testing.T) {
	var bars []DailyBar
	for i := 1; i <= 40; i++ {
		v := float64(i + 1)
		bars = append(bars, DailyBar{Date: time.Date(2026, 1, i, 0, 0, 0, 0, time.UTC), Open: v, High: v + 1, Low: v - 1, Close: v})
	}
	a := DailyTechnicals(bars)
	if len(a) != 40 || a[3].MA5 != nil || *a[4].MA5 != 4 || *a[9].MA10 != 6.5 || a[18].Boll != nil || a[13].RSI != nil || a[7].KDJ != nil || a[32].MACD != nil {
		t.Fatal("warm-up")
	}
	if math.Abs(a[19].Boll[0]-(11.5+2*math.Sqrt(33.25))) > 1e-8 || *a[19].MA20 != 11.5 || *a[14].RSI != 100 || math.Abs(a[8].KDJ[0]-190.0/3) > 1e-8 {
		t.Fatal("unexpected indicator")
	}
	if math.Abs(a[33].MACD[0]-6.036080072596107) > 1e-6 {
		t.Fatal(a[33].MACD)
	}
	for i := range bars {
		bars[i].High = 5
		bars[i].Low = 5
		bars[i].Close = 5
	}
	b := DailyTechnicals(bars)[39]
	if *b.RSI != 50 || b.MACD[2] != 0 || b.KDJ[2] != 50 || b.Boll[0] != 5 {
		t.Fatal("flat series")
	}
}
