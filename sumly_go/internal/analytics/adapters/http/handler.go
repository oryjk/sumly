package analyticshttp

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"

	"gitee.com/oryjk/sumly/sumly_go/internal/analytics/application"
	"gitee.com/oryjk/sumly/sumly_go/internal/analytics/domain"
	sharedhttpapi "gitee.com/oryjk/sumly/sumly_go/internal/shared/adapters/httpapi"
	sharederror "gitee.com/oryjk/sumly/sumly_go/internal/shared/domain"
	sharedhttp "gitee.com/oryjk/sumly/sumly_go/internal/shared/http"
	"github.com/gin-gonic/gin"
)

const (
	maxEventRequestBodyBytes = 4 * 1024
	defaultEventRateLimit    = 120
	defaultEventRateWindow   = time.Minute
)

type UseCase interface {
	TrackEvent(ctx context.Context, cmd application.TrackEventCommand) error
	GetSummary(ctx context.Context, days int) (domain.Summary, error)
}

type AdminRouteConfig struct {
	AuthMiddleware         gin.HandlerFunc
	RequirePasswordChanged gin.HandlerFunc
}

type HandlerOptions struct {
	EventRateLimiter *sharedhttpapi.RateLimiter
}

type Handler struct {
	useCase          UseCase
	eventRateLimiter *sharedhttpapi.RateLimiter
}

func NewHandler(useCase UseCase) *Handler {
	return NewHandlerWithOptions(useCase, HandlerOptions{})
}

func NewHandlerWithOptions(useCase UseCase, opts HandlerOptions) *Handler {
	limiter := opts.EventRateLimiter
	if limiter == nil {
		limiter = sharedhttpapi.NewRateLimiter(sharedhttpapi.RateLimitOptions{
			Limit:  defaultEventRateLimit,
			Window: defaultEventRateWindow,
		})
	}
	return &Handler{
		useCase:          useCase,
		eventRateLimiter: limiter,
	}
}

func (h *Handler) RegisterPublicRoutes(group *gin.RouterGroup) {
	group.POST("/events", h.eventRateLimiter.Middleware(), h.TrackEvent)
}

func adminNotConfigured(c *gin.Context) {
	c.AbortWithStatusJSON(http.StatusServiceUnavailable, sharedhttp.Response[any]{
		Code:    http.StatusServiceUnavailable,
		Message: "admin api is not configured",
		Data:    nil,
	})
}

func (h *Handler) RegisterAdminRoutes(group *gin.RouterGroup, cfg AdminRouteConfig) {
	authMW := cfg.AuthMiddleware
	if authMW == nil {
		// Fail-closed：未提供管理员鉴权中间件时明确返回 503，绝不裸奔放行。
		authMW = adminNotConfigured
	}
	passwordGateMW := cfg.RequirePasswordChanged
	if passwordGateMW == nil {
		// Fail-closed：未提供「已改密」闸门中间件时明确返回 503，绝不静默跳过校验。
		passwordGateMW = adminNotConfigured
	}

	protected := group.Group("")
	protected.Use(authMW)
	protected.GET("/analytics/summary", passwordGateMW, h.GetSummary)
}

type trackEventRequest struct {
	InstallID  string            `json:"install_id"`
	Event      string            `json:"event"`
	Platform   string            `json:"platform"`
	AppVersion string            `json:"app_version"`
	Language   string            `json:"language"`
	Props      map[string]string `json:"props"`
}

type trackEventResponse struct {
	Accepted bool `json:"accepted"`
}

type eventSummaryItemResponse struct {
	Event          string `json:"event"`
	Count          int64  `json:"count"`
	UniqueInstalls int64  `json:"unique_installs"`
}

type summaryResponse struct {
	Days           int                        `json:"days"`
	TotalEvents    int64                      `json:"total_events"`
	UniqueInstalls int64                      `json:"unique_installs"`
	ByEvent        []eventSummaryItemResponse `json:"by_event"`
}

func (h *Handler) TrackEvent(c *gin.Context) {
	if c.Request.Body == nil {
		sharedhttpapi.WriteError(c, sharederror.New(sharederror.KindValidation, "request body is required"))
		return
	}

	body, err := io.ReadAll(io.LimitReader(c.Request.Body, maxEventRequestBodyBytes+1))
	if err != nil {
		sharedhttpapi.WriteError(c, sharederror.New(sharederror.KindValidation, "failed to read request body"))
		return
	}
	if len(body) > maxEventRequestBodyBytes {
		c.JSON(http.StatusRequestEntityTooLarge, sharedhttp.Response[any]{
			Code:    http.StatusRequestEntityTooLarge,
			Message: "request body too large",
			Data:    nil,
		})
		return
	}

	var req trackEventRequest
	if err := json.Unmarshal(body, &req); err != nil {
		sharedhttpapi.WriteError(c, sharederror.Wrap(sharederror.KindValidation, "invalid JSON request body", err))
		return
	}

	err = h.useCase.TrackEvent(c.Request.Context(), application.TrackEventCommand{
		InstallID:  req.InstallID,
		Event:      req.Event,
		Platform:   req.Platform,
		AppVersion: req.AppVersion,
		Language:   req.Language,
		Props:      req.Props,
	})
	if err != nil {
		sharedhttpapi.WriteError(c, err)
		return
	}

	sharedhttpapi.WriteSuccess(c, trackEventResponse{Accepted: true})
}

func (h *Handler) GetSummary(c *gin.Context) {
	c.Header("Cache-Control", "no-store")

	days := domain.DefaultSummaryDays
	if raw := strings.TrimSpace(c.Query("days")); raw != "" {
		parsed, err := strconv.Atoi(raw)
		if err != nil {
			sharedhttpapi.WriteError(c, sharederror.New(sharederror.KindValidation, "days must be an integer"))
			return
		}
		days = domain.ClampSummaryDays(parsed)
	}

	summary, err := h.useCase.GetSummary(c.Request.Context(), days)
	if err != nil {
		sharedhttpapi.WriteError(c, err)
		return
	}

	byEvent := make([]eventSummaryItemResponse, 0, len(summary.ByEvent))
	for _, item := range summary.ByEvent {
		byEvent = append(byEvent, eventSummaryItemResponse{
			Event:          string(item.Event),
			Count:          item.Count,
			UniqueInstalls: item.UniqueInstalls,
		})
	}

	sharedhttpapi.WriteSuccess(c, summaryResponse{
		Days:           summary.Days,
		TotalEvents:    summary.TotalEvents,
		UniqueInstalls: summary.UniqueInstalls,
		ByEvent:        byEvent,
	})
}
