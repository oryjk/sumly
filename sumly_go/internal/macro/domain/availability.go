package domain

import "time"

func CotFriday(t time.Time) time.Time {
	return NormalizeDate(t).AddDate(0, 0, (int(time.Friday-t.Weekday())+7)%7)
}

func effectiveReleaseDate(c CotObservation) time.Time {
	return later(CotFriday(c.Date), c.ReleaseDate)
}

// Fallback lags apply only when no publication date was supplied.
func availableDate(id string, o Observation) time.Time {
	end := later(o.Date, o.PeriodEnd)
	if !o.ReleaseDate.IsZero() {
		return later(end, o.ReleaseDate)
	}
	if o.PeriodEnd.IsZero() {
		switch id {
		case SeriesFEDFUNDS, SeriesPCEPILFE, SeriesCPIAUCSL, SeriesIPMAN, SeriesUNRATE, SeriesPCEYoY:
			end = time.Date(o.Date.Year(), o.Date.Month()+1, 0, 0, 0, 0, 0, time.UTC)
		case SeriesUSDReserveShare, SeriesGFDEGDQ188S, SeriesGFDEBTN:
			end = time.Date(o.Date.Year(), o.Date.Month()+3, 0, 0, 0, 0, 0, time.UTC)
		case SeriesCBGoldNet, SeriesFYFSGDA188S:
			end = time.Date(o.Date.Year(), 12, 31, 0, 0, 0, 0, time.UTC)
		case SeriesInterestRatio, SeriesFYOINT, SeriesFYFR, SeriesFiscalStress:
			end = fiscalEnd(o.Date.Year())
		}
	}
	switch id {
	case SeriesDTWEXBGS, SeriesDEXCHUS:
		// H.10 publishes the preceding week on Monday.
		return end.AddDate(0, 0, 7-(int(end.Weekday())+6)%7)
	case SeriesFEDFUNDS, SeriesPCEPILFE, SeriesCPIAUCSL, SeriesIPMAN, SeriesUNRATE, SeriesPCEYoY:
		return end.AddDate(0, 0, 45)
	case SeriesNFCI, SeriesWALCL:
		return end.AddDate(0, 0, 7)
	case SeriesGoldCOT:
		return CotFriday(end)
	case SeriesUSDReserveShare:
		return end.AddDate(0, 0, 92)
	case SeriesGFDEGDQ188S, SeriesGFDEBTN:
		return end.AddDate(0, 0, 75)
	case SeriesCBGoldNet, SeriesCBGoldQuarterly, SeriesInterestRatio, SeriesFYOINT, SeriesFYFR:
		return end.AddDate(0, 0, 45)
	case SeriesFYFSGDA188S:
		return end.AddDate(0, 0, 90)
	case SeriesFiscalStress:
		return end.AddDate(0, 0, 185)
	}
	return end
}

func ValueAvailableOnOrBefore(sorted []Observation, asOf time.Time, id string) (Observation, bool) {
	for i := len(sorted) - 1; i >= 0; i-- {
		if !availableDate(id, sorted[i]).After(asOf) {
			return sorted[i], true
		}
	}
	return Observation{}, false
}

func rollingGold(rows []Observation, asOf time.Time) (Observation, bool) {
	q := SanitizeObservations(rows)
	for i := len(q) - 1; i >= 3; i-- {
		t := q[i]
		sum := 0.
		valid := true
		for j := 0; j < 4; j++ {
			o := q[i-j]
			expected := time.Date(t.Date.Year(), t.Date.Month()+1-3*time.Month(j), 0, 0, 0, 0, 0, time.UTC)
			if !o.Date.Equal(expected) || availableDate(SeriesCBGoldQuarterly, o).After(asOf) {
				valid = false
				break
			}
			sum += o.Value
		}
		if valid {
			t.Value = RoundTo(sum, 2)
			return t, true
		}
	}
	return Observation{}, false
}
