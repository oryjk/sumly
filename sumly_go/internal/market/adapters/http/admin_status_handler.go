package markethttp

import (
	"context"
	"net/http"
	"time"

	"gitee.com/oryjk/sumly/sumly_go/internal/market/domain"
	sharedhttpapi "gitee.com/oryjk/sumly/sumly_go/internal/shared/adapters/httpapi"
	sharedhttp "gitee.com/oryjk/sumly/sumly_go/internal/shared/http"
	"github.com/gin-gonic/gin"
)

// AdminMarketStatusUseCase 定义管理台「数据管理 · 行情健康」只读查询用例。
type AdminMarketStatusUseCase interface {
	Status(ctx context.Context) (domain.AdminMarketStatus, error)
}

// AdminStatusRouteConfig 提供管理台路由的管理员鉴权中间件；缺失时 fail-closed 返回 503。
type AdminStatusRouteConfig struct {
	AuthMiddleware gin.HandlerFunc
}

// AdminStatusHandler 适配 /api/v1/admin/data/market-status HTTP 路由。
type AdminStatusHandler struct {
	service AdminMarketStatusUseCase
}

func NewAdminStatusHandler(service AdminMarketStatusUseCase) *AdminStatusHandler {
	return &AdminStatusHandler{service: service}
}

func (h *AdminStatusHandler) RegisterAdminRoutes(group *gin.RouterGroup, cfg AdminStatusRouteConfig) {
	data := group.Group("/data")
	data.Use(func(c *gin.Context) {
		c.Header("Cache-Control", "no-store")
		c.Next()
	})
	data.Use(adminStatusMiddlewareOrUnavailable(cfg.AuthMiddleware))
	data.GET("/market-status", h.marketStatus)
}

func adminStatusMiddlewareOrUnavailable(middleware gin.HandlerFunc) gin.HandlerFunc {
	if middleware != nil {
		return middleware
	}
	return adminStatusNotConfigured
}

func adminStatusNotConfigured(c *gin.Context) {
	c.AbortWithStatusJSON(http.StatusServiceUnavailable, sharedhttp.Response[any]{
		Code:    http.StatusServiceUnavailable,
		Message: "admin api is not configured",
		Data:    nil,
	})
}

type AdminMarketStatusResponse struct {
	CheckedAt     string                          `json:"checked_at"`
	TotalFeeds    int                             `json:"total_feeds"`
	HealthyCount  int                             `json:"healthy_count"`
	DegradedCount int                             `json:"degraded_count"`
	StaleCount    int                             `json:"stale_count"`
	ErrorCount    int                             `json:"error_count"`
	Instruments   []AdminMarketInstrumentResponse `json:"instruments"`
	StaticFeeds   []AdminMarketFeedResponse       `json:"static_feeds"`
}

type AdminMarketInstrumentResponse struct {
	ID           string                    `json:"id"`
	Name         string                    `json:"name"`
	Symbol       string                    `json:"symbol"`
	Unit         string                    `json:"unit"`
	UsedByIOS    bool                      `json:"used_by_ios"`
	Trading      bool                      `json:"trading"`
	SessionLabel string                    `json:"session_label"`
	Feeds        []AdminMarketFeedResponse `json:"feeds"`
}

type AdminMarketFeedResponse struct {
	ID                  string   `json:"id"`
	InstrumentID        string   `json:"instrument_id"`
	InstrumentName      string   `json:"instrument_name"`
	Kind                string   `json:"kind"`
	KindLabel           string   `json:"kind_label"`
	UsedByIOS           bool     `json:"used_by_ios"`
	PrimarySource       string   `json:"primary_source"`
	SecondarySource     string   `json:"secondary_source"`
	ActiveSource        string   `json:"active_source"`
	InFallback          bool     `json:"in_fallback"`
	Status              string   `json:"status"`
	StatusLabel         string   `json:"status_label"`
	StatusReason        string   `json:"status_reason"`
	Trading             bool     `json:"trading"`
	LatestValue         *float64 `json:"latest_value"`
	Unit                string   `json:"unit"`
	LatestDataAt        *string  `json:"latest_data_at"`
	LatestDataDate      string   `json:"latest_data_date"`
	LastSyncedAt        *string  `json:"last_synced_at"`
	LagSeconds          *int64   `json:"lag_seconds"`
	StaleThresholdLabel string   `json:"stale_threshold_label"`
	RowCount            int      `json:"row_count"`
	ConsecutiveFailures int      `json:"consecutive_failures"`
	LastError           string   `json:"last_error"`
	LastAnomalyAt       *string  `json:"last_anomaly_at"`
	LastAnomalyDetail   string   `json:"last_anomaly_detail"`
}

func (h *AdminStatusHandler) marketStatus(c *gin.Context) {
	if h.service == nil {
		adminStatusNotConfigured(c)
		return
	}
	status, err := h.service.Status(c.Request.Context())
	if err != nil {
		sharedhttpapi.WriteError(c, err)
		return
	}
	sharedhttpapi.WriteSuccess(c, toAdminMarketStatusResponse(status))
}

func toAdminMarketStatusResponse(status domain.AdminMarketStatus) AdminMarketStatusResponse {
	instruments := make([]AdminMarketInstrumentResponse, 0, len(status.Instruments))
	for _, inst := range status.Instruments {
		feeds := make([]AdminMarketFeedResponse, 0, len(inst.Feeds))
		for _, f := range inst.Feeds {
			feeds = append(feeds, toAdminMarketFeedResponse(f))
		}
		instruments = append(instruments, AdminMarketInstrumentResponse{
			ID:           inst.ID,
			Name:         inst.Name,
			Symbol:       inst.Symbol,
			Unit:         inst.Unit,
			UsedByIOS:    inst.UsedByIOS,
			Trading:      inst.Trading,
			SessionLabel: inst.SessionLabel,
			Feeds:        feeds,
		})
	}

	staticFeeds := make([]AdminMarketFeedResponse, 0, len(status.StaticFeeds))
	for _, f := range status.StaticFeeds {
		staticFeeds = append(staticFeeds, toAdminMarketFeedResponse(f))
	}

	checkedAt := ""
	if !status.CheckedAt.IsZero() {
		checkedAt = status.CheckedAt.UTC().Format(time.RFC3339)
	}

	return AdminMarketStatusResponse{
		CheckedAt:     checkedAt,
		TotalFeeds:    status.TotalFeeds,
		HealthyCount:  status.HealthyCount,
		DegradedCount: status.DegradedCount,
		StaleCount:    status.StaleCount,
		ErrorCount:    status.ErrorCount,
		Instruments:   instruments,
		StaticFeeds:   staticFeeds,
	}
}

func toAdminMarketFeedResponse(f domain.MarketFeedItem) AdminMarketFeedResponse {
	return AdminMarketFeedResponse{
		ID:                  f.ID,
		InstrumentID:        f.InstrumentID,
		InstrumentName:      f.InstrumentName,
		Kind:                f.Kind,
		KindLabel:           f.KindLabel,
		UsedByIOS:           f.UsedByIOS,
		PrimarySource:       f.PrimarySource,
		SecondarySource:     f.SecondarySource,
		ActiveSource:        f.ActiveSource,
		InFallback:          f.InFallback,
		Status:              f.Status,
		StatusLabel:         f.StatusLabel,
		StatusReason:        f.StatusReason,
		Trading:             f.Trading,
		LatestValue:         cloneFloat64Ptr(f.LatestValue),
		Unit:                f.Unit,
		LatestDataAt:        formatOptionalUTCRFC3339(f.LatestDataAt),
		LatestDataDate:      f.LatestDataDate,
		LastSyncedAt:        formatOptionalUTCRFC3339(f.LastSyncedAt),
		LagSeconds:          cloneInt64Ptr(f.LagSeconds),
		StaleThresholdLabel: f.StaleThresholdLabel,
		RowCount:            f.RowCount,
		ConsecutiveFailures: f.ConsecutiveFailures,
		LastError:           f.LastError,
		LastAnomalyAt:       formatOptionalUTCRFC3339(f.LastAnomalyAt),
		LastAnomalyDetail:   f.LastAnomalyDetail,
	}
}

func formatOptionalUTCRFC3339(t *time.Time) *string {
	if t == nil || t.IsZero() {
		return nil
	}
	s := t.UTC().Format(time.RFC3339)
	return &s
}

func cloneFloat64Ptr(src *float64) *float64 {
	if src == nil {
		return nil
	}
	v := *src
	return &v
}

func cloneInt64Ptr(src *int64) *int64 {
	if src == nil {
		return nil
	}
	v := *src
	return &v
}
