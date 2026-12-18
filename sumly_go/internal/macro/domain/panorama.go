package domain

import "time"

// BuildPanorama leaves the legacy catalog intact. Only the full panorama
// can move cards across sections without losing or duplicating indicators.
func BuildPanorama(sections []SectionWithIndicators, series map[string][]Observation) []SectionWithIndicators {
	out := make([]SectionWithIndicators, 0, len(sections)+1)
	groups := map[string][]IndicatorSummary{}
	for _, b := range sections {
		for _, item := range b.Indicators {
			switch item.Meta.SeriesID {
			case SeriesOil:
				item.Meta.Section = SectionInflationGrowth
			case SeriesGoldSilverRatio, SeriesGoldOilRatio:
				item.Meta.Section = "cross_asset"
			}
			groups[item.Meta.Section] = append(groups[item.Meta.Section], item)
		}
	}
	for _, original := range sections {
		b := SectionWithIndicators{Section: original.Section, Indicators: groups[original.Section.ID]}
		if b.Section.ID == SectionOfficialMarket {
			b.Section.NameZh = "贵金属热度"
			b.Section.Description = "黄金、白银与金矿股动量。人民币金价和上海金溢价仅供参考。"
			b.Kind = "momentum"
			b.ScoreBasis = b.Kind
			b.Score, b.Count = metalsMomentum(series)
		} else {
			if b.Section.ID == SectionInflationGrowth {
				b.Section.Description = "通胀、原油、制造业与就业"
			}
			b.Kind = "percentile"
			b.ScoreBasis = "gold_tailwind_percentile"
			sum := 0.
			for _, item := range b.Indicators {
				switch item.Meta.SeriesID {
				case SeriesPCEPILFE, SeriesCPIAUCSL, SeriesGFDEBTN, SeriesGLDPrice:
					continue
				}
				p := item.PercentileValue
				if p == nil {
					p = item.Percentile3Y
				}
				if p != nil && IsFinite(*p) {
					switch item.Meta.GoldRelation {
					case "positive":
						sum += *p
					case "negative":
						sum += 100 - *p
					default:
						continue
					}
					b.Count++
				}
			}
			if b.Count > 0 {
				v := RoundTo(sum/float64(b.Count), 1)
				b.Score = &v
			}
		}
		if b.Score != nil {
			b.Level, _ = LevelForScore(*b.Score)
		}
		out = append(out, b)
	}
	return append(out, SectionWithIndicators{Section: SectionMeta{ID: "cross_asset", NameZh: "跨资产比较", Description: "金银比与金油比，仅供比较"}, ScoreBasis: "comparison", Kind: "comparison", Indicators: groups["cross_asset"]})
}

// Require a complete basket. Allow for non-overlapping market holidays,
// but never replace missing momentum with a price percentile.
func metalsMomentum(series map[string][]Observation) (*float64, int) {
	weights := []struct {
		id     string
		weight float64
	}{{SeriesGoldUSD, .5}, {SeriesSilver, .3}, {SeriesXAU, .1}, {SeriesHUI, .1}}
	var earliest, latest time.Time
	sum := 0.
	for _, asset := range weights {
		obs := SanitizeObservations(series[asset.id])
		n := len(obs)
		if n < 200+MinRollingPoints-1 {
			return nil, 0
		}
		date := obs[n-1].Date
		if earliest.IsZero() || date.Before(earliest) {
			earliest = date
		}
		if date.After(latest) {
			latest = date
		}
		if latest.Sub(earliest) > 7*24*time.Hour {
			return nil, 0
		}
		// Only the most recent moving-average deviation needs ranking.
		ma := computeRollingMean(obs, 200)
		var window []float64
		for j := max(199, n-RollingWindow3Y); j < n; j++ {
			if ma[j] <= 0 || obs[j].Value <= 0 {
				return nil, 0
			}
			window = append(window, (obs[j].Value-ma[j])/ma[j]*100)
		}
		rank := MidrankPercentile(window, window[len(window)-1])
		rsi := computeRSI14(obs)[n-1]
		if !IsFinite(rank) || !IsFinite(rsi) {
			return nil, 0
		}
		sum += asset.weight * (.7*rank + .3*rsi)
	}
	score := RoundTo(sum, 1)
	return &score, len(weights)
}
