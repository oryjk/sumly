package postgres

import (
	"context"
	"testing"
	"time"

	"gitee.com/oryjk/sumly/sumly_go/internal/macro/domain"
	"gitee.com/oryjk/sumly/sumly_go/internal/macro/ports"
	"gitee.com/oryjk/sumly/sumly_go/internal/testsupport"
)

func TestMacroPostgresRoundtrip(t *testing.T) {
	pool := testsupport.OpenTestPostgres(t)
	ctx := context.Background()
	writer := NewWriter(pool)
	reader := NewReader(pool)

	if err := writer.SeedSeries(ctx, domain.Catalog()); err != nil {
		t.Fatalf("SeedSeries failed: %v", err)
	}
	series, err := reader.ListSeries(ctx, "")
	if err != nil {
		t.Fatalf("ListSeries failed: %v", err)
	}
	if len(series) != len(domain.Catalog()) {
		t.Fatalf("expected %d series, got %d", len(domain.Catalog()), len(series))
	}

	d1 := time.Date(2026, 1, 2, 0, 0, 0, 0, time.UTC)
	d2 := time.Date(2026, 1, 3, 0, 0, 0, 0, time.UTC)
	if err := writer.UpsertObservations(ctx, domain.SeriesUSDebtDaily, []domain.Observation{
		{Date: d1, Value: 36.2146},
		{Date: d2, Value: 36.2250},
	}); err != nil {
		t.Fatalf("UpsertObservations failed: %v", err)
	}
	obs, err := reader.LoadObservations(ctx, domain.SeriesUSDebtDaily)
	if err != nil || len(obs) != 2 || obs[0].Value != 36.2146 {
		t.Fatalf("LoadObservations unexpected: obs=%+v err=%v", obs, err)
	}

	first := obs[0].IngestedAt
	if first.IsZero() {
		t.Fatal("missing first ingestion time")
	}
	if err := writer.UpsertObservations(ctx, domain.SeriesUSDebtDaily, []domain.Observation{{Date: d1, Value: 36.2146, PeriodEnd: d1, ReleaseDate: d2}}); err != nil {
		t.Fatal(err)
	}
	obs, err = reader.LoadObservations(ctx, domain.SeriesUSDebtDaily)
	if err != nil || !first.Equal(obs[0].IngestedAt) || !obs[0].ReleaseDate.Equal(d2) || !obs[0].PeriodEnd.Equal(d1) {
		t.Fatal(obs, err)
	}
	if err := writer.UpsertCotObservations(ctx, domain.SeriesGoldCOT, []domain.CotObservation{
		{Date: d1, ReleaseDate: d2, PeriodEnd: d1, MMLong: 200000, MMShort: 50000, MMNet: 150000, SwapLong: 40000, SwapShort: 190000, SwapNet: -150000, OpenInterest: 500000},
	}); err != nil {
		t.Fatalf("UpsertCotObservations failed: %v", err)
	}
	cot, err := reader.LoadCotObservations(ctx, domain.SeriesGoldCOT)
	if err != nil || len(cot) != 1 || cot[0].MMNet != 150000 || !cot[0].ReleaseDate.Equal(d2) || cot[0].IngestedAt.IsZero() {
		t.Fatalf("LoadCotObservations unexpected: cot=%+v err=%v", cot, err)
	}

	snap := domain.EmptyTemperatureSnapshot()
	snap.AsOf = "2026-01-03"
	snap.Score = 62.5
	snap.Level = domain.LevelWarm
	price := 2700.5
	if err := writer.UpsertTemperatureDaily(ctx, domain.ModelVersionV1, []domain.TemperatureDailyPoint{
		{Date: d2, Score: 62.5, Level: domain.LevelWarm, Degraded: true, MissingFactors: []string{domain.DimPositioning}, GoldPriceUSD: &price, Snapshot: &snap},
	}); err != nil {
		t.Fatalf("UpsertTemperatureDaily failed: %v", err)
	}
	latest, ok, err := reader.GetLatestTemperature(ctx, domain.ModelVersionV1)
	if err != nil || !ok || latest.Snapshot == nil || latest.Score != 62.5 || len(latest.Snapshot.MacroRegime.Pillars) != 5 {
		t.Fatalf("GetLatestTemperature unexpected: latest=%+v ok=%v err=%v", latest, ok, err)
	}

	now := time.Now().UTC()
	if err := writer.UpsertSyncState(ctx, domain.SyncState{
		SeriesID:      domain.SeriesUSDebtDaily,
		Source:        domain.SourceTreasury,
		Status:        "ok",
		LastSyncedAt:  &now,
		LastSuccessAt: &now,
		RowCount:      2,
		LatestObsDate: &d2,
	}); err != nil {
		t.Fatalf("UpsertSyncState failed: %v", err)
	}
	state, ok, err := reader.GetSyncState(ctx, domain.SeriesUSDebtDaily)
	if err != nil || !ok || state.Status != "ok" || state.RowCount != 2 {
		t.Fatalf("GetSyncState unexpected: state=%+v ok=%v err=%v", state, ok, err)
	}

	// Verify PruneObservationsSince deletes unkept dates inside window and preserves older history.
	oldDay := time.Date(2025, 10, 1, 0, 0, 0, 0, time.UTC)
	dirtyDay := time.Date(2026, 1, 1, 0, 0, 0, 0, time.UTC)
	if err := writer.UpsertObservations(ctx, domain.SeriesGoldUSD, []domain.Observation{
		{Date: oldDay, Value: 2500},
		{Date: dirtyDay, Value: 9999},
		{Date: d1, Value: 2800},
	}); err != nil {
		t.Fatalf("UpsertObservations gold failed: %v", err)
	}
	if err := writer.PruneObservationsSince(ctx, domain.SeriesGoldUSD, time.Date(2025, 12, 1, 0, 0, 0, 0, time.UTC), []time.Time{d1}); err != nil {
		t.Fatalf("PruneObservationsSince failed: %v", err)
	}
	goldObs, err := reader.LoadObservations(ctx, domain.SeriesGoldUSD)
	if err != nil || len(goldObs) != 2 || domain.FormatDate(goldObs[0].Date) != "2025-10-01" || domain.FormatDate(goldObs[1].Date) != "2026-01-02" {
		t.Fatalf("unexpected gold observations after prune: %+v err=%v", goldObs, err)
	}

	// Verify SeedObservationsIfMissing does not overwrite existing observations.
	if err := writer.SeedObservationsIfMissing(ctx, domain.SeriesGoldUSD, []domain.Observation{
		{Date: d1, Value: 1234},
		{Date: d2, Value: 2810},
	}); err != nil {
		t.Fatalf("SeedObservationsIfMissing failed: %v", err)
	}
	goldObs, err = reader.LoadObservations(ctx, domain.SeriesGoldUSD)
	if err != nil || len(goldObs) != 3 || goldObs[1].Value != 2800 || goldObs[2].Value != 2810 {
		t.Fatalf("SeedObservationsIfMissing unexpectedly mutated existing row: %+v err=%v", goldObs, err)
	}

	// Verify ManualStore upserts & deletes CB_GOLD_NET_QUARTERLY transactionally with admin_operation_logs.
	manualStore := NewManualStore(pool)
	qMeta := domain.SeriesMeta{
		SeriesID:     domain.SeriesCBGoldQuarterly,
		NameZh:       "全球央行净购金（季频）",
		Section:      domain.SectionInternal,
		Unit:         "tons",
		Frequency:    "quarterly",
		Source:       domain.SourceSeedCSV,
		GoldRelation: "positive",
		DisplayOrder: 1,
	}
	qDate := time.Date(2026, 3, 31, 0, 0, 0, 0, time.UTC)
	qRel := time.Date(2026, 4, 30, 0, 0, 0, 0, time.UTC)
	actor := ports.AdminActor{AdminUserID: 0, Username: "token-admin"}
	if err := manualStore.UpsertManualObservation(ctx, qMeta, domain.Observation{
		Date: qDate, PeriodEnd: qDate, ReleaseDate: qRel, Value: 250.5,
	}, actor, "macro.manual_observation.upsert", "macro_series", "initial q1"); err != nil {
		t.Fatalf("UpsertManualObservation failed: %v", err)
	}
	qObs, err := reader.LoadObservations(ctx, domain.SeriesCBGoldQuarterly)
	if err != nil || len(qObs) != 1 || qObs[0].Value != 250.5 {
		t.Fatalf("unexpected quarterly obs after manual upsert: %+v err=%v", qObs, err)
	}
	if err := manualStore.DeleteManualObservation(ctx, domain.SeriesCBGoldQuarterly, qDate, actor, "macro.manual_observation.delete", "macro_series", "revert q1"); err != nil {
		t.Fatalf("DeleteManualObservation failed: %v", err)
	}
	var logCount int
	if err := pool.QueryRow(ctx, `SELECT COUNT(*) FROM admin_operation_logs WHERE target_type = 'macro_series'`).Scan(&logCount); err != nil || logCount != 2 {
		t.Fatalf("expected 2 admin_operation_logs rows for macro_series, got count=%d err=%v", logCount, err)
	}
}
