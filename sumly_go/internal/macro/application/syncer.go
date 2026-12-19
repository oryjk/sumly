package application

import (
	"context"
	"fmt"
	"log/slog"
	"sync"
	"time"

	"gitee.com/oryjk/sumly/sumly_go/internal/macro/domain"
	"gitee.com/oryjk/sumly/sumly_go/internal/macro/ports"
)

const (
	defaultTriggerCooldown = 60 * time.Second
	cbGoldStaleThreshold   = 135 * 24 * time.Hour
	cbGoldAlertKey         = "macro_cb_gold_stale"
)

type SyncSources struct {
	Treasury  ports.TreasurySource
	FRED      ports.FREDSource
	Yahoo     ports.YahooSource
	SPDR      ports.SPDRSource
	CFTC      ports.CFTCSource
	Bitcoin   ports.BitcoinSource
	IMF       ports.IMFSource
	SeedCSV   ports.SeedCSVSource
	AlertFunc func(ctx context.Context, key, title, body string)
}

// MacroSyncer orchestrates background data ingestion, derived calculation, and temperature computation.
// It must never be invoked from HTTP GET handlers.
type MacroSyncer struct {
	reader          ports.MacroReadStore
	writer          ports.MacroWriteStore
	sources         SyncSources
	now             func() time.Time
	syncMu          sync.Mutex
	syncing         bool
	lastTriggeredAt *time.Time
	triggerCooldown time.Duration
}

func NewMacroSyncer(reader ports.MacroReadStore, writer ports.MacroWriteStore, sources SyncSources) *MacroSyncer {
	return &MacroSyncer{
		reader:          reader,
		writer:          writer,
		sources:         sources,
		now:             time.Now,
		triggerCooldown: defaultTriggerCooldown,
	}
}

// Seed persists the indicator catalog and embedded static CSV seed data idempotently
// without overwriting manually entered or revised observations.
func (s *MacroSyncer) Seed(ctx context.Context) error {
	if err := s.writer.SeedSeries(ctx, domain.SeedCatalog()); err != nil {
		return err
	}
	// COFER seed data is only written on a confirmed upstream failure.
	if s.sources.SeedCSV != nil {
		s.seedCSVSeries(ctx, domain.SeriesCBGoldNet)
		s.seedCSVSeries(ctx, domain.SeriesCBGoldQuarterly)
	}
	return nil
}

// SyncAll fetches all external sources independently, recalculates derived indicators, and updates daily temperature.
// Concurrent invocations while a sync is already in progress are skipped cleanly.
func (s *MacroSyncer) SyncAll(ctx context.Context) {
	s.syncMu.Lock()
	if s.syncing {
		s.syncMu.Unlock()
		slog.Info("macro sync skipped because another sync is already in progress")
		return
	}
	s.syncing = true
	s.syncMu.Unlock()

	defer s.finishSync()
	s.syncAllBody(ctx)
}

func (s *MacroSyncer) finishSync() {
	s.syncMu.Lock()
	s.syncing = false
	s.syncMu.Unlock()
}

// TriggerSyncAsync triggers a background full sync with reentrancy and cooldown protection.
func (s *MacroSyncer) TriggerSyncAsync() (triggered bool, syncing bool, retryAfter time.Duration) {
	s.syncMu.Lock()
	if s.syncing {
		s.syncMu.Unlock()
		return false, true, 0
	}
	now := s.now().UTC()
	if s.triggerCooldown > 0 && s.lastTriggeredAt != nil {
		elapsed := now.Sub(*s.lastTriggeredAt)
		if elapsed >= 0 && elapsed < s.triggerCooldown {
			remaining := s.triggerCooldown - elapsed
			s.syncMu.Unlock()
			return false, false, remaining
		}
	}
	triggeredAt := now
	s.syncing = true
	s.lastTriggeredAt = &triggeredAt
	s.syncMu.Unlock()

	go func() {
		defer s.finishSync()
		s.syncAllBody(context.Background())
	}()
	return true, true, 0
}

// RuntimeState returns whether a sync is currently running and when an async sync was last triggered.
func (s *MacroSyncer) RuntimeState() (syncing bool, lastTriggeredAt *time.Time) {
	s.syncMu.Lock()
	defer s.syncMu.Unlock()
	var triggered *time.Time
	if s.lastTriggeredAt != nil {
		t := *s.lastTriggeredAt
		triggered = &t
	}
	return s.syncing, triggered
}

func (s *MacroSyncer) syncAllBody(ctx context.Context) {
	if err := s.writer.SeedSeries(ctx, domain.SeedCatalog()); err != nil {
		slog.Warn("macro seed catalog failed during sync", "err", err)
		return
	}

	// 1. Treasury Fiscal Data (US_DEBT_DAILY)
	if s.sources.Treasury != nil {
		obs, err := s.sources.Treasury.FetchUSDebtDaily(ctx)
		s.saveSeriesOutcome(ctx, domain.SeriesUSDebtDaily, domain.SourceTreasury, obs, err)
	}

	// 2. FRED (20 series; skipped with clear warning if FRED_API_KEY is unset)
	if s.sources.FRED != nil {
		if !s.sources.FRED.Configured() {
			slog.Warn("macro FRED sync skipped because FRED_API_KEY is not configured; other sources continue normally")
			now := s.now().UTC()
			for _, spec := range domain.FREDSeriesSpecs() {
				_ = s.writer.UpsertSyncState(ctx, domain.SyncState{
					SeriesID:     spec.SeriesID,
					Source:       domain.SourceFRED,
					Status:       "skipped",
					LastSyncedAt: &now,
					LastError:    "FRED_API_KEY not configured",
				})
			}
		} else {
			for _, spec := range domain.FREDSeriesSpecs() {
				if ctx.Err() != nil {
					return
				}
				obs, err := s.sources.FRED.FetchSeries(ctx, spec.SeriesID)
				if err == nil && (spec.ScaleDiv > 0 || spec.Decimals >= 0) {
					obs = scaleObservations(obs, spec.ScaleDiv, spec.Decimals)
				}
				s.saveSeriesOutcome(ctx, spec.SeriesID, domain.SourceFRED, obs, err)
			}
		}
	}

	// 3. Yahoo Finance (12 series including BTC-USD + 518880.SS proxy for Shanghai premium)
	var etfSGEProxy []domain.Observation
	if s.sources.Yahoo != nil {
		windowStart := domain.NormalizeDate(s.now().UTC().AddDate(0, 0, -60))
		for _, spec := range domain.YahooSeriesSpecs() {
			if ctx.Err() != nil {
				return
			}
			obs, err := s.sources.Yahoo.FetchTicker(ctx, spec.Ticker)
			if err == nil && len(obs) > 0 {
				keepDates := collectDatesSince(obs, windowStart)
				if len(keepDates) > 0 {
					if pruneErr := s.writer.PruneObservationsSince(ctx, spec.SeriesID, windowStart, keepDates); pruneErr != nil {
						slog.Warn("macro yahoo prune observations failed", "series_id", spec.SeriesID, "err", pruneErr)
					}
				}
			}
			s.saveSeriesOutcome(ctx, spec.SeriesID, domain.SourceYahoo, obs, err)
		}
		if ctx.Err() == nil {
			if rawETF, err := s.sources.Yahoo.FetchTicker(ctx, "518880.SS"); err == nil {
				etfSGEProxy = make([]domain.Observation, 0, len(rawETF))
				for _, o := range rawETF {
					if o.Value > 0 {
						etfSGEProxy = append(etfSGEProxy, domain.Observation{
							Date:  o.Date,
							Value: domain.RoundTo(o.Value*100.0, 2),
						})
					}
				}
			} else {
				slog.Warn("macro yahoo 518880.SS proxy fetch failed", "err", err)
			}
		}
	}

	// 4. SPDR Gold Shares real tonnes (GLD). Never mix price into tonnes on error.
	if s.sources.SPDR != nil && ctx.Err() == nil {
		obs, err := s.sources.SPDR.FetchGLDTonnes(ctx)
		s.saveSeriesOutcome(ctx, domain.SeriesGLD, domain.SourceSPDR, obs, err)
	}

	// 5. CFTC Gold COT (persisted to macro_cot_observations + mm_net mirrored to macro_observations)
	if s.sources.CFTC != nil && ctx.Err() == nil {
		cotObs, err := s.sources.CFTC.FetchGoldCot(ctx)
		if err != nil {
			s.recordError(ctx, domain.SeriesGoldCOT, domain.SourceCFTC, err)
		} else if len(cotObs) > 0 {
			if err := s.writer.UpsertCotObservations(ctx, domain.SeriesGoldCOT, cotObs); err != nil {
				s.recordError(ctx, domain.SeriesGoldCOT, domain.SourceCFTC, err)
			} else {
				mirrored := make([]domain.Observation, 0, len(cotObs))
				for _, c := range cotObs {
					mirrored = append(mirrored, domain.Observation{Date: c.Date,
						PeriodEnd: c.PeriodEnd, ReleaseDate: c.ReleaseDate, Value: c.MMNet})
				}
				if err := s.writer.UpsertObservations(ctx, domain.SeriesGoldCOT, mirrored); err != nil {
					s.recordError(ctx, domain.SeriesGoldCOT, domain.SourceCFTC, err)
				} else {
					s.recordSuccess(ctx, domain.SeriesGoldCOT, domain.SourceCFTC, mirrored)
				}
			}
		}
	}

	// 6. Bitcoin: BTC_USD is fetched via Yahoo Finance above; BTC_MCAP is derived in recomputeDerivedAndTemperature.
	// SyncSources.Bitcoin is retained for backward compatibility with tests and bootstrap wiring.

	// 7. IMF COFER + Seed CSV (fill missing dates only, never overwrite manual revisions)
	if s.sources.IMF != nil && ctx.Err() == nil {
		obs, err := s.sources.IMF.FetchUSDReserveShare(ctx)
		s.saveSeriesOutcome(ctx, domain.SeriesUSDReserveShare, domain.SourceIMF, obs, err)
	}
	if s.sources.SeedCSV != nil && ctx.Err() == nil {
		s.seedCSVSeries(ctx, domain.SeriesCBGoldNet)
		s.seedCSVSeries(ctx, domain.SeriesCBGoldQuarterly)
	}

	if ctx.Err() != nil {
		return
	}

	// 8. Recompute all derived indicators & daily temperature history
	quarterly := s.recomputeDerivedAndTemperature(ctx, etfSGEProxy, true)
	s.checkCBGoldStaleness(ctx, quarterly)
}

// Recompute recalculates all derived indicators and daily temperature from persisted DB observations.
func (s *MacroSyncer) Recompute(ctx context.Context) {
	s.recomputeDerivedAndTemperature(ctx, nil, false)
}

func (s *MacroSyncer) recomputeDerivedAndTemperature(ctx context.Context, etfSGEProxy []domain.Observation, fetchYahooFX bool) []domain.Observation {
	baseIDs := []string{
		domain.SeriesPCEPILFE,
		domain.SeriesFYOINT,
		domain.SeriesFYFR,
		domain.SeriesFYFSGDA188S,
		domain.SeriesGFDEGDQ188S,
		domain.SeriesGoldUSD,
		domain.SeriesSilver,
		domain.SeriesOil,
		domain.SeriesDEXCHUS,
		domain.SeriesDGS10,
		domain.SeriesDGS2,
		domain.SeriesGLD,
		domain.SeriesGLDPrice,
		domain.SeriesDFII10,
		domain.SeriesDTWEXBGS,
		domain.SeriesGVZCLS,
		domain.SeriesBTCUSD,
		domain.SeriesCBGoldNet,
		domain.SeriesCBGoldQuarterly,
		domain.SeriesUSDReserveShare,
	}
	obsMap, err := s.reader.LoadObservationsBySeries(ctx, baseIDs)
	if err != nil {
		slog.Warn("macro load base observations failed", "err", err)
		return nil
	}

	pceYoY := domain.CalcPCEYoY(obsMap[domain.SeriesPCEPILFE])
	s.saveDerived(ctx, domain.SeriesPCEYoY, pceYoY)

	interestRatio := domain.CalcInterestRatio(obsMap[domain.SeriesFYOINT], obsMap[domain.SeriesFYFR])
	s.saveDerived(ctx, domain.SeriesInterestRatio, interestRatio)

	fiscalStress := domain.CalcFiscalStress(interestRatio, obsMap[domain.SeriesFYFSGDA188S], obsMap[domain.SeriesGFDEGDQ188S])
	s.saveDerived(ctx, domain.SeriesFiscalStress, fiscalStress)

	goldMA := domain.CalcGoldMA(obsMap[domain.SeriesGoldUSD])
	s.saveDerived(ctx, domain.SeriesGoldMA, goldMA)

	if fetchYahooFX && s.sources.Yahoo != nil && ctx.Err() == nil {
		if fx, err := s.sources.Yahoo.FetchTicker(ctx, "CNY=X"); err == nil {
			obsMap[domain.SeriesDEXCHUS] = supplementFX(obsMap[domain.SeriesDEXCHUS], fx)
		} else {
			slog.Warn("macro Yahoo FX supplement unavailable", "err", err)
		}
	}
	goldCNY := domain.CalcGoldCNY(obsMap[domain.SeriesGoldUSD], obsMap[domain.SeriesDEXCHUS])
	s.saveDerived(ctx, domain.SeriesGoldCNY, goldCNY)

	// Prefer existing sumly_go SGE AU9999 daily bars when available, falling back to 518880.SS * 100.
	sgeSeries := mergeSGESeries(etfSGEProxy, s.loadSGEAU9999Safe(ctx))
	shanghaiPremium := domain.CalcShanghaiPremium(sgeSeries, obsMap[domain.SeriesGoldUSD], obsMap[domain.SeriesDEXCHUS])
	s.saveDerived(ctx, domain.SeriesShanghaiPremium, shanghaiPremium)

	spread10Y2Y := domain.CalcTreasurySpread(obsMap[domain.SeriesDGS10], obsMap[domain.SeriesDGS2])
	s.saveDerived(ctx, domain.SeriesTreasury10Y2YSpread, spread10Y2Y)

	goldSilverRatio := domain.CalcRatio(obsMap[domain.SeriesGoldUSD], obsMap[domain.SeriesSilver])
	s.saveDerived(ctx, domain.SeriesGoldSilverRatio, goldSilverRatio)

	goldOilRatio := domain.CalcRatio(obsMap[domain.SeriesGoldUSD], obsMap[domain.SeriesOil])
	s.saveDerived(ctx, domain.SeriesGoldOilRatio, goldOilRatio)

	btcMCap := domain.CalcBTCMarketCap(obsMap[domain.SeriesBTCUSD])
	s.saveDerived(ctx, domain.SeriesBTCMCap, btcMCap)

	quarterly := domain.SanitizeObservations(obsMap[domain.SeriesCBGoldQuarterly])
	if len(quarterly) == 0 && s.sources.SeedCSV != nil {
		quarterly, err = s.sources.SeedCSV.LoadSeries(domain.SeriesCBGoldQuarterly)
		if err != nil {
			slog.Warn("macro quarterly gold unavailable", "err", err)
			quarterly = nil
		}
	}
	cotObs, err := s.reader.LoadCotObservations(ctx, domain.SeriesGoldCOT)
	if err != nil {
		slog.Warn("macro load cot observations failed", "err", err)
	}

	_, history := domain.ComputeTemperature(domain.TemperatureInputs{
		Gold:            obsMap[domain.SeriesGoldUSD],
		Silver:          obsMap[domain.SeriesSilver],
		GoldSilverRatio: goldSilverRatio,
		Cot:             cotObs,
		ShanghaiPremium: shanghaiPremium,
		GLDTonnes:       obsMap[domain.SeriesGLD],
		GLDPrice:        obsMap[domain.SeriesGLDPrice],
		DFII10:          obsMap[domain.SeriesDFII10],
		DTWEXBGS:        obsMap[domain.SeriesDTWEXBGS],
		GVZCLS:          obsMap[domain.SeriesGVZCLS],
		DebtToGDP:       obsMap[domain.SeriesGFDEGDQ188S],
		FiscalBurden:    domain.CalcFiscalBurden(interestRatio, obsMap[domain.SeriesFYFSGDA188S]),
		CBGoldQuarterly: quarterly,
		CBGoldNet:       obsMap[domain.SeriesCBGoldNet],
		USDReserveShare: obsMap[domain.SeriesUSDReserveShare],
	})
	if len(history) > 0 {
		if err := s.writer.UpsertTemperatureDaily(ctx, domain.ModelVersionV1, history); err != nil {
			slog.Warn("macro upsert temperature daily failed", "err", err)
		}
	}
	return quarterly
}

func (s *MacroSyncer) seedCSVSeries(ctx context.Context, seriesID string) {
	obs, err := s.sources.SeedCSV.LoadSeries(seriesID)
	if err != nil {
		s.recordError(ctx, seriesID, domain.SourceSeedCSV, err)
		return
	}
	if len(obs) == 0 {
		return
	}
	if err := s.writer.SeedObservationsIfMissing(ctx, seriesID, obs); err != nil {
		s.recordError(ctx, seriesID, domain.SourceSeedCSV, err)
		return
	}
	persisted, err := s.reader.LoadObservations(ctx, seriesID)
	if err == nil && len(persisted) > 0 {
		s.recordSuccess(ctx, seriesID, domain.SourceSeedCSV, persisted)
		return
	}
	s.recordSuccess(ctx, seriesID, domain.SourceSeedCSV, obs)
}

func (s *MacroSyncer) checkCBGoldStaleness(ctx context.Context, quarterly []domain.Observation) {
	if s.sources.AlertFunc == nil {
		return
	}
	clean := domain.SanitizeObservations(quarterly)
	if len(clean) == 0 {
		return
	}
	latest := clean[len(clean)-1].Date
	now := s.now().UTC()
	if now.Sub(latest) > cbGoldStaleThreshold {
		title := "央行季度净购金数据待更新"
		body := fmt.Sprintf("CB_GOLD_NET_QUARTERLY 最新观测日为 %s，距今已超过 135 天，请及时录入世界黄金协会最新季度净购金数据。", domain.FormatDate(latest))
		s.sources.AlertFunc(ctx, cbGoldAlertKey, title, body)
	}
}

func collectDatesSince(obs []domain.Observation, windowStart time.Time) []time.Time {
	dates := make([]time.Time, 0, len(obs))
	for _, o := range obs {
		if o.Date.IsZero() {
			continue
		}
		d := domain.NormalizeDate(o.Date)
		if !d.Before(windowStart) {
			dates = append(dates, d)
		}
	}
	return dates
}

func (s *MacroSyncer) RunScheduler(ctx context.Context, interval time.Duration) {
	if interval <= 0 {
		interval = 6 * time.Hour
	}
	if err := s.Seed(ctx); err != nil {
		slog.Warn("macro initial seed failed", "err", err)
	}
	s.SyncAll(ctx)

	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			s.SyncAll(ctx)
		}
	}
}

func (s *MacroSyncer) loadSGEAU9999Safe(ctx context.Context) []domain.Observation {
	obs, err := s.reader.LoadSGEAU9999Daily(ctx)
	if err != nil {
		slog.Warn("macro load SGE AU9999 daily bars failed; falling back to ETF proxy", "err", err)
		return nil
	}
	return obs
}

func mergeSGESeries(etfProxy, sgeDirect []domain.Observation) []domain.Observation {
	if len(etfProxy) == 0 {
		return domain.SanitizeObservations(sgeDirect)
	}
	if len(sgeDirect) == 0 {
		return domain.SanitizeObservations(etfProxy)
	}
	merged := make([]domain.Observation, 0, len(etfProxy)+len(sgeDirect))
	merged = append(merged, etfProxy...)
	// SanitizeObservations keeps the last entry for duplicate dates, so direct SGE overrides ETF proxy.
	merged = append(merged, sgeDirect...)
	return domain.SanitizeObservations(merged)
}

func scaleObservations(obs []domain.Observation, scaleDiv float64, decimals int) []domain.Observation {
	out := make([]domain.Observation, 0, len(obs))
	for _, o := range obs {
		v := o.Value
		if scaleDiv > 0 {
			v = v / scaleDiv
		}
		if decimals >= 0 {
			v = domain.RoundTo(v, decimals)
		}
		o.Value = v
		out = append(out, o)
	}
	return out
}

func (s *MacroSyncer) saveSeriesOutcome(ctx context.Context, seriesID, source string, obs []domain.Observation, fetchErr error) {
	if fetchErr != nil && (seriesID != domain.SeriesUSDReserveShare || len(obs) == 0) {
		s.recordError(ctx, seriesID, source, fetchErr)
		return
	}
	if len(obs) == 0 {
		return
	}
	if err := s.writer.UpsertObservations(ctx, seriesID, obs); err != nil {
		s.recordError(ctx, seriesID, source, err)
		return
	}
	if fetchErr != nil {
		now := s.now().UTC()
		latest := obs[len(obs)-1].Date
		if err := s.writer.UpsertSyncState(ctx, domain.SyncState{SeriesID: seriesID, Source: source, Status: "degraded", LastSyncedAt: &now, LastError: fetchErr.Error(), RowCount: len(obs), LatestObsDate: &latest}); err != nil {
			slog.Warn("macro degraded state write failed", "err", err)
		}
		return
	}
	s.recordSuccess(ctx, seriesID, source, obs)
}

func (s *MacroSyncer) saveDerived(ctx context.Context, seriesID string, obs []domain.Observation) {
	if len(obs) == 0 {
		return
	}
	if err := s.writer.UpsertObservations(ctx, seriesID, obs); err != nil {
		s.recordError(ctx, seriesID, domain.SourceDerived, err)
		return
	}
	s.recordSuccess(ctx, seriesID, domain.SourceDerived, obs)
}

func (s *MacroSyncer) recordSuccess(ctx context.Context, seriesID, source string, obs []domain.Observation) {
	now := s.now().UTC()
	var latest *time.Time
	for _, o := range obs {
		if o.Date.IsZero() {
			continue
		}
		d := domain.NormalizeDate(o.Date)
		if latest == nil || d.After(*latest) {
			copyDate := d
			latest = &copyDate
		}
	}
	status := "ok"
	lastErr := ""
	if latest != nil {
		if meta, ok := domain.FindAnySeries(seriesID); ok {
			if thresholdDays := domain.StaleThresholdDays(meta.Frequency); thresholdDays > 0 {
				if domain.NormalizeDate(now).Sub(*latest) > time.Duration(thresholdDays)*24*time.Hour {
					status = "degraded"
					lastErr = fmt.Sprintf("stale %s observation: latest %s", meta.Frequency, domain.FormatDate(*latest))
				}
			}
		}
	}
	_ = s.writer.UpsertSyncState(ctx, domain.SyncState{
		SeriesID:      seriesID,
		Source:        source,
		Status:        status,
		LastSyncedAt:  &now,
		LastSuccessAt: &now,
		LastError:     lastErr,
		RowCount:      len(obs),
		LatestObsDate: latest,
	})
}

func (s *MacroSyncer) recordError(ctx context.Context, seriesID, source string, err error) {
	slog.Warn("macro series sync failed", "series_id", seriesID, "source", source, "err", err)
	now := s.now().UTC()
	_ = s.writer.UpsertSyncState(ctx, domain.SyncState{
		SeriesID:     seriesID,
		Source:       source,
		Status:       "error",
		LastSyncedAt: &now,
		LastError:    err.Error(),
	})
}

// Temporary tail is used by both derived series, never written over FRED history.
func supplementFX(fred, yahoo []domain.Observation) []domain.Observation {
	out := domain.SanitizeObservations(fred)
	if len(out) == 0 {
		return out
	}
	end := out[len(out)-1].Date
	for _, o := range domain.SanitizeObservations(yahoo) {
		if o.Date.After(end) && o.Value > 0 {
			if o.ReleaseDate.IsZero() {
				o.ReleaseDate = o.Date
			}
			out = append(out, o)
		}
	}
	return out
}
