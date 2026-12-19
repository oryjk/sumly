package macrohttp

import (
	"context"
	"crypto/subtle"
	"strings"
	"time"

	"gitee.com/oryjk/sumly/sumly_go/internal/macro/domain"
	sharedhttpapi "gitee.com/oryjk/sumly/sumly_go/internal/shared/adapters/httpapi"
	sharederror "gitee.com/oryjk/sumly/sumly_go/internal/shared/domain"
	"github.com/gin-gonic/gin"
)

// QueryUseCase is strictly read-only; HTTP handlers never trigger external fetches or DB writes.
type QueryUseCase interface {
	GetTemperature(ctx context.Context) (domain.TemperatureSnapshot, error)
	GetTemperatureHistory(ctx context.Context, rawRange string) (domain.Range, []domain.TemperatureDailyPoint, error)
	GetTreasuryDashboard(ctx context.Context, rawRange string) (domain.TreasuryDashboard, error)
	ListIndicators(ctx context.Context, section, view string) ([]domain.SectionWithIndicators, error)
	GetIndicatorDetail(ctx context.Context, seriesID, rawRange string) (domain.IndicatorDetail, error)
	GetGoldCot(ctx context.Context, rawRange string) (domain.CotDashboard, error)
	GetSyncStatus(ctx context.Context) (domain.SyncStatusOverview, error)
	GetStrategyBrief(ctx context.Context, officialAccountName string) (domain.StrategyBrief, error)
}

type HandlerOptions struct {
	OfficialAccountName string
	OfficialAccountNote string
	InternalToken       string
}

type Handler struct {
	query               QueryUseCase
	officialAccountName string
	officialAccountNote string
	internalToken       string
}

func NewHandler(query QueryUseCase) *Handler {
	return NewHandlerWithOptions(query, HandlerOptions{})
}

func NewHandlerWithOptions(query QueryUseCase, opts HandlerOptions) *Handler {
	return &Handler{
		query:               query,
		officialAccountName: strings.TrimSpace(opts.OfficialAccountName),
		officialAccountNote: strings.TrimSpace(opts.OfficialAccountNote),
		internalToken:       strings.TrimSpace(opts.InternalToken),
	}
}

func (h *Handler) RegisterPublicRoutes(group *gin.RouterGroup) {
	macro := group.Group("/macro")
	macro.GET("/temperature", h.Temperature)
	macro.GET("/temperature/history", h.TemperatureHistory)
	macro.GET("/treasury", h.Treasury)
	macro.GET("/indicators", h.Indicators)
	macro.GET("/indicators/:series_id", h.IndicatorDetail)
	macro.GET("/cot/gold", h.GoldCot)
	macro.GET("/sync/status", h.SyncStatus)
}

func (h *Handler) RegisterInternalRoutes(group *gin.RouterGroup) {
	macro := group.Group("/macro")
	macro.GET("/strategy-brief", h.StrategyBrief)
}

type GuideHelpLevelResponse struct {
	Range       string `json:"range"`
	Level       string `json:"level"`
	Label       string `json:"label"`
	Description string `json:"description"`
}

type GuideHelpResponse struct {
	Title               string                   `json:"title"`
	Methodology         string                   `json:"methodology"`
	Levels              []GuideHelpLevelResponse `json:"levels"`
	OfficialAccountName string                   `json:"official_account_name"`
	OfficialAccountNote string                   `json:"official_account_note"`
}

type TemperatureResponse struct {
	AsOf            string                         `json:"as_of"`
	ModelVersion    string                         `json:"model_version"`
	Degraded        bool                           `json:"degraded"`
	MissingFactors  []string                       `json:"missing_factors"`
	Score           float64                        `json:"score"`
	Level           string                         `json:"level"`
	LevelLabel      string                         `json:"level_label"`
	Change1D        *float64                       `json:"change_1d"`
	Change5D        *float64                       `json:"change_5d"`
	VolatilityAlert bool                           `json:"volatility_alert"`
	VolatilityNote  string                         `json:"volatility_note"`
	MacroRegime     MacroRegimeResponse            `json:"macro_regime"`
	ActionGuide     ActionGuideResponse            `json:"action_guide"`
	Dimensions      []TemperatureDimensionResponse `json:"dimensions"`
	GuideHelp       *GuideHelpResponse             `json:"guide_help,omitempty"`
}

type StrategyFrameworkResponse struct {
	Signal                  string  `json:"signal"`
	Level                   string  `json:"level"`
	MacroRegime             string  `json:"macro_regime"`
	Title                   string  `json:"title"`
	HistoricalPerspective   string  `json:"historical_perspective"`
	ReferencePaceMultiplier float64 `json:"reference_pace_multiplier"`
	ReferencePaceLabel      string  `json:"reference_pace_label"`
	RiskNotice              string  `json:"risk_notice"`
}

type StrategyKeyMetricsResponse struct {
	GoldPriceUSD          *float64 `json:"gold_price_usd"`
	MA200DeviationPct     *float64 `json:"ma200_deviation_pct"`
	DomesticPremiumPct    *float64 `json:"domestic_premium_pct"`
	TotalDebtTrillionUSD  *float64 `json:"total_debt_trillion_usd"`
	DebtChangeYoYTrillion *float64 `json:"debt_change_yoy_trillion"`
	DebtToGDPPct          *float64 `json:"debt_to_gdp_pct"`
	FiscalStressScore     *float64 `json:"fiscal_stress_score"`
	Yield10YNominalPct    *float64 `json:"yield_10y_nominal_pct"`
	Yield10YRealPct       *float64 `json:"yield_10y_real_pct"`
	Breakeven10YPct       *float64 `json:"breakeven_10y_pct"`
	CotDate               string   `json:"cot_date"`
	CotMMNet              *float64 `json:"cot_mm_net"`
	CotOpenInterest       *float64 `json:"cot_open_interest"`
	CotMMNetRatioPct      *float64 `json:"cot_mm_net_ratio_pct"`
}

type StrategyBriefResponse struct {
	AsOf                 string                     `json:"as_of"`
	ModelVersion         string                     `json:"model_version"`
	Degraded             bool                       `json:"degraded"`
	Score                float64                    `json:"score"`
	Level                string                     `json:"level"`
	LevelLabel           string                     `json:"level_label"`
	Change1D             *float64                   `json:"change_1d"`
	Change5D             *float64                   `json:"change_5d"`
	VolatilityAlert      bool                       `json:"volatility_alert"`
	VolatilityNote       string                     `json:"volatility_note"`
	MacroRegime          MacroRegimeResponse        `json:"macro_regime"`
	Framework            StrategyFrameworkResponse  `json:"framework"`
	KeyMetrics           StrategyKeyMetricsResponse `json:"key_metrics"`
	OfficialAccountReply string                     `json:"official_account_reply"`
	CommunityBrief       string                     `json:"community_brief"`
}

type PillarResponse struct {
	Key       string   `json:"key"`
	Name      string   `json:"name"`
	Weight    float64  `json:"weight"`
	Score     float64  `json:"score"`
	Available bool     `json:"available"`
	Stale     bool     `json:"stale"`
	Value     *float64 `json:"value,omitempty"`
	Unit      string   `json:"unit"`
	AsOf      string   `json:"as_of,omitempty"`
	Note      string   `json:"note"`
}

func regimeDTO(r domain.MacroRegime) MacroRegimeResponse {
	out := MacroRegimeResponse{Score: r.Score, Regime: r.Regime, Label: r.Label, Summary: r.Summary}
	if len(r.Pillars) > 0 {
		missing := append([]string{}, r.MissingPillars...)
		stale := append([]string{}, r.StalePillars...)
		out.Degraded = &r.Degraded
		out.MissingPillars = &missing
		out.StalePillars = &stale
		for _, p := range r.Pillars {
			out.Pillars = append(out.Pillars, PillarResponse(p))
		}
	}
	return out
}

type MacroRegimeResponse struct {
	Degraded       *bool            `json:"degraded,omitempty"`
	MissingPillars *[]string        `json:"missing_pillars,omitempty"`
	StalePillars   *[]string        `json:"stale_pillars,omitempty"`
	Pillars        []PillarResponse `json:"pillars,omitempty"`

	Score   float64 `json:"score"`
	Regime  string  `json:"regime"`
	Label   string  `json:"label"`
	Summary string  `json:"summary"`
}

type ActionGuideResponse struct {
	Signal              string   `json:"signal"`
	Title               string   `json:"title"`
	Summary             string   `json:"summary"`
	DCAMultiplier       float64  `json:"dca_multiplier"`
	DCALabel            string   `json:"dca_label"`
	MA200DeviationPct   *float64 `json:"ma200_deviation_pct"`
	MA200Note           string   `json:"ma200_note"`
	DomesticPremiumPct  *float64 `json:"domestic_premium_pct"`
	DomesticPremiumNote string   `json:"domestic_premium_note"`
	Disclaimer          string   `json:"disclaimer"`
}

type TemperatureDimensionResponse struct {
	Key       string             `json:"key"`
	Name      string             `json:"name"`
	Weight    float64            `json:"weight"`
	Score     float64            `json:"score"`
	Available bool               `json:"available"`
	Status    string             `json:"status"`
	Summary   string             `json:"summary"`
	Metrics   map[string]float64 `json:"metrics"`
}

type TemperatureHistoryPointResponse struct {
	Date         string   `json:"date"`
	Score        float64  `json:"score"`
	Level        string   `json:"level"`
	GoldPriceUSD *float64 `json:"gold_price_usd"`
}

type TemperatureHistoryResponse struct {
	Range        string                            `json:"range"`
	ModelVersion string                            `json:"model_version"`
	Points       []TemperatureHistoryPointResponse `json:"points"`
}

type DateValuePointResponse struct {
	Date  string  `json:"date"`
	Value float64 `json:"value"`
}

type ChangePeriodResponse struct {
	Window   string  `json:"window"`
	LabelZh  string  `json:"label_zh"`
	Value    float64 `json:"value"`
	BaseDate string  `json:"base_date"`
}
type IndicatorMetricsResponse struct {
	PrimaryChange      *ChangePeriodResponse  `json:"primary_change,omitempty"`
	ChangePeriods      []ChangePeriodResponse `json:"change_periods,omitempty"`
	PercentileWindow   string                 `json:"percentile_window,omitempty"`
	PercentileValue    *float64               `json:"percentile_value,omitempty"`
	PercentileObsCount int                    `json:"percentile_obs_count,omitempty"`
}
type IndicatorSummaryResponse struct {
	IndicatorMetricsResponse
	SeriesID     string    `json:"series_id"`
	NameZh       string    `json:"name_zh"`
	Section      string    `json:"section"`
	Unit         string    `json:"unit"`
	Frequency    string    `json:"frequency"`
	Source       string    `json:"source"`
	GoldRelation string    `json:"gold_relation"`
	PlainNote    string    `json:"plain_note"`
	LatestDate   *string   `json:"latest_date"`
	LatestValue  *float64  `json:"latest_value"`
	Change5D     *float64  `json:"change_5d"`
	Change20D    *float64  `json:"change_20d"`
	Change3M     *float64  `json:"change_3m"`
	ChangeYoY    *float64  `json:"change_yoy"`
	Percentile3Y *float64  `json:"percentile_3y"`
	Sparkline    []float64 `json:"sparkline"`
}

type TreasurySummaryResponse struct {
	DeficitToGDPPct   *float64 `json:"deficit_to_gdp_pct,omitempty"`
	FiscalStressAsOf  *string  `json:"fiscal_stress_as_of,omitempty"`
	InterestRatioAsOf *string  `json:"interest_ratio_as_of,omitempty"`
	DebtToGDPAsOf     *string  `json:"debt_to_gdp_as_of,omitempty"`
	DeficitToGDPAsOf  *string  `json:"deficit_to_gdp_as_of,omitempty"`

	FiscalLevel           string   `json:"fiscal_level,omitempty"`
	RealYieldLevel        string   `json:"real_yield_level,omitempty"`
	TotalDebtTrillionUSD  *float64 `json:"total_debt_trillion_usd"`
	DebtChangeYoYTrillion *float64 `json:"debt_change_yoy_trillion"`
	DebtToGDPPct          *float64 `json:"debt_to_gdp_pct"`
	InterestToRevenuePct  *float64 `json:"interest_to_revenue_pct"`
	FiscalStressScore     *float64 `json:"fiscal_stress_score"`
	Yield10YNominalPct    *float64 `json:"yield_10y_nominal_pct"`
	Yield2YNominalPct     *float64 `json:"yield_2y_nominal_pct"`
	Spread10Y2YPct        *float64 `json:"spread_10y_2y_pct"`
	Yield10YRealPct       *float64 `json:"yield_10y_real_pct"`
	Breakeven10YPct       *float64 `json:"breakeven_10y_pct"`
	TLTPrice              *float64 `json:"tlt_price"`
	GoldImpactNote        string   `json:"gold_impact_note"`
}

type TreasuryResponse struct {
	AsOf               string                     `json:"as_of"`
	Summary            TreasurySummaryResponse    `json:"summary"`
	Cards              []IndicatorSummaryResponse `json:"cards"`
	DebtSeries         []DateValuePointResponse   `json:"debt_series"`
	RealYieldSeries    []DateValuePointResponse   `json:"real_yield_series"`
	NominalYieldSeries []DateValuePointResponse   `json:"nominal_yield_series"`
}

type SectionIndicatorsResponse struct {
	ScoreBasis  string                     `json:"score_basis,omitempty"`
	Kind        string                     `json:"kind,omitempty"`
	Score       *float64                   `json:"score,omitempty"`
	Level       string                     `json:"level,omitempty"`
	Count       int                        `json:"scored_count,omitempty"`
	ID          string                     `json:"id"`
	NameZh      string                     `json:"name_zh"`
	Description string                     `json:"description"`
	Indicators  []IndicatorSummaryResponse `json:"indicators"`
}

type IndicatorsListResponse struct {
	Sections []SectionIndicatorsResponse `json:"sections"`
}

type PercentileResponse struct {
	Window           string  `json:"window"`
	Percentile       float64 `json:"percentile"`
	ObservationCount int     `json:"observation_count"`
}

type IndicatorDetailResponse struct {
	IndicatorMetricsResponse
	Sparkline    []float64                `json:"sparkline"`
	SeriesID     string                   `json:"series_id"`
	NameZh       string                   `json:"name_zh"`
	Section      string                   `json:"section"`
	Unit         string                   `json:"unit"`
	Frequency    string                   `json:"frequency"`
	Source       string                   `json:"source"`
	GoldRelation string                   `json:"gold_relation"`
	PlainNote    string                   `json:"plain_note"`
	LatestDate   *string                  `json:"latest_date"`
	LatestValue  *float64                 `json:"latest_value"`
	Change5D     *float64                 `json:"change_5d"`
	Change20D    *float64                 `json:"change_20d"`
	Change3M     *float64                 `json:"change_3m"`
	ChangeYoY    *float64                 `json:"change_yoy"`
	Percentile3Y *float64                 `json:"percentile_3y"`
	Range        string                   `json:"range"`
	Percentiles  []PercentileResponse     `json:"percentiles"`
	LastSyncedAt *string                  `json:"last_synced_at"`
	SyncStatus   string                   `json:"sync_status"`
	Observations []DateValuePointResponse `json:"observations"`
}

type CotPointResponse struct {
	Date          string   `json:"date"`
	MMLong        float64  `json:"mm_long"`
	MMShort       float64  `json:"mm_short"`
	MMNet         float64  `json:"mm_net"`
	SwapLong      float64  `json:"swap_long"`
	SwapShort     float64  `json:"swap_short"`
	SwapNet       float64  `json:"swap_net"`
	OpenInterest  float64  `json:"open_interest"`
	MMNetRatioPct *float64 `json:"mm_net_ratio_pct"`
}

type CotSummaryResponse struct {
	MMNetChange1W          *float64 `json:"mm_net_change_1w,omitempty"`
	MMNetTonnes            float64  `json:"mm_net_tonnes"`
	MMNetRatioPercentile3Y *float64 `json:"mm_net_ratio_percentile_3y,omitempty"`
	PercentileWindow       string   `json:"percentile_window,omitempty"`
	PercentileValue        *float64 `json:"percentile_value,omitempty"`
	PercentileObsCount     int      `json:"percentile_obs_count,omitempty"`
	CrowdingLevel          string   `json:"crowding_level,omitempty"`
}

type GoldCotResponse struct {
	SeriesID string              `json:"series_id"`
	Range    string              `json:"range"`
	Latest   *CotPointResponse   `json:"latest"`
	Summary  *CotSummaryResponse `json:"summary,omitempty"`
	Points   []CotPointResponse  `json:"points"`
}

type SyncStateResponse struct {
	SeriesID           string   `json:"series_id"`
	NameZh             string   `json:"name_zh"`
	Section            string   `json:"section"`
	SectionNameZh      string   `json:"section_name_zh"`
	Frequency          string   `json:"frequency"`
	Unit               string   `json:"unit"`
	Source             string   `json:"source"`
	UsageTags          []string `json:"usage_tags"`
	IsCore             bool     `json:"is_core"`
	Status             string   `json:"status"`
	Freshness          string   `json:"freshness"`
	LagDays            *int     `json:"lag_days"`
	StaleThresholdDays int      `json:"stale_threshold_days"`
	LastSyncedAt       *string  `json:"last_synced_at"`
	LastSuccessAt      *string  `json:"last_success_at"`
	LastError          string   `json:"last_error"`
	RowCount           int      `json:"row_count"`
	LatestObsDate      *string  `json:"latest_obs_date"`
}

type SyncStatusResponse struct {
	TotalSeries     int                 `json:"total_series"`
	OKCount         int                 `json:"ok_count"`
	DegradedCount   int                 `json:"degraded_count"`
	ErrorCount      int                 `json:"error_count"`
	SkippedCount    int                 `json:"skipped_count"`
	PendingCount    int                 `json:"pending_count"`
	FreshCount      int                 `json:"fresh_count"`
	StaleCount      int                 `json:"stale_count"`
	Syncing         bool                `json:"syncing"`
	LastSyncedAt    *string             `json:"last_synced_at"`
	LastTriggeredAt *string             `json:"last_triggered_at"`
	States          []SyncStateResponse `json:"states"`
}

func (h *Handler) Temperature(c *gin.Context) {
	snap, err := h.query.GetTemperature(c.Request.Context())
	if err != nil {
		sharedhttpapi.WriteError(c, err)
		return
	}
	missing := snap.MissingFactors
	if missing == nil {
		missing = []string{}
	}
	dims := make([]TemperatureDimensionResponse, 0, len(snap.Dimensions))
	for _, d := range snap.Dimensions {
		metrics := d.Metrics
		if metrics == nil {
			metrics = map[string]float64{}
		}
		dims = append(dims, TemperatureDimensionResponse{
			Key:       d.Key,
			Name:      d.Name,
			Weight:    d.Weight,
			Score:     d.Score,
			Available: d.Available,
			Status:    d.Status,
			Summary:   d.Summary,
			Metrics:   metrics,
		})
	}
	guideHelp := domain.BuildGuideHelp(h.officialAccountName, h.officialAccountNote)
	helpLevels := make([]GuideHelpLevelResponse, 0, len(guideHelp.Levels))
	for _, lv := range guideHelp.Levels {
		helpLevels = append(helpLevels, GuideHelpLevelResponse{
			Range:       lv.Range,
			Level:       lv.Level,
			Label:       lv.Label,
			Description: lv.Description,
		})
	}
	sharedhttpapi.WriteSuccess(c, TemperatureResponse{
		AsOf:            snap.AsOf,
		ModelVersion:    snap.ModelVersion,
		Degraded:        snap.Degraded,
		MissingFactors:  missing,
		Score:           snap.Score,
		Level:           snap.Level,
		LevelLabel:      snap.LevelLabel,
		Change1D:        snap.Change1D,
		Change5D:        snap.Change5D,
		VolatilityAlert: snap.VolatilityAlert,
		VolatilityNote:  snap.VolatilityNote,
		MacroRegime:     regimeDTO(snap.MacroRegime),
		ActionGuide: ActionGuideResponse{
			Signal:              snap.ActionGuide.Signal,
			Title:               snap.ActionGuide.Title,
			Summary:             snap.ActionGuide.Summary,
			DCAMultiplier:       snap.ActionGuide.DCAMultiplier,
			DCALabel:            snap.ActionGuide.DCALabel,
			MA200DeviationPct:   snap.ActionGuide.MA200DeviationPct,
			MA200Note:           snap.ActionGuide.MA200Note,
			DomesticPremiumPct:  snap.ActionGuide.DomesticPremiumPct,
			DomesticPremiumNote: snap.ActionGuide.DomesticPremiumNote,
			Disclaimer:          snap.ActionGuide.Disclaimer,
		},
		Dimensions: dims,
		GuideHelp: &GuideHelpResponse{
			Title:               guideHelp.Title,
			Methodology:         guideHelp.Methodology,
			Levels:              helpLevels,
			OfficialAccountName: guideHelp.OfficialAccountName,
			OfficialAccountNote: guideHelp.OfficialAccountNote,
		},
	})
}

func (h *Handler) StrategyBrief(c *gin.Context) {
	if h.internalToken == "" {
		sharedhttpapi.WriteError(c, sharederror.ErrNotFound)
		return
	}
	candidate := extractInternalToken(c)
	if candidate == "" || subtle.ConstantTimeCompare([]byte(candidate), []byte(h.internalToken)) != 1 {
		sharedhttpapi.WriteError(c, sharederror.ErrUnauthorized)
		return
	}

	brief, err := h.query.GetStrategyBrief(c.Request.Context(), h.officialAccountName)
	if err != nil {
		sharedhttpapi.WriteError(c, err)
		return
	}
	sharedhttpapi.WriteSuccess(c, StrategyBriefResponse{
		AsOf:            brief.AsOf,
		ModelVersion:    brief.ModelVersion,
		Degraded:        brief.Degraded,
		Score:           brief.Score,
		Level:           brief.Level,
		LevelLabel:      brief.LevelLabel,
		Change1D:        brief.Change1D,
		Change5D:        brief.Change5D,
		VolatilityAlert: brief.VolatilityAlert,
		VolatilityNote:  brief.VolatilityNote,
		MacroRegime:     regimeDTO(brief.MacroRegime),
		Framework: StrategyFrameworkResponse{
			Signal:                  brief.Framework.Signal,
			Level:                   brief.Framework.Level,
			MacroRegime:             brief.Framework.MacroRegime,
			Title:                   brief.Framework.Title,
			HistoricalPerspective:   brief.Framework.HistoricalPerspective,
			ReferencePaceMultiplier: brief.Framework.ReferencePaceMultiplier,
			ReferencePaceLabel:      brief.Framework.ReferencePaceLabel,
			RiskNotice:              brief.Framework.RiskNotice,
		},
		KeyMetrics: StrategyKeyMetricsResponse{
			GoldPriceUSD:          brief.KeyMetrics.GoldPriceUSD,
			MA200DeviationPct:     brief.KeyMetrics.MA200DeviationPct,
			DomesticPremiumPct:    brief.KeyMetrics.DomesticPremiumPct,
			TotalDebtTrillionUSD:  brief.KeyMetrics.TotalDebtTrillionUSD,
			DebtChangeYoYTrillion: brief.KeyMetrics.DebtChangeYoYTrillion,
			DebtToGDPPct:          brief.KeyMetrics.DebtToGDPPct,
			FiscalStressScore:     brief.KeyMetrics.FiscalStressScore,
			Yield10YNominalPct:    brief.KeyMetrics.Yield10YNominalPct,
			Yield10YRealPct:       brief.KeyMetrics.Yield10YRealPct,
			Breakeven10YPct:       brief.KeyMetrics.Breakeven10YPct,
			CotDate:               brief.KeyMetrics.CotDate,
			CotMMNet:              brief.KeyMetrics.CotMMNet,
			CotOpenInterest:       brief.KeyMetrics.CotOpenInterest,
			CotMMNetRatioPct:      brief.KeyMetrics.CotMMNetRatioPct,
		},
		OfficialAccountReply: brief.OfficialAccountReply,
		CommunityBrief:       brief.CommunityBrief,
	})
}

func extractInternalToken(c *gin.Context) string {
	if token := strings.TrimSpace(c.GetHeader("X-Macro-Internal-Token")); token != "" {
		return token
	}
	authHeader := strings.TrimSpace(c.GetHeader("Authorization"))
	if len(authHeader) > len("Bearer ") && strings.EqualFold(authHeader[:len("Bearer ")], "Bearer ") {
		return strings.TrimSpace(authHeader[len("Bearer "):])
	}
	return ""
}

func (h *Handler) TemperatureHistory(c *gin.Context) {
	rng, points, err := h.query.GetTemperatureHistory(c.Request.Context(), c.Query("range"))
	if err != nil {
		sharedhttpapi.WriteError(c, err)
		return
	}
	out := make([]TemperatureHistoryPointResponse, 0, len(points))
	for _, pt := range points {
		out = append(out, TemperatureHistoryPointResponse{
			Date:         domain.FormatDate(pt.Date),
			Score:        pt.Score,
			Level:        pt.Level,
			GoldPriceUSD: pt.GoldPriceUSD,
		})
	}
	sharedhttpapi.WriteSuccess(c, TemperatureHistoryResponse{
		Range:        string(rng),
		ModelVersion: domain.ModelVersionV1,
		Points:       out,
	})
}

func (h *Handler) Treasury(c *gin.Context) {
	dash, err := h.query.GetTreasuryDashboard(c.Request.Context(), c.Query("range"))
	if err != nil {
		sharedhttpapi.WriteError(c, err)
		return
	}
	cards := make([]IndicatorSummaryResponse, 0, len(dash.Cards))
	for _, card := range dash.Cards {
		cards = append(cards, toIndicatorSummaryDTO(card))
	}
	sharedhttpapi.WriteSuccess(c, TreasuryResponse{
		AsOf: dash.AsOf,
		Summary: TreasurySummaryResponse{
			TotalDebtTrillionUSD:  dash.Summary.TotalDebtTrillionUSD,
			DebtChangeYoYTrillion: dash.Summary.DebtChangeYoYTrillion,
			DebtToGDPPct:          dash.Summary.DebtToGDPPct,
			InterestToRevenuePct:  dash.Summary.InterestToRevenuePct,
			DeficitToGDPPct:       dash.Summary.DeficitToGDPPct,
			FiscalStressAsOf:      formatDatePtr(dash.Summary.FiscalStressAsOf),
			InterestRatioAsOf:     formatDatePtr(dash.Summary.InterestRatioAsOf),
			DebtToGDPAsOf:         formatDatePtr(dash.Summary.DebtToGDPAsOf),
			DeficitToGDPAsOf:      formatDatePtr(dash.Summary.DeficitToGDPAsOf),
			FiscalLevel:           domain.FiscalLevel(dash.Summary.FiscalStressScore),
			RealYieldLevel:        domain.RealYieldLevel(dash.Summary.Yield10YRealPct),
			FiscalStressScore:     dash.Summary.FiscalStressScore,
			Yield10YNominalPct:    dash.Summary.Yield10YNominalPct,
			Yield2YNominalPct:     dash.Summary.Yield2YNominalPct,
			Spread10Y2YPct:        dash.Summary.Spread10Y2YPct,
			Yield10YRealPct:       dash.Summary.Yield10YRealPct,
			Breakeven10YPct:       dash.Summary.Breakeven10YPct,
			TLTPrice:              dash.Summary.TLTPrice,
			GoldImpactNote:        dash.Summary.GoldImpactNote,
		},
		Cards:              cards,
		DebtSeries:         toDateValuePoints(dash.DebtSeries),
		RealYieldSeries:    toDateValuePoints(dash.RealYieldSeries),
		NominalYieldSeries: toDateValuePoints(dash.NominalYieldSeries),
	})
}

func (h *Handler) Indicators(c *gin.Context) {
	sections, err := h.query.ListIndicators(c.Request.Context(), c.Query("section"), c.Query("view"))
	if err != nil {
		sharedhttpapi.WriteError(c, err)
		return
	}
	out := make([]SectionIndicatorsResponse, 0, len(sections))
	for _, sec := range sections {
		cards := make([]IndicatorSummaryResponse, 0, len(sec.Indicators))
		for _, item := range sec.Indicators {
			cards = append(cards, toIndicatorSummaryDTO(item))
		}
		out = append(out, SectionIndicatorsResponse{
			ScoreBasis: sec.ScoreBasis, Kind: sec.Kind, Score: sec.Score, Level: sec.Level, Count: sec.Count,
			ID:          sec.Section.ID,
			NameZh:      sec.Section.NameZh,
			Description: sec.Section.Description,
			Indicators:  cards,
		})
	}
	sharedhttpapi.WriteSuccess(c, IndicatorsListResponse{Sections: out})
}

func (h *Handler) IndicatorDetail(c *gin.Context) {
	detail, err := h.query.GetIndicatorDetail(c.Request.Context(), c.Param("series_id"), c.Query("range"))
	if err != nil {
		sharedhttpapi.WriteError(c, err)
		return
	}
	summary := toIndicatorSummaryDTO(detail.Summary)
	percentiles := make([]PercentileResponse, 0, len(detail.Percentiles))
	for _, p := range detail.Percentiles {
		percentiles = append(percentiles, PercentileResponse{
			Window:           p.Window,
			Percentile:       p.Percentile,
			ObservationCount: p.ObservationCount,
		})
	}
	sharedhttpapi.WriteSuccess(c, IndicatorDetailResponse{
		SeriesID:                 summary.SeriesID,
		NameZh:                   summary.NameZh,
		Section:                  summary.Section,
		Unit:                     summary.Unit,
		Frequency:                summary.Frequency,
		Source:                   summary.Source,
		GoldRelation:             summary.GoldRelation,
		PlainNote:                summary.PlainNote,
		LatestDate:               summary.LatestDate,
		LatestValue:              summary.LatestValue,
		Change5D:                 summary.Change5D,
		Change20D:                summary.Change20D,
		Change3M:                 summary.Change3M,
		ChangeYoY:                summary.ChangeYoY,
		Percentile3Y:             summary.Percentile3Y,
		IndicatorMetricsResponse: summary.IndicatorMetricsResponse, Sparkline: summary.Sparkline,
		Range:        string(detail.Range),
		Percentiles:  percentiles,
		LastSyncedAt: formatRFC3339Ptr(detail.LastSyncedAt),
		SyncStatus:   detail.SyncStatus,
		Observations: toDateValuePoints(detail.Observations),
	})
}

func (h *Handler) GoldCot(c *gin.Context) {
	cot, err := h.query.GetGoldCot(c.Request.Context(), c.Query("range"))
	if err != nil {
		sharedhttpapi.WriteError(c, err)
		return
	}
	var latest *CotPointResponse
	if cot.Latest != nil {
		dto := toCotPointDTO(*cot.Latest)
		latest = &dto
	}
	points := make([]CotPointResponse, 0, len(cot.Points))
	for _, pt := range cot.Points {
		points = append(points, toCotPointDTO(pt))
	}
	var summary *CotSummaryResponse
	if cot.Summary != nil {
		summary = &CotSummaryResponse{
			MMNetChange1W:          cot.Summary.MMNetChange1W,
			MMNetTonnes:            cot.Summary.MMNetTonnes,
			MMNetRatioPercentile3Y: cot.Summary.MMNetRatioPercentile3Y,
			PercentileWindow:       cot.Summary.PercentileWindow,
			PercentileValue:        cot.Summary.PercentileValue,
			PercentileObsCount:     cot.Summary.PercentileObsCount,
			CrowdingLevel:          cot.Summary.CrowdingLevel,
		}
	}
	sharedhttpapi.WriteSuccess(c, GoldCotResponse{
		SeriesID: cot.SeriesID,
		Range:    string(cot.Range),
		Latest:   latest,
		Summary:  summary,
		Points:   points,
	})
}

func (h *Handler) SyncStatus(c *gin.Context) {
	status, err := h.query.GetSyncStatus(c.Request.Context())
	if err != nil {
		sharedhttpapi.WriteError(c, err)
		return
	}
	sharedhttpapi.WriteSuccess(c, toSyncStatusResponse(status))
}

func toSyncStatusResponse(status domain.SyncStatusOverview) SyncStatusResponse {
	states := make([]SyncStateResponse, 0, len(status.States))
	for _, st := range status.States {
		usageTags := st.UsageTags
		if usageTags == nil {
			usageTags = []string{}
		}
		states = append(states, SyncStateResponse{
			SeriesID:           st.SeriesID,
			NameZh:             st.NameZh,
			Section:            st.Section,
			SectionNameZh:      st.SectionNameZh,
			Frequency:          st.Frequency,
			Unit:               st.Unit,
			Source:             st.Source,
			UsageTags:          usageTags,
			IsCore:             st.IsCore,
			Status:             st.Status,
			Freshness:          st.Freshness,
			LagDays:            st.LagDays,
			StaleThresholdDays: st.StaleThresholdDays,
			LastSyncedAt:       formatRFC3339Ptr(st.LastSyncedAt),
			LastSuccessAt:      formatRFC3339Ptr(st.LastSuccessAt),
			LastError:          st.LastError,
			RowCount:           st.RowCount,
			LatestObsDate:      formatDatePtr(st.LatestObsDate),
		})
	}
	return SyncStatusResponse{
		TotalSeries:     status.TotalSeries,
		OKCount:         status.OKCount,
		DegradedCount:   status.DegradedCount,
		ErrorCount:      status.ErrorCount,
		SkippedCount:    status.SkippedCount,
		PendingCount:    status.PendingCount,
		FreshCount:      status.FreshCount,
		StaleCount:      status.StaleCount,
		Syncing:         status.Syncing,
		LastSyncedAt:    formatRFC3339Ptr(status.LastSyncedAt),
		LastTriggeredAt: formatRFC3339Ptr(status.LastTriggeredAt),
		States:          states,
	}
}

func toIndicatorSummaryDTO(s domain.IndicatorSummary) IndicatorSummaryResponse {
	spark := s.Sparkline
	if spark == nil {
		spark = []float64{}
	}
	metrics := IndicatorMetricsResponse{PercentileWindow: s.PercentileWindow, PercentileValue: s.PercentileValue, PercentileObsCount: s.PercentileObsCount}
	for _, p := range s.Changes.Periods {
		metrics.ChangePeriods = append(metrics.ChangePeriods, ChangePeriodResponse{p.Window, p.LabelZh, p.Value, domain.FormatDate(p.BaseDate)})
	}
	if len(metrics.ChangePeriods) > 0 {
		metrics.PrimaryChange = &metrics.ChangePeriods[0]
	}
	return IndicatorSummaryResponse{IndicatorMetricsResponse: metrics,
		SeriesID:     s.Meta.SeriesID,
		NameZh:       s.Meta.NameZh,
		Section:      s.Meta.Section,
		Unit:         s.Meta.Unit,
		Frequency:    s.Meta.Frequency,
		Source:       s.Meta.Source,
		GoldRelation: s.Meta.GoldRelation,
		PlainNote:    s.Meta.PlainNote,
		LatestDate:   formatDatePtr(s.LatestDate),
		LatestValue:  s.LatestValue,
		Change5D:     s.Changes.Change5D,
		Change20D:    s.Changes.Change20D,
		Change3M:     s.Changes.Change3M,
		ChangeYoY:    s.Changes.ChangeYoY,
		Percentile3Y: s.Percentile3Y,
		Sparkline:    spark,
	}
}

func toDateValuePoints(obs []domain.Observation) []DateValuePointResponse {
	out := make([]DateValuePointResponse, 0, len(obs))
	for _, o := range obs {
		out = append(out, DateValuePointResponse{
			Date:  domain.FormatDate(o.Date),
			Value: o.Value,
		})
	}
	return out
}

func toCotPointDTO(c domain.CotObservation) CotPointResponse {
	return CotPointResponse{
		Date:          domain.FormatDate(c.Date),
		MMLong:        c.MMLong,
		MMShort:       c.MMShort,
		MMNet:         c.MMNet,
		SwapLong:      c.SwapLong,
		SwapShort:     c.SwapShort,
		SwapNet:       c.SwapNet,
		OpenInterest:  c.OpenInterest,
		MMNetRatioPct: c.MMNetRatioPct(),
	}
}

func formatDatePtr(t *time.Time) *string {
	if t == nil || t.IsZero() {
		return nil
	}
	s := domain.FormatDate(*t)
	return &s
}

func formatRFC3339Ptr(t *time.Time) *string {
	if t == nil || t.IsZero() {
		return nil
	}
	s := t.UTC().Format(time.RFC3339)
	return &s
}
