package application

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"gitee.com/oryjk/sumly/sumly_go/internal/macro/domain"
	"gitee.com/oryjk/sumly/sumly_go/internal/macro/ports"
	sharederror "gitee.com/oryjk/sumly/sumly_go/internal/shared/domain"
)

type memMacroStore struct {
	series map[string]domain.SeriesMeta
	obs    map[string][]domain.Observation
	cot    map[string][]domain.CotObservation
	temp   []domain.TemperatureDailyPoint
	states map[string]domain.SyncState
	sge    []domain.Observation
}

func newMemMacroStore() *memMacroStore {
	return &memMacroStore{
		series: map[string]domain.SeriesMeta{},
		obs:    map[string][]domain.Observation{},
		cot:    map[string][]domain.CotObservation{},
		states: map[string]domain.SyncState{},
	}
}

var _ ports.MacroReadStore = (*memMacroStore)(nil)
var _ ports.MacroWriteStore = (*memMacroStore)(nil)

func (m *memMacroStore) SeedSeries(_ context.Context, catalog []domain.SeriesMeta) error {
	for _, s := range catalog {
		m.series[s.SeriesID] = s
	}
	return nil
}

func (m *memMacroStore) UpsertObservations(_ context.Context, seriesID string, observations []domain.Observation) error {
	m.obs[seriesID] = domain.SanitizeObservations(append(m.obs[seriesID], observations...))
	return nil
}

func (m *memMacroStore) SeedObservationsIfMissing(_ context.Context, seriesID string, observations []domain.Observation) error {
	existing := domain.SanitizeObservations(m.obs[seriesID])
	seen := make(map[string]struct{}, len(existing))
	for _, o := range existing {
		seen[domain.FormatDate(o.Date)] = struct{}{}
	}
	merged := append([]domain.Observation(nil), existing...)
	for _, o := range domain.SanitizeObservations(observations) {
		if _, ok := seen[domain.FormatDate(o.Date)]; !ok {
			merged = append(merged, o)
		}
	}
	m.obs[seriesID] = domain.SanitizeObservations(merged)
	return nil
}

func (m *memMacroStore) PruneObservationsSince(_ context.Context, seriesID string, since time.Time, keepDates []time.Time) error {
	if len(keepDates) == 0 {
		return nil
	}
	keep := make(map[string]struct{}, len(keepDates))
	for _, dt := range keepDates {
		if !dt.IsZero() {
			keep[domain.FormatDate(dt)] = struct{}{}
		}
	}
	if len(keep) == 0 {
		return nil
	}
	sinceNorm := domain.NormalizeDate(since)
	kept := make([]domain.Observation, 0, len(m.obs[seriesID]))
	for _, o := range m.obs[seriesID] {
		d := domain.NormalizeDate(o.Date)
		if !d.Before(sinceNorm) {
			if _, ok := keep[domain.FormatDate(d)]; !ok {
				continue
			}
		}
		kept = append(kept, o)
	}
	m.obs[seriesID] = kept
	return nil
}

func (m *memMacroStore) UpsertCotObservations(_ context.Context, seriesID string, observations []domain.CotObservation) error {
	m.cot[seriesID] = domain.SanitizeCotObservations(append(m.cot[seriesID], observations...))
	return nil
}

func (m *memMacroStore) UpsertTemperatureDaily(_ context.Context, _ string, points []domain.TemperatureDailyPoint) error {
	m.temp = append([]domain.TemperatureDailyPoint(nil), points...)
	return nil
}

func (m *memMacroStore) UpsertSyncState(_ context.Context, state domain.SyncState) error {
	m.states[state.SeriesID] = state
	return nil
}

func (m *memMacroStore) ListSeries(_ context.Context, section string) ([]domain.SeriesMeta, error) {
	out := make([]domain.SeriesMeta, 0, len(m.series))
	for _, s := range domain.Catalog() {
		if stored, ok := m.series[s.SeriesID]; ok {
			if section == "" || stored.Section == section {
				out = append(out, stored)
			}
		}
	}
	return out, nil
}

func (m *memMacroStore) GetSeries(_ context.Context, seriesID string) (domain.SeriesMeta, bool, error) {
	s, ok := m.series[seriesID]
	return s, ok, nil
}

func (m *memMacroStore) LoadObservations(_ context.Context, seriesID string) ([]domain.Observation, error) {
	return m.obs[seriesID], nil
}

func (m *memMacroStore) LoadObservationsBySeries(_ context.Context, seriesIDs []string) (map[string][]domain.Observation, error) {
	out := make(map[string][]domain.Observation, len(seriesIDs))
	for _, id := range seriesIDs {
		out[id] = m.obs[id]
	}
	return out, nil
}

func (m *memMacroStore) LoadCotObservations(_ context.Context, seriesID string) ([]domain.CotObservation, error) {
	return m.cot[seriesID], nil
}

func (m *memMacroStore) LoadTemperatureHistory(_ context.Context, _ string) ([]domain.TemperatureDailyPoint, error) {
	return m.temp, nil
}

func (m *memMacroStore) GetLatestTemperature(_ context.Context, _ string) (domain.TemperatureDailyPoint, bool, error) {
	if len(m.temp) == 0 {
		return domain.TemperatureDailyPoint{}, false, nil
	}
	return m.temp[len(m.temp)-1], true, nil
}

func (m *memMacroStore) ListSyncStates(_ context.Context) ([]domain.SyncState, error) {
	out := make([]domain.SyncState, 0, len(m.states))
	for _, st := range m.states {
		out = append(out, st)
	}
	return out, nil
}

func (m *memMacroStore) GetSyncState(_ context.Context, seriesID string) (domain.SyncState, bool, error) {
	st, ok := m.states[seriesID]
	return st, ok, nil
}

func (m *memMacroStore) LoadSGEAU9999Daily(_ context.Context) ([]domain.Observation, error) {
	return m.sge, nil
}

type stubTreasury struct {
	obs []domain.Observation
}

func (s stubTreasury) FetchUSDebtDaily(context.Context) ([]domain.Observation, error) {
	return s.obs, nil
}

type stubFRED struct {
	configured bool
	data       map[string][]domain.Observation
}

func (s stubFRED) Configured() bool { return s.configured }

func (s stubFRED) FetchSeries(_ context.Context, id string) ([]domain.Observation, error) {
	return s.data[id], nil
}

type stubYahoo struct {
	data map[string][]domain.Observation
}

func (s stubYahoo) FetchTicker(_ context.Context, ticker string) ([]domain.Observation, error) {
	return s.data[ticker], nil
}

type stubSPDR struct {
	err error
}

func (s stubSPDR) FetchGLDTonnes(context.Context) ([]domain.Observation, error) {
	return nil, s.err
}

type stubCFTC struct {
	obs []domain.CotObservation
}

func (s stubCFTC) FetchGoldCot(context.Context) ([]domain.CotObservation, error) {
	return s.obs, nil
}

func TestSyncAllSkipsUnconfiguredFREDAndPreservesGLDOnSPDRError(t *testing.T) {
	store := newMemMacroStore()
	ctx := context.Background()

	// Pre-populate existing GLD tonnes in DB so we verify SPDR failure preserves them and does NOT overwrite with price.
	d0 := time.Date(2025, 1, 1, 0, 0, 0, 0, time.UTC)
	_ = store.UpsertObservations(ctx, domain.SeriesGLD, []domain.Observation{{Date: d0, Value: 900.5}})

	gold := make([]domain.Observation, 0, 40)
	silver := make([]domain.Observation, 0, 40)
	gldPrice := make([]domain.Observation, 0, 40)
	for i := 0; i < 40; i++ {
		dt := d0.AddDate(0, 0, i)
		gold = append(gold, domain.Observation{Date: dt, Value: 2600 + float64(i)*5})
		silver = append(silver, domain.Observation{Date: dt, Value: 30 + float64(i)*0.1})
		gldPrice = append(gldPrice, domain.Observation{Date: dt, Value: 240 + float64(i)*0.5})
	}

	syncer := NewMacroSyncer(store, store, SyncSources{
		Treasury: stubTreasury{obs: []domain.Observation{{Date: d0, Value: 36.2}}},
		FRED:     stubFRED{configured: false},
		Yahoo: stubYahoo{data: map[string][]domain.Observation{
			"GC=F": gold,
			"SI=F": silver,
			"GLD":  gldPrice,
		}},
		SPDR: stubSPDR{err: errors.New("spdr 503")},
		CFTC: stubCFTC{obs: []domain.CotObservation{
			{Date: d0, MMLong: 200000, MMShort: 50000, MMNet: 150000, OpenInterest: 500000},
		}},
	})
	syncer.SyncAll(ctx)

	// FRED should be skipped, not error
	if st := store.states[domain.SeriesDFII10]; st.Status != "skipped" {
		t.Fatalf("expected DFII10 status=skipped, got %+v", st)
	}
	// SPDR failed: status=error and GLD tonnes still 900.5 (never polluted with GLD price ~240)
	if st := store.states[domain.SeriesGLD]; st.Status != "error" {
		t.Fatalf("expected GLD status=error, got %+v", st)
	}
	if len(store.obs[domain.SeriesGLD]) != 1 || store.obs[domain.SeriesGLD][0].Value != 900.5 {
		t.Fatalf("GLD tonnes should remain untouched on SPDR error, got %+v", store.obs[domain.SeriesGLD])
	}
	// CFTC mm_net mirrored to macro_observations
	if len(store.obs[domain.SeriesGoldCOT]) != 1 || store.obs[domain.SeriesGoldCOT][0].Value != 150000 {
		t.Fatalf("expected GOLD_COT mm_net mirrored, got %+v", store.obs[domain.SeriesGoldCOT])
	}
	// Derived GOLD_SILVER_RATIO computed
	if len(store.obs[domain.SeriesGoldSilverRatio]) != 40 {
		t.Fatalf("expected 40 GOLD_SILVER_RATIO points, got %d", len(store.obs[domain.SeriesGoldSilverRatio]))
	}
	// Temperature computed & stored
	query := NewMacroQuery(store)
	snap, err := query.GetTemperature(ctx)
	if err != nil {
		t.Fatalf("GetTemperature failed: %v", err)
	}
	if snap.AsOf == "" || !snap.Degraded {
		t.Fatalf("expected computed degraded snapshot, got %+v", snap)
	}
}

func TestMacroQueryColdStartAndValidation(t *testing.T) {
	store := newMemMacroStore()
	query := NewMacroQuery(store)
	ctx := context.Background()

	snap, err := query.GetTemperature(ctx)
	if err != nil || !snap.Degraded || snap.AsOf != "" {
		t.Fatalf("unexpected cold start temperature: snap=%+v err=%v", snap, err)
	}
	sections, err := query.ListIndicators(ctx, "", "")
	if err != nil || len(sections) != 6 {
		t.Fatalf("expected 6 sections on cold start, got len=%d err=%v", len(sections), err)
	}
	if _, err := query.ListIndicators(ctx, "invalid_section", ""); err == nil {
		t.Fatalf("expected validation error for invalid section")
	}
	if _, err := query.GetIndicatorDetail(ctx, "UNKNOWN_SERIES", "5y"); err == nil {
		t.Fatalf("expected not found error for unknown series")
	}
	brief, err := query.GetStrategyBrief(ctx, "测试公众号")
	if err != nil {
		t.Fatalf("GetStrategyBrief failed on cold start: %v", err)
	}
	if !brief.Degraded || brief.OfficialAccountReply == "" || brief.CommunityBrief == "" {
		t.Fatalf("unexpected cold start strategy brief: %+v", brief)
	}
}

func TestFallbackAndFX(t *testing.T) {
	m := newMemMacroStore()
	s := NewMacroSyncer(m, m, SyncSources{})
	ctx := t.Context()
	day := time.Date(2025, 1, 1, 0, 0, 0, 0, time.UTC)
	rows := []domain.Observation{{Date: day, Value: 56}}
	s.saveSeriesOutcome(ctx, domain.SeriesUSDReserveShare, domain.SourceIMF, rows, errors.New("503"))
	st := m.states[domain.SeriesUSDReserveShare]
	if st.Status != "degraded" || st.LastError != "503" || len(m.obs[st.SeriesID]) != 1 {
		t.Fatal(st)
	}
	overview, err := NewMacroQuery(m).GetSyncStatus(ctx)
	if err != nil || overview.DegradedCount != 1 || overview.PendingCount != overview.TotalSeries-1 {
		t.Fatal(overview, err)
	}
	got := supplementFX(rows, []domain.Observation{{Date: day, Value: 1}, {Date: day.AddDate(0, 0, 1), Value: 7}})
	if len(got) != 2 || got[0].Value != 56 || got[1].Value != 7 {
		t.Fatal(got)
	}
	m.obs[domain.SeriesFYFSGDA188S] = []domain.Observation{{Date: day, Value: -5.752}}
	dash, e := NewMacroQuery(m).GetTreasuryDashboard(ctx, "")
	if e != nil || *dash.Summary.DeficitToGDPPct != -5.75 || *dash.Summary.DeficitToGDPAsOf != day {
		t.Fatal(dash, e)
	}
}

type failBitcoinSource struct {
	called bool
}

func (f *failBitcoinSource) FetchBTCPrice(context.Context) ([]domain.Observation, error) {
	f.called = true
	return nil, errors.New("blockchain.com must not be called")
}

func (f *failBitcoinSource) FetchBTCMarketCap(context.Context) ([]domain.Observation, error) {
	f.called = true
	return nil, errors.New("blockchain.com must not be called")
}

type stubSeedCSV struct {
	data map[string][]domain.Observation
}

func (s stubSeedCSV) LoadSeries(seriesID string) ([]domain.Observation, error) {
	obs, ok := s.data[seriesID]
	if !ok {
		return nil, errors.New("missing seed csv")
	}
	return obs, nil
}

func TestSyncAllBTCYahooDerivedAndPruneHolidayBars(t *testing.T) {
	store := newMemMacroStore()
	ctx := context.Background()
	now := time.Date(2026, 4, 15, 12, 0, 0, 0, time.UTC)

	// Pre-populate: 1) old valid bar (>60d ago) must survive prune;
	// 2) holiday dirty bar within 60d not returned by Yahoo must be pruned.
	oldDate := time.Date(2025, 12, 1, 0, 0, 0, 0, time.UTC)
	dirtyHoliday := time.Date(2026, 4, 3, 0, 0, 0, 0, time.UTC)
	validDate := time.Date(2026, 4, 14, 0, 0, 0, 0, time.UTC)
	_ = store.UpsertObservations(ctx, domain.SeriesGoldUSD, []domain.Observation{
		{Date: oldDate, Value: 2700},
		{Date: dirtyHoliday, Value: 9999},
		{Date: validDate, Value: 2900},
	})

	btcFail := &failBitcoinSource{}
	syncer := NewMacroSyncer(store, store, SyncSources{
		Bitcoin: btcFail,
		Yahoo: stubYahoo{data: map[string][]domain.Observation{
			"GC=F":    {{Date: validDate, Value: 2950}},
			"BTC-USD": {{Date: time.Date(2024, 4, 20, 0, 0, 0, 0, time.UTC), Value: 100000}, {Date: validDate, Value: 90000}},
		}},
	})
	syncer.now = func() time.Time { return now }
	syncer.SyncAll(ctx)

	if btcFail.called {
		t.Fatalf("SyncAll must not call BitcoinSource after switching BTC to Yahoo + Derived")
	}

	// Verify holiday dirty bar pruned while >60d history preserved and valid bar updated.
	goldObs := store.obs[domain.SeriesGoldUSD]
	if len(goldObs) != 2 {
		t.Fatalf("expected 2 gold observations after prune, got %+v", goldObs)
	}
	if domain.FormatDate(goldObs[0].Date) != "2025-12-01" || domain.FormatDate(goldObs[1].Date) != "2026-04-14" || goldObs[1].Value != 2950 {
		t.Fatalf("unexpected gold observations after prune: %+v", goldObs)
	}

	// Verify BTC_USD saved from Yahoo and BTC_MCAP derived accurately.
	if len(store.obs[domain.SeriesBTCUSD]) != 2 {
		t.Fatalf("expected 2 BTC_USD points, got %+v", store.obs[domain.SeriesBTCUSD])
	}
	mcap := store.obs[domain.SeriesBTCMCap]
	if len(mcap) != 2 || mcap[0].Value != 1968.75 {
		t.Fatalf("unexpected derived BTC_MCAP: %+v", mcap)
	}
	if st := store.states[domain.SeriesBTCMCap]; st.Source != domain.SourceDerived || st.Status != "ok" {
		t.Fatalf("unexpected BTC_MCAP sync state: %+v", st)
	}
}

func TestRecordSuccessStalenessDetection(t *testing.T) {
	ctx := context.Background()
	now := time.Date(2026, 4, 13, 10, 0, 0, 0, time.UTC) // Monday

	t.Run("daily weekend gap <= 3 days stays ok", func(t *testing.T) {
		store := newMemMacroStore()
		syncer := NewMacroSyncer(store, store, SyncSources{})
		syncer.now = func() time.Time { return now }
		friday := time.Date(2026, 4, 10, 0, 0, 0, 0, time.UTC)
		syncer.recordSuccess(ctx, domain.SeriesDFII10, domain.SourceFRED, []domain.Observation{{Date: friday, Value: 2.0}})
		st := store.states[domain.SeriesDFII10]
		if st.Status != "ok" || st.LastError != "" || st.LastSuccessAt == nil || st.RowCount != 1 {
			t.Fatalf("expected ok state for weekend gap, got %+v", st)
		}
	})

	t.Run("daily stale > 5 days marked degraded while preserving success metadata", func(t *testing.T) {
		store := newMemMacroStore()
		syncer := NewMacroSyncer(store, store, SyncSources{})
		syncer.now = func() time.Time { return now }
		staleDay := time.Date(2026, 4, 7, 0, 0, 0, 0, time.UTC) // 6 days + 10h old
		syncer.recordSuccess(ctx, domain.SeriesDFII10, domain.SourceFRED, []domain.Observation{{Date: staleDay, Value: 2.0}})
		st := store.states[domain.SeriesDFII10]
		if st.Status != "degraded" {
			t.Fatalf("expected degraded for 6-day stale daily series, got %+v", st)
		}
		if st.LastError != "stale daily observation: latest 2026-04-07" {
			t.Fatalf("unexpected last_error: %q", st.LastError)
		}
		if st.LastSuccessAt == nil || st.RowCount != 1 || st.LatestObsDate == nil || domain.FormatDate(*st.LatestObsDate) != "2026-04-07" {
			t.Fatalf("expected LastSuccessAt/RowCount/LatestObsDate preserved, got %+v", st)
		}
	})

	t.Run("weekly within 16 days ok, beyond 16 days degraded", func(t *testing.T) {
		store := newMemMacroStore()
		syncer := NewMacroSyncer(store, store, SyncSources{})
		syncer.now = func() time.Time { return now }

		freshWeek := time.Date(2026, 4, 3, 0, 0, 0, 0, time.UTC) // 10 days old
		syncer.recordSuccess(ctx, domain.SeriesWALCL, domain.SourceFRED, []domain.Observation{{Date: freshWeek, Value: 7000}})
		if st := store.states[domain.SeriesWALCL]; st.Status != "ok" {
			t.Fatalf("expected ok for 10-day weekly series, got %+v", st)
		}

		staleWeek := time.Date(2026, 3, 27, 0, 0, 0, 0, time.UTC) // 17 days old
		syncer.recordSuccess(ctx, domain.SeriesWALCL, domain.SourceFRED, []domain.Observation{{Date: staleWeek, Value: 7000}})
		st := store.states[domain.SeriesWALCL]
		if st.Status != "degraded" || st.LastError != "stale weekly observation: latest 2026-03-27" {
			t.Fatalf("expected degraded for 17-day stale weekly series, got %+v", st)
		}
	})
}

func TestCBGoldDBFirstSeedDoesNotOverwriteAndStaleAlert(t *testing.T) {
	store := newMemMacroStore()
	ctx := context.Background()

	// Pre-populate manual override for 2025-12-31 in both annual and quarterly series.
	q4 := time.Date(2025, 12, 31, 0, 0, 0, 0, time.UTC)
	q3 := time.Date(2025, 9, 30, 0, 0, 0, 0, time.UTC)
	_ = store.UpsertObservations(ctx, domain.SeriesCBGoldNet, []domain.Observation{{Date: q4, Value: 999.9}})
	_ = store.UpsertObservations(ctx, domain.SeriesCBGoldQuarterly, []domain.Observation{{Date: q4, Value: 333.3}})

	var alertKey, alertTitle, alertBody string
	alertCalls := 0
	syncer := NewMacroSyncer(store, store, SyncSources{
		SeedCSV: stubSeedCSV{data: map[string][]domain.Observation{
			domain.SeriesCBGoldNet:       {{Date: time.Date(2024, 12, 31, 0, 0, 0, 0, time.UTC), Value: 1092.4}, {Date: q4, Value: 863.3}},
			domain.SeriesCBGoldQuarterly: {{Date: q3, Value: 218}, {Date: q4, Value: 230.3}},
		}},
		AlertFunc: func(_ context.Context, key, title, body string) {
			alertCalls++
			alertKey, alertTitle, alertBody = key, title, body
		},
	})

	// 1. Fresh date (<= 135 days after 2025-12-31): no alert.
	syncer.now = func() time.Time { return time.Date(2026, 4, 1, 0, 0, 0, 0, time.UTC) }
	if err := syncer.Seed(ctx); err != nil {
		t.Fatalf("Seed failed: %v", err)
	}
	syncer.SyncAll(ctx)

	if alertCalls != 0 {
		t.Fatalf("expected 0 alerts when CB_GOLD_NET_QUARTERLY is fresh, got %d", alertCalls)
	}
	// Manual overrides preserved while missing historical CSV dates were backfilled.
	annual := store.obs[domain.SeriesCBGoldNet]
	if len(annual) != 2 || annual[0].Value != 1092.4 || annual[1].Value != 999.9 {
		t.Fatalf("expected manual CB_GOLD_NET preserved and missing date seeded, got %+v", annual)
	}
	quarterly := store.obs[domain.SeriesCBGoldQuarterly]
	if len(quarterly) != 2 || quarterly[0].Value != 218 || quarterly[1].Value != 333.3 {
		t.Fatalf("expected manual CB_GOLD_NET_QUARTERLY preserved and missing date seeded, got %+v", quarterly)
	}

	// 2. Stale date (> 135 days after 2025-12-31): alert fires with key macro_cb_gold_stale.
	syncer.now = func() time.Time { return time.Date(2026, 6, 1, 0, 0, 0, 0, time.UTC) }
	syncer.SyncAll(ctx)
	if alertCalls != 1 || alertKey != "macro_cb_gold_stale" || alertTitle == "" || !strings.Contains(alertBody, "2025-12-31") {
		t.Fatalf("expected stale CB gold alert, got calls=%d key=%q title=%q body=%q", alertCalls, alertKey, alertTitle, alertBody)
	}
}

type memManualStore struct {
	store *memMacroStore
	logs  []struct {
		actor      ports.AdminActor
		action     string
		targetType string
		note       string
	}
}

func (m *memManualStore) UpsertManualObservation(_ context.Context, meta domain.SeriesMeta, obs domain.Observation, actor ports.AdminActor, action, targetType, note string) error {
	m.store.series[meta.SeriesID] = meta
	m.store.obs[meta.SeriesID] = domain.SanitizeObservations(append(m.store.obs[meta.SeriesID], obs))
	m.logs = append(m.logs, struct {
		actor      ports.AdminActor
		action     string
		targetType string
		note       string
	}{actor: actor, action: action, targetType: targetType, note: note})
	return nil
}

func (m *memManualStore) DeleteManualObservation(_ context.Context, seriesID string, obsDate time.Time, actor ports.AdminActor, action, targetType, note string) error {
	target := domain.FormatDate(obsDate)
	found := false
	kept := make([]domain.Observation, 0, len(m.store.obs[seriesID]))
	for _, o := range m.store.obs[seriesID] {
		if domain.FormatDate(o.Date) == target {
			found = true
			continue
		}
		kept = append(kept, o)
	}
	if !found {
		return sharederror.New(sharederror.KindNotFound, "observation not found")
	}
	m.store.obs[seriesID] = kept
	m.logs = append(m.logs, struct {
		actor      ports.AdminActor
		action     string
		targetType string
		note       string
	}{actor: actor, action: action, targetType: targetType, note: note})
	return nil
}

func TestMacroAdminServiceCRUDAndValidation(t *testing.T) {
	ctx := context.Background()
	mem := newMemMacroStore()
	manualStore := &memManualStore{store: mem}
	recomputeCalls := 0
	svc := NewMacroAdminService(mem, manualStore, func(context.Context) { recomputeCalls++ })
	svc.now = func() time.Time { return time.Date(2026, 6, 1, 0, 0, 0, 0, time.UTC) }
	actor := ports.AdminActor{AdminUserID: 7, Username: "ops-admin"}

	// Seed two quarterly rows + one stale annual row.
	_ = mem.UpsertObservations(ctx, domain.SeriesCBGoldQuarterly, []domain.Observation{
		{Date: time.Date(2025, 9, 30, 0, 0, 0, 0, time.UTC), Value: 218},
		{Date: time.Date(2025, 12, 31, 0, 0, 0, 0, time.UTC), Value: 230.3},
	})
	_ = mem.UpsertObservations(ctx, domain.SeriesCBGoldNet, []domain.Observation{
		{Date: time.Date(2024, 12, 31, 0, 0, 0, 0, time.UTC), Value: 1092.4},
	})

	list, err := svc.ListManualSeries(ctx)
	if err != nil || len(list) != 2 {
		t.Fatalf("ListManualSeries unexpected: len=%d err=%v", len(list), err)
	}
	// Quarterly: 2025-12-31 to 2026-06-01 is 152 days > 135 => stale=true, obs descending.
	if list[0].SeriesID != domain.SeriesCBGoldQuarterly || !list[0].Stale || len(list[0].Observations) != 2 || domain.FormatDate(list[0].Observations[0].ObsDate) != "2025-12-31" {
		t.Fatalf("unexpected quarterly series view: %+v", list[0])
	}
	// Annual: 2024-12-31 to 2026-06-01 is 517 days > 420 => stale=true.
	if list[1].SeriesID != domain.SeriesCBGoldNet || !list[1].Stale {
		t.Fatalf("unexpected annual series view: %+v", list[1])
	}

	// Validation rejections.
	badCmds := []UpsertManualObservationCommand{
		{SeriesID: domain.SeriesDFII10, ObsDate: "2026-03-31", Value: 200, Note: "not whitelisted"},
		{SeriesID: domain.SeriesCBGoldQuarterly, ObsDate: "2026-03-31extra", Value: 200, Note: "bad date"},
		{SeriesID: domain.SeriesCBGoldQuarterly, ObsDate: "2026-03-31", ReleaseDate: "2026-03-30", Value: 200, Note: "release before obs"},
		{SeriesID: domain.SeriesCBGoldQuarterly, ObsDate: "2026-03-31", Value: 5000.1, Note: "out of range"},
		{SeriesID: domain.SeriesCBGoldQuarterly, ObsDate: "2026-03-31", Value: -5000.1, Note: "out of range"},
		{SeriesID: domain.SeriesCBGoldQuarterly, ObsDate: "2026-03-31", Value: 200, Note: "   "},
		{SeriesID: domain.SeriesCBGoldQuarterly, ObsDate: "2026-03-31", Value: 200, Note: strings.Repeat("备", 201)},
	}
	for i, cmd := range badCmds {
		if _, err := svc.UpsertManualObservation(ctx, actor, cmd); !errors.Is(err, sharederror.ErrValidation) {
			t.Errorf("case %d: expected validation error, got %v", i, err)
		}
	}

	// Valid upsert.
	res, err := svc.UpsertManualObservation(ctx, actor, UpsertManualObservationCommand{
		SeriesID:    domain.SeriesCBGoldQuarterly,
		ObsDate:     "2026-03-31",
		ReleaseDate: "2026-04-30",
		Value:       245.5,
		Note:        "WGC 2026 Q1 报告更新",
	})
	if err != nil {
		t.Fatalf("UpsertManualObservation failed: %v", err)
	}
	if !res.Recomputed || recomputeCalls != 1 || domain.FormatDate(res.PeriodEnd) != "2026-03-31" || domain.FormatDate(res.ReleaseDate) != "2026-04-30" {
		t.Fatalf("unexpected upsert result: %+v recomputeCalls=%d", res, recomputeCalls)
	}
	if len(manualStore.logs) != 1 || manualStore.logs[0].action != ActionManualObservationUpsert || manualStore.logs[0].targetType != TargetTypeMacroSeries {
		t.Fatalf("unexpected audit log: %+v", manualStore.logs)
	}

	// After adding 2026-03-31, quarterly is no longer stale on 2026-06-01 (62 days <= 135).
	list, err = svc.ListManualSeries(ctx)
	if err != nil || list[0].Stale {
		t.Fatalf("expected quarterly fresh after upsert, got %+v err=%v", list[0], err)
	}

	// Delete missing -> NotFound.
	if _, err := svc.DeleteManualObservation(ctx, actor, DeleteManualObservationCommand{
		SeriesID: domain.SeriesCBGoldQuarterly,
		ObsDate:  "2020-03-31",
		Note:     "clean up",
	}); !errors.Is(err, sharederror.ErrNotFound) {
		t.Fatalf("expected NotFound when deleting missing obs, got %v", err)
	}

	// Delete existing -> OK & recompute.
	delRes, err := svc.DeleteManualObservation(ctx, actor, DeleteManualObservationCommand{
		SeriesID: domain.SeriesCBGoldQuarterly,
		ObsDate:  "2026-03-31",
		Note:     "撤回误录数据",
	})
	if err != nil || !delRes.Deleted || !delRes.Recomputed || recomputeCalls != 2 {
		t.Fatalf("unexpected delete result: %+v err=%v recomputeCalls=%d", delRes, err, recomputeCalls)
	}
	if len(manualStore.logs) != 2 || manualStore.logs[1].action != ActionManualObservationDelete {
		t.Fatalf("unexpected delete audit log: %+v", manualStore.logs)
	}
}
