package macrohttp

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"net/http"
	"strconv"
	"strings"

	"gitee.com/oryjk/sumly/sumly_go/internal/macro/application"
	"gitee.com/oryjk/sumly/sumly_go/internal/macro/domain"
	"gitee.com/oryjk/sumly/sumly_go/internal/macro/ports"
	sharedhttpapi "gitee.com/oryjk/sumly/sumly_go/internal/shared/adapters/httpapi"
	sharederror "gitee.com/oryjk/sumly/sumly_go/internal/shared/domain"
	sharedhttp "gitee.com/oryjk/sumly/sumly_go/internal/shared/http"
	"github.com/gin-gonic/gin"
)

const maxAdminJSONBodyBytes = 64 * 1024

// AdminUseCase defines the admin-only macro management capabilities exposed over HTTP.
type AdminUseCase interface {
	ListManualSeries(ctx context.Context) ([]application.ManualSeriesView, error)
	UpsertManualObservation(ctx context.Context, actor ports.AdminActor, cmd application.UpsertManualObservationCommand) (application.ManualObservationResult, error)
	DeleteManualObservation(ctx context.Context, actor ports.AdminActor, cmd application.DeleteManualObservationCommand) (application.DeleteManualObservationResult, error)
	GetSyncStatus(ctx context.Context) (domain.SyncStatusOverview, error)
	TriggerSyncNow(ctx context.Context) application.TriggerSyncResult
}

// AdminRouteConfig provides admin auth middleware, password-changed gate, and actor extractor.
// Missing middlewares fail closed with 503.
type AdminRouteConfig struct {
	AuthMiddleware         gin.HandlerFunc
	RequirePasswordChanged gin.HandlerFunc
	AdminFromContext       func(*gin.Context) (ports.AdminActor, bool)
}

// AdminHandler adapts MacroAdminService to /api/v1/admin/macro/* HTTP routes.
type AdminHandler struct {
	service AdminUseCase
}

func NewAdminHandler(service AdminUseCase) *AdminHandler {
	return &AdminHandler{service: service}
}

func (h *AdminHandler) RegisterAdminRoutes(group *gin.RouterGroup, cfg AdminRouteConfig) {
	macro := group.Group("/macro")
	macro.Use(func(c *gin.Context) {
		c.Header("Cache-Control", "no-store")
		c.Next()
	})
	macro.Use(adminMiddlewareOrUnavailable(cfg.AuthMiddleware))
	macro.GET("/manual-series", h.listManualSeries)
	macro.GET("/sync-status", h.syncStatus)

	writeGroup := macro.Group("")
	writeGroup.Use(adminMiddlewareOrUnavailable(cfg.RequirePasswordChanged))
	writeGroup.PUT("/manual-series/:series_id/observations", h.upsertManualObservation(cfg.AdminFromContext))
	writeGroup.DELETE("/manual-series/:series_id/observations/:obs_date", h.deleteManualObservation(cfg.AdminFromContext))
	writeGroup.POST("/sync-now", h.syncNow)
}

func adminMiddlewareOrUnavailable(middleware gin.HandlerFunc) gin.HandlerFunc {
	if middleware != nil {
		return middleware
	}
	return adminNotConfigured
}

func adminNotConfigured(c *gin.Context) {
	c.AbortWithStatusJSON(http.StatusServiceUnavailable, sharedhttp.Response[any]{
		Code:    http.StatusServiceUnavailable,
		Message: "admin api is not configured",
		Data:    nil,
	})
}

type AdminManualObservationItem struct {
	ObsDate     string  `json:"obs_date"`
	PeriodEnd   string  `json:"period_end"`
	ReleaseDate string  `json:"release_date"`
	Value       float64 `json:"value"`
}

type AdminManualSeriesItem struct {
	SeriesID      string                       `json:"series_id"`
	NameZh        string                       `json:"name_zh"`
	Unit          string                       `json:"unit"`
	Frequency     string                       `json:"frequency"`
	LatestObsDate string                       `json:"latest_obs_date"`
	Stale         bool                         `json:"stale"`
	StaleReason   string                       `json:"stale_reason"`
	Observations  []AdminManualObservationItem `json:"observations"`
}

type AdminManualSeriesListResponse struct {
	Series []AdminManualSeriesItem `json:"series"`
}

type UpsertManualObservationRequest struct {
	ObsDate     string   `json:"obs_date"`
	ReleaseDate *string  `json:"release_date"`
	Value       *float64 `json:"value"`
	Note        string   `json:"note"`
}

type UpsertManualObservationResponse struct {
	SeriesID    string  `json:"series_id"`
	ObsDate     string  `json:"obs_date"`
	PeriodEnd   string  `json:"period_end"`
	ReleaseDate string  `json:"release_date"`
	Value       float64 `json:"value"`
	Recomputed  bool    `json:"recomputed"`
}

type DeleteManualObservationRequest struct {
	Note string `json:"note"`
}

type DeleteManualObservationResponse struct {
	SeriesID   string `json:"series_id"`
	ObsDate    string `json:"obs_date"`
	Deleted    bool   `json:"deleted"`
	Recomputed bool   `json:"recomputed"`
}

type TriggerSyncResponse struct {
	Triggered bool   `json:"triggered"`
	Syncing   bool   `json:"syncing"`
	Message   string `json:"message"`
}

func (h *AdminHandler) listManualSeries(c *gin.Context) {
	items, err := h.service.ListManualSeries(c.Request.Context())
	if err != nil {
		sharedhttpapi.WriteError(c, err)
		return
	}
	out := make([]AdminManualSeriesItem, 0, len(items))
	for _, item := range items {
		obsDTO := make([]AdminManualObservationItem, 0, len(item.Observations))
		for _, o := range item.Observations {
			periodEnd := domain.FormatDate(o.PeriodEnd)
			if periodEnd == "" {
				periodEnd = domain.FormatDate(o.ObsDate)
			}
			obsDTO = append(obsDTO, AdminManualObservationItem{
				ObsDate:     domain.FormatDate(o.ObsDate),
				PeriodEnd:   periodEnd,
				ReleaseDate: domain.FormatDate(o.ReleaseDate),
				Value:       o.Value,
			})
		}
		latestObsDate := ""
		if item.LatestObsDate != nil {
			latestObsDate = domain.FormatDate(*item.LatestObsDate)
		}
		out = append(out, AdminManualSeriesItem{
			SeriesID:      item.SeriesID,
			NameZh:        item.NameZh,
			Unit:          item.Unit,
			Frequency:     item.Frequency,
			LatestObsDate: latestObsDate,
			Stale:         item.Stale,
			StaleReason:   item.StaleReason,
			Observations:  obsDTO,
		})
	}
	sharedhttpapi.WriteSuccess(c, AdminManualSeriesListResponse{Series: out})
}

func (h *AdminHandler) upsertManualObservation(adminFromContext func(*gin.Context) (ports.AdminActor, bool)) gin.HandlerFunc {
	return func(c *gin.Context) {
		var req UpsertManualObservationRequest
		if !readAdminJSONBody(c, &req) {
			return
		}
		if req.Value == nil {
			sharedhttpapi.WriteError(c, sharederror.New(sharederror.KindValidation, "value is required"))
			return
		}
		releaseDate := ""
		if req.ReleaseDate != nil {
			releaseDate = *req.ReleaseDate
		}
		result, err := h.service.UpsertManualObservation(c.Request.Context(), adminActor(c, adminFromContext), application.UpsertManualObservationCommand{
			SeriesID:    c.Param("series_id"),
			ObsDate:     req.ObsDate,
			ReleaseDate: releaseDate,
			Value:       *req.Value,
			Note:        req.Note,
		})
		if err != nil {
			sharedhttpapi.WriteError(c, err)
			return
		}
		sharedhttpapi.WriteSuccess(c, UpsertManualObservationResponse{
			SeriesID:    result.SeriesID,
			ObsDate:     domain.FormatDate(result.ObsDate),
			PeriodEnd:   domain.FormatDate(result.PeriodEnd),
			ReleaseDate: domain.FormatDate(result.ReleaseDate),
			Value:       result.Value,
			Recomputed:  result.Recomputed,
		})
	}
}

func (h *AdminHandler) deleteManualObservation(adminFromContext func(*gin.Context) (ports.AdminActor, bool)) gin.HandlerFunc {
	return func(c *gin.Context) {
		note, ok := readDeleteNote(c)
		if !ok {
			return
		}
		result, err := h.service.DeleteManualObservation(c.Request.Context(), adminActor(c, adminFromContext), application.DeleteManualObservationCommand{
			SeriesID: c.Param("series_id"),
			ObsDate:  c.Param("obs_date"),
			Note:     note,
		})
		if err != nil {
			sharedhttpapi.WriteError(c, err)
			return
		}
		sharedhttpapi.WriteSuccess(c, DeleteManualObservationResponse{
			SeriesID:   result.SeriesID,
			ObsDate:    domain.FormatDate(result.ObsDate),
			Deleted:    result.Deleted,
			Recomputed: result.Recomputed,
		})
	}
}

func (h *AdminHandler) syncStatus(c *gin.Context) {
	status, err := h.service.GetSyncStatus(c.Request.Context())
	if err != nil {
		sharedhttpapi.WriteError(c, err)
		return
	}
	sharedhttpapi.WriteSuccess(c, toSyncStatusResponse(status))
}

func (h *AdminHandler) syncNow(c *gin.Context) {
	result := h.service.TriggerSyncNow(c.Request.Context())
	if !result.Configured {
		c.JSON(http.StatusServiceUnavailable, sharedhttp.Response[any]{
			Code:    http.StatusServiceUnavailable,
			Message: "macro sync trigger is not configured",
			Data:    nil,
		})
		return
	}
	if result.RetryAfter > 0 {
		seconds := int(math.Ceil(result.RetryAfter.Seconds()))
		if seconds < 1 {
			seconds = 1
		}
		c.Header("Retry-After", strconv.Itoa(seconds))
		c.JSON(http.StatusTooManyRequests, sharedhttp.Response[any]{
			Code:    http.StatusTooManyRequests,
			Message: fmt.Sprintf("触发过于频繁，请 %d 秒后再试", seconds),
			Data:    nil,
		})
		return
	}
	if !result.Triggered && result.Syncing {
		sharedhttpapi.WriteSuccess(c, TriggerSyncResponse{
			Triggered: false,
			Syncing:   true,
			Message:   "宏观数据正在同步中，请稍后刷新查看最新结果",
		})
		return
	}
	sharedhttpapi.WriteSuccess(c, TriggerSyncResponse{
		Triggered: result.Triggered,
		Syncing:   result.Syncing,
		Message:   "已触发后台宏观全量同步，预计 20–40 秒完成",
	})
}

func adminActor(c *gin.Context, adminFromContext func(*gin.Context) (ports.AdminActor, bool)) ports.AdminActor {
	if adminFromContext == nil {
		return ports.AdminActor{}
	}
	actor, ok := adminFromContext(c)
	if !ok {
		return ports.AdminActor{}
	}
	return actor
}

func readAdminJSONBody(c *gin.Context, target any) bool {
	if c.Request.Body == nil {
		sharedhttpapi.WriteError(c, sharederror.New(sharederror.KindValidation, "request body is required"))
		return false
	}
	body, err := io.ReadAll(io.LimitReader(c.Request.Body, maxAdminJSONBodyBytes+1))
	if err != nil {
		sharedhttpapi.WriteError(c, sharederror.New(sharederror.KindValidation, "failed to read request body"))
		return false
	}
	if len(body) > maxAdminJSONBodyBytes {
		sharedhttpapi.WriteError(c, sharederror.New(sharederror.KindValidation, "request body too large"))
		return false
	}
	if err := json.Unmarshal(body, target); err != nil {
		sharedhttpapi.WriteError(c, sharederror.Wrap(sharederror.KindValidation, "invalid JSON request body", err))
		return false
	}
	return true
}

func readDeleteNote(c *gin.Context) (string, bool) {
	if c.Request.Body != nil {
		body, err := io.ReadAll(io.LimitReader(c.Request.Body, maxAdminJSONBodyBytes+1))
		if err != nil {
			sharedhttpapi.WriteError(c, sharederror.New(sharederror.KindValidation, "failed to read request body"))
			return "", false
		}
		if len(body) > maxAdminJSONBodyBytes {
			sharedhttpapi.WriteError(c, sharederror.New(sharederror.KindValidation, "request body too large"))
			return "", false
		}
		if len(bytes.TrimSpace(body)) > 0 {
			var req DeleteManualObservationRequest
			if err := json.Unmarshal(body, &req); err != nil {
				sharedhttpapi.WriteError(c, sharederror.Wrap(sharederror.KindValidation, "invalid JSON request body", err))
				return "", false
			}
			if strings.TrimSpace(req.Note) != "" {
				return req.Note, true
			}
		}
	}
	return c.Query("note"), true
}
