package domain

import (
	"fmt"
	"math"
	"sort"
	"strings"
	"time"
)

const (
	ModelVersionV1   = "v1"
	GramsPerTroyOz   = 31.1035
	OuncesPerTonne   = 32150.747
	RollingWindow3Y  = 756
	MinRollingPoints = 20
)

type Range string

const (
	Range1Y  Range = "1y"
	Range3Y  Range = "3y"
	Range5Y  Range = "5y"
	Range10Y Range = "10y"
	RangeAll Range = "all"
)

type Observation struct {
	PeriodEnd, ReleaseDate, IngestedAt time.Time
	Date                               time.Time
	Value                              float64
}

type CotObservation struct {
	PeriodEnd, ReleaseDate, IngestedAt time.Time
	Date                               time.Time
	MMLong                             float64
	MMShort                            float64
	MMNet                              float64
	SwapLong                           float64
	SwapShort                          float64
	SwapNet                            float64
	OpenInterest                       float64
}

func (c CotObservation) MMNetRatioPct() *float64 {
	if !IsFinite(c.OpenInterest) || c.OpenInterest <= 0 || !IsFinite(c.MMNet) {
		return nil
	}
	v := RoundTo(c.MMNet/c.OpenInterest*100.0, 2)
	return &v
}

type SeriesMeta struct {
	SeriesID     string
	NameZh       string
	Section      string
	Unit         string
	Frequency    string
	Source       string
	GoldRelation string
	PlainNote    string
	DisplayOrder int
}

type SectionMeta struct {
	ID           string
	NameZh       string
	Description  string
	DisplayOrder int
}

type SyncState struct {
	SeriesID           string
	NameZh             string
	Section            string
	SectionNameZh      string
	Frequency          string
	Unit               string
	Source             string
	UsageTags          []string
	IsCore             bool
	Status             string
	Freshness          string
	LagDays            *int
	StaleThresholdDays int
	LastSyncedAt       *time.Time
	LastSuccessAt      *time.Time
	LastError          string
	RowCount           int
	LatestObsDate      *time.Time
}

type ChangePeriod struct {
	Window, LabelZh string
	Value           float64
	BaseDate        time.Time
}
type ChangeMetrics struct {
	Periods   []ChangePeriod
	Change5D  *float64
	Change20D *float64
	Change3M  *float64
	ChangeYoY *float64
}

type PercentilePoint struct {
	Window           string
	Percentile       float64
	ObservationCount int
}

type IndicatorSummary struct {
	Meta               SeriesMeta
	LatestDate         *time.Time
	LatestValue        *float64
	Changes            ChangeMetrics
	PercentileWindow   string
	PercentileValue    *float64
	PercentileObsCount int
	Percentile3Y       *float64
	Sparkline          []float64
}

type IndicatorDetail struct {
	Summary      IndicatorSummary
	Range        Range
	Percentiles  []PercentilePoint
	LastSyncedAt *time.Time
	SyncStatus   string
	Observations []Observation
}

type SectionWithIndicators struct {
	ScoreBasis string
	Kind       string
	Score      *float64
	Level      string
	Count      int
	Section    SectionMeta
	Indicators []IndicatorSummary
}

type TreasurySummary struct {
	FiscalStressAsOf, InterestRatioAsOf, DebtToGDPAsOf, DeficitToGDPAsOf *time.Time
	DeficitToGDPPct                                                      *float64
	TotalDebtTrillionUSD                                                 *float64
	DebtChangeYoYTrillion                                                *float64
	DebtToGDPPct                                                         *float64
	InterestToRevenuePct                                                 *float64
	FiscalStressScore                                                    *float64
	Yield10YNominalPct                                                   *float64
	Yield2YNominalPct                                                    *float64
	Spread10Y2YPct                                                       *float64
	Yield10YRealPct                                                      *float64
	Breakeven10YPct                                                      *float64
	TLTPrice                                                             *float64
	GoldImpactNote                                                       string
}

type TreasuryDashboard struct {
	AsOf               string
	Summary            TreasurySummary
	Cards              []IndicatorSummary
	DebtSeries         []Observation
	RealYieldSeries    []Observation
	NominalYieldSeries []Observation
}

type CotSummary struct {
	MMNetChange1W          *float64
	MMNetTonnes            float64
	MMNetRatioPercentile3Y *float64
	PercentileWindow       string
	PercentileValue        *float64
	PercentileObsCount     int
	CrowdingLevel          string
}

type CotDashboard struct {
	SeriesID string
	Range    Range
	Latest   *CotObservation
	Summary  *CotSummary
	Points   []CotObservation
}

type SyncStatusOverview struct {
	DegradedCount   int
	TotalSeries     int
	OKCount         int
	ErrorCount      int
	SkippedCount    int
	PendingCount    int
	FreshCount      int
	StaleCount      int
	Syncing         bool
	LastSyncedAt    *time.Time
	LastTriggeredAt *time.Time
	States          []SyncState
}

func NormalizeDate(t time.Time) time.Time {
	y, m, d := t.UTC().Date()
	return time.Date(y, m, d, 0, 0, 0, 0, time.UTC)
}

func ParseDate(s string) (time.Time, error) {
	s = strings.TrimSpace(s)
	if len(s) >= 10 {
		if t, err := time.Parse("2006-01-02", s[:10]); err == nil {
			return NormalizeDate(t), nil
		}
	}
	return time.Time{}, fmt.Errorf("invalid date %q", s)
}

func FormatDate(t time.Time) string {
	if t.IsZero() {
		return ""
	}
	return NormalizeDate(t).Format("2006-01-02")
}

func IsFinite(v float64) bool {
	return !math.IsNaN(v) && !math.IsInf(v, 0)
}

func RoundTo(v float64, decimals int) float64 {
	if !IsFinite(v) {
		return 0
	}
	pow := math.Pow(10, float64(decimals))
	return math.Round(v*pow) / pow
}

func ParseRange(raw string, defaultRange Range, allow10Y bool) (Range, bool) {
	v := strings.ToLower(strings.TrimSpace(raw))
	if v == "" {
		return defaultRange, true
	}
	switch Range(v) {
	case Range1Y, Range3Y, Range5Y, RangeAll:
		return Range(v), true
	case Range10Y:
		if allow10Y {
			return Range10Y, true
		}
		return "", false
	default:
		return "", false
	}
}

func RangeStartDate(latest time.Time, r Range) *time.Time {
	if latest.IsZero() || r == RangeAll {
		return nil
	}
	latest = NormalizeDate(latest)
	var start time.Time
	switch r {
	case Range1Y:
		start = latest.AddDate(-1, 0, 0)
	case Range3Y:
		start = latest.AddDate(-3, 0, 0)
	case Range5Y:
		start = latest.AddDate(-5, 0, 0)
	case Range10Y:
		start = latest.AddDate(-10, 0, 0)
	default:
		return nil
	}
	return &start
}

func FilterObservationsByRange(obs []Observation, r Range) []Observation {
	clean := SanitizeObservations(obs)
	if len(clean) == 0 || r == RangeAll {
		return clean
	}
	start := RangeStartDate(clean[len(clean)-1].Date, r)
	if start == nil {
		return clean
	}
	out := make([]Observation, 0, len(clean))
	for _, item := range clean {
		if item.Date.After(*start) {
			out = append(out, item)
		}
	}
	return out
}

func FilterCotByRange(obs []CotObservation, r Range) []CotObservation {
	clean := SanitizeCotObservations(obs)
	if len(clean) == 0 || r == RangeAll {
		return clean
	}
	start := RangeStartDate(clean[len(clean)-1].Date, r)
	if start == nil {
		return clean
	}
	out := make([]CotObservation, 0, len(clean))
	for _, item := range clean {
		if item.Date.After(*start) {
			out = append(out, item)
		}
	}
	return out
}

// SanitizeObservations drops non-finite values, normalizes dates, deduplicates by date (last wins), and sorts ascending.
func SanitizeObservations(in []Observation) []Observation {
	if len(in) == 0 {
		return []Observation{}
	}
	byDate := make(map[string]Observation, len(in))
	for _, o := range in {
		if o.Date.IsZero() || !IsFinite(o.Value) {
			continue
		}
		d := NormalizeDate(o.Date)
		o.Date = d
		byDate[d.Format("2006-01-02")] = o
	}
	out := make([]Observation, 0, len(byDate))
	for _, o := range byDate {
		out = append(out, o)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Date.Before(out[j].Date) })
	return out
}

func SanitizeCotObservations(in []CotObservation) []CotObservation {
	if len(in) == 0 {
		return []CotObservation{}
	}
	byDate := make(map[string]CotObservation, len(in))
	for _, o := range in {
		if o.Date.IsZero() ||
			!IsFinite(o.MMLong) || !IsFinite(o.MMShort) || !IsFinite(o.MMNet) ||
			!IsFinite(o.SwapLong) || !IsFinite(o.SwapShort) || !IsFinite(o.SwapNet) ||
			!IsFinite(o.OpenInterest) {
			continue
		}
		d := NormalizeDate(o.Date)
		o.Date = d
		byDate[d.Format("2006-01-02")] = o
	}
	out := make([]CotObservation, 0, len(byDate))
	for _, o := range byDate {
		out = append(out, o)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Date.Before(out[j].Date) })
	return out
}

func ValueOnOrBefore(sorted []Observation, target time.Time) (float64, bool) {
	if len(sorted) == 0 {
		return 0, false
	}
	target = NormalizeDate(target)
	idx := sort.Search(len(sorted), func(i int) bool {
		return sorted[i].Date.After(target)
	})
	if idx == 0 {
		return 0, false
	}
	return sorted[idx-1].Value, true
}

func CalculateChanges(obs []Observation, frequency string) ChangeMetrics {
	var c ChangeMetrics
	rows := SanitizeObservations(obs)
	if len(rows) < 2 {
		return c
	}
	last := rows[len(rows)-1]
	add := func(key, label string, base Observation, legacy **float64) {
		diff := RoundTo(last.Value-base.Value, 4)
		c.Periods = append(c.Periods, ChangePeriod{key, label, diff, base.Date})
		if legacy != nil {
			*legacy = &diff
		}
	}
	days := func(key, label string, n, limit int, legacy **float64) {
		target := last.Date.AddDate(0, 0, -n)
		i := sort.Search(len(rows), func(i int) bool { return rows[i].Date.After(target) })
		if i > 0 && !rows[i-1].Date.Before(last.Date.AddDate(0, 0, -limit)) {
			add(key, label, rows[i-1], legacy)
		}
	}
	// Match calendar periods, including February and fiscal year-end changes.
	period := func(key, label string, months int, legacy **float64) {
		index := func(t time.Time) int { return 12*t.Year() + int(t.Month()) - 1 }
		for i := len(rows) - 2; i >= 0; i-- {
			gap := index(last.Date) - index(rows[i].Date)
			if frequency == "annual" {
				gap = (last.Date.Year() - rows[i].Date.Year()) * 12
			}
			if gap == months {
				add(key, label, rows[i], legacy)
			}
			if gap >= months {
				return
			}
		}
	}
	switch frequency {
	case "weekly":
		days("1w", "较上周", 6, 9, nil)
		days("4w", "近4周", 27, 33, &c.Change20D)
	case "monthly":
		period("1m", "较上月", 1, nil)
	case "quarterly":
		period("1q", "较上季", 3, &c.Change3M)
	case "annual":
	default:
		days("5d", "近5日", 5, 14, &c.Change5D)
		days("20d", "近20日", 20, 35, &c.Change20D)
	}
	switch frequency {
	case "annual", "quarterly", "monthly":
		if frequency == "monthly" {
			period("3m", "近3月", 3, &c.Change3M)
		}
		period("yoy", "同比", 12, &c.ChangeYoY)
	default:
		days("3m", "近3月", 90, 120, &c.Change3M)
		days("yoy", "同比", 365, 400, &c.ChangeYoY)
	}
	return c
}

// MidrankPercentile computes the midrank percentile (0-100) of current inside window.
func MidrankPercentile(window []float64, current float64) float64 {
	if len(window) == 0 || !IsFinite(current) {
		return 50
	}
	below := 0
	equal := 0
	valid := 0
	for _, v := range window {
		if !IsFinite(v) {
			continue
		}
		valid++
		if v < current {
			below++
		} else if v == current {
			equal++
		}
	}
	if valid == 0 {
		return 50
	}
	pct := (float64(below) + 0.5*float64(equal)) / float64(valid) * 100.0
	if pct < 0 {
		return 0
	}
	if pct > 100 {
		return 100
	}
	return RoundTo(pct, 1)
}

func CalculatePercentiles(obs []Observation) []PercentilePoint {
	sorted := SanitizeObservations(obs)
	if len(sorted) == 0 {
		return []PercentilePoint{}
	}
	latest := sorted[len(sorted)-1]
	windows := []struct {
		label string
		rng   Range
	}{
		{"1y", Range1Y},
		{"3y", Range3Y},
		{"5y", Range5Y},
		{"10y", Range10Y},
		{"all", RangeAll},
	}
	out := make([]PercentilePoint, 0, len(windows))
	for _, w := range windows {
		slice := FilterObservationsByRange(sorted, w.rng)
		if len(slice) < 3 {
			continue
		}
		vals := make([]float64, 0, len(slice))
		for _, item := range slice {
			vals = append(vals, item.Value)
		}
		out = append(out, PercentilePoint{
			Window:           w.label,
			Percentile:       MidrankPercentile(vals, latest.Value),
			ObservationCount: len(vals),
		})
	}
	return out
}

func Percentile3Y(obs []Observation) *float64 {
	return preferredPercentile(SanitizeObservations(obs)).Percentile3Y
}

func preferredPercentile(sorted []Observation) IndicatorSummary {
	var result IndicatorSummary
	if len(sorted) < 6 {
		return result
	}
	last := sorted[len(sorted)-1]
	for _, r := range []Range{Range3Y, Range10Y, RangeAll} {
		rows := sorted
		if start := RangeStartDate(last.Date, r); start != nil {
			rows = sorted[sort.Search(len(sorted), func(i int) bool { return sorted[i].Date.After(*start) }):]
		}
		if len(rows) < 6 {
			continue
		}
		vals := make([]float64, len(rows))
		for i, o := range rows {
			vals[i] = o.Value
		}
		p := MidrankPercentile(vals, last.Value)
		result.PercentileWindow = string(r)
		result.PercentileObsCount = len(rows)
		result.PercentileValue = &p
		if r == Range3Y {
			result.Percentile3Y = &p
		}
		break
	}
	return result
}

func Sparkline(obs []Observation, maxPoints int) []float64 {
	sorted := SanitizeObservations(obs)
	if len(sorted) == 0 || maxPoints <= 0 {
		return []float64{}
	}
	start := 0
	if len(sorted) > maxPoints {
		start = len(sorted) - maxPoints
	}
	out := make([]float64, 0, len(sorted)-start)
	for _, item := range sorted[start:] {
		out = append(out, RoundTo(item.Value, 4))
	}
	return out
}

// comexGoldContractTonnes 是 COMEX 标准黄金期货 1 手（100 金衡盎司）对应的公吨数。
const comexGoldContractTonnes = 100.0 * 31.1034768 / 1_000_000.0

// CotCrowdingLevel 根据管理基金净多占比历史分位（0-100）划分客观拥挤度档位。
func CotCrowdingLevel(percentile float64) string {
	switch {
	case percentile < 20:
		return "low"
	case percentile < 65:
		return "neutral"
	case percentile < 80:
		return "elevated"
	default:
		return "extreme"
	}
}

// BuildCotSummary 基于完整按日期升序清洗后的 COT 序列计算最新一期周度变化、折合吨数、
// 历史分位（与全站宏观指标同口径：左开右闭 3 年窗优先，至少 6 期）及拥挤度分档。
func BuildCotSummary(obs []CotObservation) *CotSummary {
	clean := SanitizeCotObservations(obs)
	if len(clean) == 0 {
		return nil
	}
	latest := clean[len(clean)-1]
	summary := &CotSummary{
		MMNetTonnes: RoundTo(latest.MMNet*comexGoldContractTonnes, 1),
	}
	if len(clean) >= 2 {
		prev := clean[len(clean)-2]
		diff := RoundTo(latest.MMNet-prev.MMNet, 1)
		summary.MMNetChange1W = &diff
	}
	ratioSeries := make([]Observation, 0, len(clean))
	for _, c := range clean {
		if c.OpenInterest > 0 {
			ratio := c.MMNet / c.OpenInterest * 100.0
			if IsFinite(ratio) {
				ratioSeries = append(ratioSeries, Observation{Date: c.Date, Value: ratio})
			}
		}
	}
	pct := preferredPercentile(ratioSeries)
	summary.MMNetRatioPercentile3Y = pct.Percentile3Y
	summary.PercentileWindow = pct.PercentileWindow
	summary.PercentileValue = pct.PercentileValue
	summary.PercentileObsCount = pct.PercentileObsCount
	if pct.PercentileValue != nil {
		summary.CrowdingLevel = CotCrowdingLevel(*pct.PercentileValue)
	}
	return summary
}

func BuildIndicatorSummary(meta SeriesMeta, obs []Observation) IndicatorSummary {
	sorted := SanitizeObservations(obs)
	summary := preferredPercentile(sorted)
	summary.Meta = meta
	summary.Sparkline = Sparkline(sorted, 30)
	if len(sorted) == 0 {
		return summary
	}
	latest := sorted[len(sorted)-1]
	d := latest.Date
	v := RoundTo(latest.Value, 4)
	summary.LatestDate = &d
	summary.LatestValue = &v
	summary.Changes = CalculateChanges(sorted, meta.Frequency)

	return summary
}
