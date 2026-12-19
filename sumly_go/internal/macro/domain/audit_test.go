package domain

import (
	"math"
	"strings"
	"testing"
)

func TestFiscalAlignment(t *testing.T) {
	for _, y := range []int{1976, 2000} {
		end := d(y, 9, 30)
		if y == 1976 {
			end = d(y, 6, 30)
		}
		ir := []Observation{{Date: end, Value: 11}}
		def := []Observation{{Date: d(y, 1, 1), Value: 2}}
		debt := []Observation{{Date: end.AddDate(0, -3, 1), Value: 55}}
		want := CalcFiscalStress(ir, []Observation{{Date: def[0].Date}}, debt)
		got := CalcFiscalStress(ir, def, append(debt, Observation{Date: end.AddDate(0, 0, 1), Value: 130}))
		if len(got) != 1 || got[0].Date != end || got[0].Value != want[0].Value {
			t.Fatal(got)
		}
	}
}

func TestFrequencyWindows(t *testing.T) {
	var q []Observation
	for i := range 13 {
		q = append(q, Observation{Date: d(2023, 1, 1).AddDate(0, 3*i, 0), Value: float64(i)})
	}
	s := BuildIndicatorSummary(SeriesMeta{Frequency: "quarterly"}, q)
	if s.Changes.Change5D != nil || s.PercentileObsCount != 12 || s.Changes.Periods[0].Window != "1q" || *s.Changes.Change3M != 1 {
		t.Fatal(s)
	}
	for i := range q {
		q[i].Date = d(2010+i, 12, 31)
	}
	s = BuildIndicatorSummary(SeriesMeta{Frequency: "annual"}, q)
	if s.Percentile3Y != nil || s.PercentileWindow != "10y" || len(s.Changes.Periods) != 1 {
		t.Fatal(s)
	}
	for _, p := range CalculatePercentiles(q) {
		if p.ObservationCount < 3 {
			t.Fatal(p)
		}
	}
}

func TestRegimePIT(t *testing.T) {
	as := d(2026, 12, 18)
	usd := []Observation{{Date: d(2023, 4, 1), Value: 58.37}, {Date: d(2023, 10, 1), Value: 58.42}, {Date: d(2026, 4, 1), Value: 56.7}, {Date: d(2026, 7, 1), Value: 60, ReleaseDate: as.AddDate(0, 0, 1)}}
	var rates []Observation
	for i := range 60 {
		rates = append(rates, Observation{Date: as.AddDate(0, 0, i-90), Value: float64(i)})
	}
	r := computeMacroRegime(as, nil, nil, nil, usd, rates)
	if !r.Degraded || len(r.MissingPillars) != 3 || len(r.StalePillars) != 1 || math.Abs(r.Pillars[3].Score-82.85) > .001 || *r.Pillars[4].Value != 29.5 {
		t.Fatal(r)
	}
	c := []CotObservation{{Date: d(2026, 12, 14)}}
	if searchLastOnOrBeforeCot(c, d(2026, 12, 17)) != -1 || searchLastOnOrBeforeCot(c, as) != 0 {
		t.Fatal("COT release")
	}
}

func TestTTMAndMissingQuarter(t *testing.T) {
	annual := []Observation{{Date: d(2025, 12, 31), Value: 863.3}}
	q := []Observation{{Date: d(2025, 12, 31), Value: 230.3}, {Date: d(2026, 3, 31), Value: 57}, {Date: d(2026, 6, 30), Value: 288.9}, {Date: d(2026, 9, 30), Value: 321}}
	for n, want := range map[int]float64{3: 863.3, 4: 897.2} {
		r := computeMacroRegime(d(2026, 12, 18), nil, nil, annual, nil, nil, q[:n])
		if *r.Pillars[2].Value != want {
			t.Fatal(r)
		}
	}
}

func TestSmoothedDimension(t *testing.T) {
	var gold, premium []Observation
	for i := range 250 {
		day := d(2025, 1, 1).AddDate(0, 0, i)
		gold = append(gold, Observation{Date: day, Value: 2000})
		premium = append(premium, Observation{Date: day})
	}
	premium[249].Value = 3
	s, _ := ComputeTemperature(TemperatureInputs{Gold: gold, ShanghaiPremium: premium})
	if s.Dimensions[2].Metrics["shanghai_premium_pct"] != 1 || premium[249].Value != 3 {
		t.Fatal(s.Dimensions[2])
	}
}

func TestChangeOrderAndBounds(t *testing.T) {
	last := d(2026, 5, 1)
	for _, tc := range []struct {
		freq    string
		days    []int
		windows string
	}{
		{"daily", []int{5, 20, 90, 365}, "5d 20d 3m yoy"},
		{"daily", []int{15, 36, 121, 401}, ""},
		{"weekly", []int{7, 28, 91, 371}, "1w 4w 3m yoy"},
		{"monthly", []int{30, 89, 365}, "1m 3m yoy"},
		{"quarterly", []int{89, 365}, "1q yoy"},
		{"annual", []int{365}, "yoy"},
	} {
		rows := []Observation{{Date: last}}
		for _, days := range tc.days {
			rows = append(rows, Observation{Date: last.AddDate(0, 0, -days)})
		}
		c := CalculateChanges(rows, tc.freq)
		var keys []string
		for _, p := range c.Periods {
			keys = append(keys, p.Window)
		}
		if strings.Join(keys, " ") != tc.windows || tc.freq != "daily" && c.Change5D != nil || tc.freq == "annual" && c.Change3M != nil {
			t.Fatal(tc, c)
		}
	}
}

func TestTailwindExclusions(t *testing.T) {
	s := SectionWithIndicators{Section: SectionMeta{ID: SectionTreasuryFiscal}}
	p := 80.
	for _, id := range []string{SeriesFYFSGDA188S, SeriesGFDEBTN, SeriesGLDPrice, SeriesCPIAUCSL, SeriesPCEPILFE, "neutral"} {
		meta, _ := FindSeries(id)
		meta.Section = s.Section.ID
		if id == "neutral" {
			meta.GoldRelation = "neutral"
		}
		s.Indicators = append(s.Indicators, IndicatorSummary{Meta: meta, PercentileValue: &p})
	}
	got := BuildPanorama([]SectionWithIndicators{s}, nil)[0]
	if got.Count != 1 || *got.Score != 20 {
		t.Fatal(got)
	}
}

func TestReleaseBoundaries(t *testing.T) {
	tue := d(2026, 12, 15)
	c := []CotObservation{{Date: tue}}
	for i := range 4 {
		if (searchLastOnOrBeforeCot(c, tue.AddDate(0, 0, i)) == 0) != (i == 3) {
			t.Fatal(i)
		}
	}
	o := Observation{Date: tue, ReleaseDate: tue.AddDate(0, 0, 3), Value: 5}
	_, ok := alignSeries([]Observation{{Date: tue}, {Date: o.ReleaseDate}}, []Observation{o}, 10)
	if ok[0] || !ok[1] {
		t.Fatal(ok)
	}
	if _, ok := ValueAvailableOnOrBefore([]Observation{{Date: d(2025, 1, 1)}}, d(2025, 12, 31), SeriesFYFSGDA188S); ok {
		t.Fatal("deficit leaked")
	}
}

func TestBurdenExcludesDebtAndWaitsForBothReleases(t *testing.T) {
	end := d(2025, 9, 30)
	ir := []Observation{{Date: end, Value: 20, ReleaseDate: d(2025, 11, 1)}}
	bal := []Observation{{Date: d(2025, 1, 1), Value: -5, ReleaseDate: d(2026, 2, 1)}}
	b := CalcFiscalBurden(ir, bal)
	a, c, _ := fiscalStressWeights(20)
	if len(b) != 1 || b[0].Value != RoundTo((scoreIR(20)*a+scoreDef(5)*c)/(a+c), 1) || b[0].ReleaseDate != bal[0].ReleaseDate {
		t.Fatal(b)
	}
}

func TestSparseReserveTrendAndMonthlyAvailability(t *testing.T) {
	as := d(2026, 12, 18)
	usd := []Observation{{Date: d(2022, 1, 1), Value: 80}, {Date: d(2026, 4, 1), Value: 56.7}}
	r := computeMacroRegime(as, nil, nil, nil, usd, nil)
	if r.Pillars[3].Score != 74.5 {
		t.Fatal(r)
	}
	if _, ok := ValueAvailableOnOrBefore([]Observation{{Date: d(2026, 12, 1)}}, as, SeriesPCEPILFE); ok {
		t.Fatal("unpublished monthly observation")
	}
}

func TestBuildCotSummary(t *testing.T) {
	if BuildCotSummary(nil) != nil {
		t.Fatal("expected nil summary for empty observations")
	}

	single := BuildCotSummary([]CotObservation{
		{Date: d(2026, 12, 8), MMNet: 200_000, OpenInterest: 500_000},
	})
	if single == nil || single.MMNetChange1W != nil || math.Abs(single.MMNetTonnes-622.1) > 0.05 || single.MMNetRatioPercentile3Y != nil || single.CrowdingLevel != "" {
		t.Fatalf("unexpected single-point summary: %+v", single)
	}

	obs := make([]CotObservation, 0, 10)
	for i := range 10 {
		obs = append(obs, CotObservation{
			Date:         d(2026, 10, 1).AddDate(0, 0, i*7),
			MMNet:        float64(100_000 + i*10_000),
			SwapNet:      float64(-110_000 - i*9_000),
			OpenInterest: 500_000,
		})
	}
	got := BuildCotSummary(obs)
	if got == nil || got.MMNetChange1W == nil || *got.MMNetChange1W != 10_000 {
		t.Fatalf("unexpected 1w change: %+v", got)
	}
	if got.MMNetRatioPercentile3Y == nil || got.PercentileWindow != "3y" || got.PercentileObsCount != 10 {
		t.Fatalf("unexpected percentile window: %+v", got)
	}
	if *got.MMNetRatioPercentile3Y != 95 || got.CrowdingLevel != "extreme" {
		t.Fatalf("expected 95 / extreme, got pct=%v level=%q", *got.MMNetRatioPercentile3Y, got.CrowdingLevel)
	}
	if CotCrowdingLevel(10) != "low" || CotCrowdingLevel(50) != "neutral" || CotCrowdingLevel(70) != "elevated" || CotCrowdingLevel(80) != "extreme" {
		t.Fatal("unexpected crowding level thresholds")
	}
}
