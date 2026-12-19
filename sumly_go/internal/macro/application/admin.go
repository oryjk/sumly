package application

import (
	"context"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"gitee.com/oryjk/sumly/sumly_go/internal/macro/domain"
	"gitee.com/oryjk/sumly/sumly_go/internal/macro/ports"
	sharederror "gitee.com/oryjk/sumly/sumly_go/internal/shared/domain"
)

const (
	ActionManualObservationUpsert = "macro.manual_observation.upsert"
	ActionManualObservationDelete = "macro.manual_observation.delete"
	TargetTypeMacroSeries         = "macro_series"

	manualValueMin = -5000.0
	manualValueMax = 5000.0
	manualNoteMin  = 1
	manualNoteMax  = 200
)

type manualSeriesSpec struct {
	SeriesID  string
	NameZh    string
	Unit      string
	Frequency string
	StaleDays int
	Meta      domain.SeriesMeta
}

var manualSeriesWhitelist = []manualSeriesSpec{
	{
		SeriesID:  domain.SeriesCBGoldQuarterly,
		NameZh:    "全球央行净购金（季频）",
		Unit:      "tons",
		Frequency: "quarterly",
		StaleDays: 135,
		Meta: domain.SeriesMeta{
			SeriesID:     domain.SeriesCBGoldQuarterly,
			NameZh:       "全球央行净购金（季频）",
			Section:      domain.SectionInternal,
			Unit:         "tons",
			Frequency:    "quarterly",
			Source:       domain.SourceSeedCSV,
			GoldRelation: "positive",
			PlainNote:    "世界黄金协会统计的全球央行季度净购金量，用于计算最近连续四季合计并驱动黄金宏观底座评估。",
			DisplayOrder: 1,
		},
	},
	{
		SeriesID:  domain.SeriesCBGoldNet,
		NameZh:    "全球央行净购金（年频）",
		Unit:      "tons",
		Frequency: "annual",
		StaleDays: 420,
		Meta: domain.SeriesMeta{
			SeriesID:     domain.SeriesCBGoldNet,
			NameZh:       "全球央行净购金",
			Section:      domain.SectionTreasuryFiscal,
			Unit:         "tons",
			Frequency:    "annual",
			Source:       domain.SourceSeedCSV,
			GoldRelation: "positive",
			PlainNote:    "世界黄金协会统计的全球央行年度净购金量。长期支撑优先采用最近连续四季合计，季度不足时使用年度值。",
			DisplayOrder: 10,
		},
	},
}

func findManualSeriesSpec(seriesID string) (manualSeriesSpec, bool) {
	id := strings.TrimSpace(seriesID)
	for _, spec := range manualSeriesWhitelist {
		if spec.SeriesID == id {
			return spec, true
		}
	}
	return manualSeriesSpec{}, false
}

type ManualObservationView struct {
	ObsDate     time.Time
	PeriodEnd   time.Time
	ReleaseDate time.Time
	Value       float64
}

type ManualSeriesView struct {
	SeriesID      string
	NameZh        string
	Unit          string
	Frequency     string
	LatestObsDate *time.Time
	Stale         bool
	StaleReason   string
	Observations  []ManualObservationView
}

type UpsertManualObservationCommand struct {
	SeriesID    string
	ObsDate     string
	ReleaseDate string
	Value       float64
	Note        string
}

type ManualObservationResult struct {
	SeriesID    string
	ObsDate     time.Time
	PeriodEnd   time.Time
	ReleaseDate time.Time
	Value       float64
	Recomputed  bool
}

type DeleteManualObservationCommand struct {
	SeriesID string
	ObsDate  string
	Note     string
}

type DeleteManualObservationResult struct {
	SeriesID   string
	ObsDate    time.Time
	Deleted    bool
	Recomputed bool
}

// SyncControls optionally wires live background sync triggering and runtime status into MacroAdminService.
type SyncControls struct {
	TriggerSync func() (triggered bool, syncing bool, retryAfter time.Duration)
	SyncRuntime func() (syncing bool, lastTriggeredAt *time.Time)
}

type TriggerSyncResult struct {
	Configured bool
	Triggered  bool
	Syncing    bool
	RetryAfter time.Duration
}

// MacroAdminService encapsulates admin-only manual macro series maintenance and sync status queries.
// It is kept strictly separate from read-only MacroQuery.
type MacroAdminService struct {
	reader      ports.MacroReadStore
	store       ports.MacroManualStore
	recompute   func(ctx context.Context)
	triggerSync func() (triggered bool, syncing bool, retryAfter time.Duration)
	syncRuntime func() (syncing bool, lastTriggeredAt *time.Time)
	now         func() time.Time
}

func NewMacroAdminService(reader ports.MacroReadStore, store ports.MacroManualStore, recompute func(ctx context.Context)) *MacroAdminService {
	return &MacroAdminService{
		reader:    reader,
		store:     store,
		recompute: recompute,
		now:       time.Now,
	}
}

// WithSyncControls attaches optional async sync trigger and runtime inspection callbacks.
func (s *MacroAdminService) WithSyncControls(controls SyncControls) *MacroAdminService {
	s.triggerSync = controls.TriggerSync
	s.syncRuntime = controls.SyncRuntime
	return s
}

func (s *MacroAdminService) ListManualSeries(ctx context.Context) ([]ManualSeriesView, error) {
	ids := make([]string, 0, len(manualSeriesWhitelist))
	for _, spec := range manualSeriesWhitelist {
		ids = append(ids, spec.SeriesID)
	}
	obsMap, err := s.reader.LoadObservationsBySeries(ctx, ids)
	if err != nil {
		return nil, err
	}

	now := s.now().UTC()
	out := make([]ManualSeriesView, 0, len(manualSeriesWhitelist))
	for _, spec := range manualSeriesWhitelist {
		clean := domain.SanitizeObservations(obsMap[spec.SeriesID])
		view := ManualSeriesView{
			SeriesID:     spec.SeriesID,
			NameZh:       spec.NameZh,
			Unit:         spec.Unit,
			Frequency:    spec.Frequency,
			Observations: make([]ManualObservationView, 0, len(clean)),
		}
		if len(clean) == 0 {
			view.Stale = true
			view.StaleReason = "暂无观测数据"
		} else {
			latest := clean[len(clean)-1].Date
			view.LatestObsDate = &latest
			if now.Sub(latest) > time.Duration(spec.StaleDays)*24*time.Hour {
				view.Stale = true
				view.StaleReason = fmt.Sprintf("最新观测日 %s 距今已超过 %d 天", domain.FormatDate(latest), spec.StaleDays)
			}
			// Return observations sorted by obs_date descending.
			for i := len(clean) - 1; i >= 0; i-- {
				o := clean[i]
				view.Observations = append(view.Observations, ManualObservationView{
					ObsDate:     o.Date,
					PeriodEnd:   o.PeriodEnd,
					ReleaseDate: o.ReleaseDate,
					Value:       o.Value,
				})
			}
		}
		out = append(out, view)
	}
	return out, nil
}

func (s *MacroAdminService) UpsertManualObservation(ctx context.Context, actor ports.AdminActor, cmd UpsertManualObservationCommand) (ManualObservationResult, error) {
	spec, ok := findManualSeriesSpec(cmd.SeriesID)
	if !ok {
		return ManualObservationResult{}, sharederror.New(sharederror.KindValidation, "series_id is not allowed for manual editing")
	}
	obsDate, err := parseStrictDate(cmd.ObsDate, "obs_date")
	if err != nil {
		return ManualObservationResult{}, err
	}
	var releaseDate time.Time
	if strings.TrimSpace(cmd.ReleaseDate) != "" {
		releaseDate, err = parseStrictDate(cmd.ReleaseDate, "release_date")
		if err != nil {
			return ManualObservationResult{}, err
		}
		if releaseDate.Before(obsDate) {
			return ManualObservationResult{}, sharederror.New(sharederror.KindValidation, "release_date must be on or after obs_date")
		}
	}
	if !domain.IsFinite(cmd.Value) || cmd.Value < manualValueMin || cmd.Value > manualValueMax {
		return ManualObservationResult{}, sharederror.New(sharederror.KindValidation, "value must be finite and within [-5000, 5000]")
	}
	note, err := validateManualNote(cmd.Note)
	if err != nil {
		return ManualObservationResult{}, err
	}

	obs := domain.Observation{
		Date:        obsDate,
		PeriodEnd:   obsDate,
		ReleaseDate: releaseDate,
		Value:       cmd.Value,
	}
	if err := s.store.UpsertManualObservation(
		ctx,
		spec.Meta,
		obs,
		actor,
		ActionManualObservationUpsert,
		TargetTypeMacroSeries,
		note,
	); err != nil {
		return ManualObservationResult{}, err
	}

	recomputed := false
	if s.recompute != nil {
		s.recompute(ctx)
		recomputed = true
	}

	return ManualObservationResult{
		SeriesID:    spec.SeriesID,
		ObsDate:     obs.Date,
		PeriodEnd:   obs.PeriodEnd,
		ReleaseDate: obs.ReleaseDate,
		Value:       obs.Value,
		Recomputed:  recomputed,
	}, nil
}

func (s *MacroAdminService) DeleteManualObservation(ctx context.Context, actor ports.AdminActor, cmd DeleteManualObservationCommand) (DeleteManualObservationResult, error) {
	spec, ok := findManualSeriesSpec(cmd.SeriesID)
	if !ok {
		return DeleteManualObservationResult{}, sharederror.New(sharederror.KindValidation, "series_id is not allowed for manual editing")
	}
	obsDate, err := parseStrictDate(cmd.ObsDate, "obs_date")
	if err != nil {
		return DeleteManualObservationResult{}, err
	}
	note, err := validateManualNote(cmd.Note)
	if err != nil {
		return DeleteManualObservationResult{}, err
	}

	if err := s.store.DeleteManualObservation(
		ctx,
		spec.SeriesID,
		obsDate,
		actor,
		ActionManualObservationDelete,
		TargetTypeMacroSeries,
		note,
	); err != nil {
		return DeleteManualObservationResult{}, err
	}

	recomputed := false
	if s.recompute != nil {
		s.recompute(ctx)
		recomputed = true
	}

	return DeleteManualObservationResult{
		SeriesID:   spec.SeriesID,
		ObsDate:    obsDate,
		Deleted:    true,
		Recomputed: recomputed,
	}, nil
}

func (s *MacroAdminService) GetSyncStatus(ctx context.Context) (domain.SyncStatusOverview, error) {
	return buildSyncStatusOverview(ctx, s.reader, s.now().UTC(), s.syncRuntime)
}

func (s *MacroAdminService) TriggerSyncNow(_ context.Context) TriggerSyncResult {
	if s.triggerSync == nil {
		return TriggerSyncResult{Configured: false}
	}
	triggered, syncing, retryAfter := s.triggerSync()
	return TriggerSyncResult{
		Configured: true,
		Triggered:  triggered,
		Syncing:    syncing,
		RetryAfter: retryAfter,
	}
}

func parseStrictDate(raw, field string) (time.Time, error) {
	trimmed := strings.TrimSpace(raw)
	if len(trimmed) != len("2006-01-02") {
		return time.Time{}, sharederror.New(sharederror.KindValidation, fmt.Sprintf("%s must be formatted as YYYY-MM-DD", field))
	}
	parsed, err := time.Parse("2006-01-02", trimmed)
	if err != nil {
		return time.Time{}, sharederror.Wrap(sharederror.KindValidation, fmt.Sprintf("%s must be a valid YYYY-MM-DD date", field), err)
	}
	return domain.NormalizeDate(parsed), nil
}

func validateManualNote(raw string) (string, error) {
	trimmed := strings.TrimSpace(raw)
	if !utf8.ValidString(trimmed) || strings.ContainsRune(trimmed, 0) {
		return "", sharederror.New(sharederror.KindValidation, "note contains invalid characters")
	}
	count := utf8.RuneCountInString(trimmed)
	if count < manualNoteMin || count > manualNoteMax {
		return "", sharederror.New(sharederror.KindValidation, "note must be 1 to 200 characters after trimming")
	}
	return trimmed, nil
}
