package domain

import (
	"testing"
	"time"
)

func TestPanorama(t *testing.T) {
	var sections []SectionWithIndicators
	for _, s := range Sections() {
		block := SectionWithIndicators{Section: s}
		for _, m := range Catalog() {
			if m.Section == s.ID {
				p := 80.
				block.Indicators = append(block.Indicators, IndicatorSummary{Meta: m, Percentile3Y: &p})
			}
		}
		sections = append(sections, block)
	}
	got := BuildPanorama(sections, nil)
	if len(got) != 7 || got[4].Score != nil || got[4].Kind != "momentum" || got[6].Kind != "comparison" || got[6].Score != nil {
		t.Fatalf("unexpected grouping or fabricated score")
	}
	if *got[1].Score >= 80 || got[1].ScoreBasis != "gold_tailwind_percentile" {
		t.Fatal("historical levels must invert negative correlations")
	}
	seen := map[string]string{}
	for _, b := range got {
		for _, m := range b.Indicators {
			if seen[m.Meta.SeriesID] != "" || m.Meta.Section != b.Section.ID {
				t.Fatal("invalid group")
			}
			seen[m.Meta.SeriesID] = b.Section.ID
		}
	}
	if len(seen) != len(Catalog()) || seen[SeriesOil] != SectionInflationGrowth || seen[SeriesGoldSilverRatio] != "cross_asset" || seen[SeriesGoldOilRatio] != "cross_asset" {
		t.Fatal(seen)
	}
	if len(sections[4].Indicators) != 9 {
		t.Fatal("legacy catalog mutated")
	}
	data := map[string][]Observation{}
	for j := range 1000 {
		date := time.Date(2023, 1, 1+j, 0, 0, 0, 0, time.UTC)
		for _, id := range []string{SeriesGoldUSD, SeriesSilver, SeriesXAU, SeriesHUI} {
			v := 500.0
			if j == 999 {
				v = 600
			}
			if id != SeriesGoldUSD {
				v = 1000 - v
			}
			data[id] = append(data[id], Observation{Date: date, Value: v})
		}
	}
	b := BuildPanorama(sections, data)[4]
	if b.Score == nil || b.Count != 4 || *b.Score != 50 || b.Level != "neutral" {
		t.Fatalf("mirrored trends: %+v", b)
	}
	delete(data, SeriesGoldUSD)
	if BuildPanorama(sections, data)[4].Score != nil {
		t.Fatal("missing gold must not silently reweight")
	}
}
