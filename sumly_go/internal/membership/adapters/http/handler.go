package membershiphttp

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"

	"gitee.com/oryjk/sumly/sumly_go/internal/membership/application"
	"gitee.com/oryjk/sumly/sumly_go/internal/membership/domain"
	"gitee.com/oryjk/sumly/sumly_go/internal/membership/ports"
	sharedhttpapi "gitee.com/oryjk/sumly/sumly_go/internal/shared/adapters/httpapi"
	sharederror "gitee.com/oryjk/sumly/sumly_go/internal/shared/domain"
	sharedhttp "gitee.com/oryjk/sumly/sumly_go/internal/shared/http"
	"github.com/gin-gonic/gin"
)

// maxJSONRequestBodyBytes 是 JSON 请求体的大小上限，与 feedback handler 相同。
const maxJSONRequestBodyBytes = 64 * 1024

// UseCase 定义 HTTP 层依赖的会员赠送管理能力。
type UseCase interface {
	SetGrant(ctx context.Context, userID int64, actor ports.Actor, cmd application.SetGrantCommand) (domain.Grant, error)
	Revoke(ctx context.Context, userID int64, actor ports.Actor, cmd application.RevokeCommand) (domain.Grant, error)
}

// AdminRouteConfig 由调用方提供管理员鉴权中间件、「已改密」闸门与身份提取函数。
// 两个中间件任一缺失时，写接口一律返回 503，不放行。
type AdminRouteConfig struct {
	AuthMiddleware         gin.HandlerFunc
	RequirePasswordChanged gin.HandlerFunc
	AdminFromContext       func(*gin.Context) (ports.Actor, bool)
}

// Handler 把会员赠送与撤销用例适配为管理端 HTTP 接口。
type Handler struct {
	useCase UseCase
}

func NewHandler(useCase UseCase) *Handler {
	return &Handler{useCase: useCase}
}

// RegisterAdminRoutes 注册两条管理写接口：赠送或修改赠送、撤销赠送。
// 两条接口都要求管理员鉴权与已修改初始密码。
func (h *Handler) RegisterAdminRoutes(group *gin.RouterGroup, cfg AdminRouteConfig) {
	protected := group.Group("")
	// 响应带有用户数据，任何响应（包括鉴权与闸门中间件写出的错误）都不得被缓存。
	protected.Use(func(c *gin.Context) {
		c.Header("Cache-Control", "no-store")
		c.Next()
	})
	protected.Use(adminMiddlewareOrUnavailable(cfg.AuthMiddleware))
	protected.Use(adminMiddlewareOrUnavailable(cfg.RequirePasswordChanged))
	protected.PUT("/users/:id/membership-grant", h.setGrant(cfg.AdminFromContext))
	protected.POST("/users/:id/membership-grant/revoke", h.revoke(cfg.AdminFromContext))
}

// adminMiddlewareOrUnavailable 返回调用方提供的中间件；没有提供时返回明确拒绝的 503（fail-closed）。
func adminMiddlewareOrUnavailable(middleware gin.HandlerFunc) gin.HandlerFunc {
	if middleware != nil {
		return middleware
	}
	return adminNotConfigured
}

// adminNotConfigured 是 fail-closed 的兜底：未提供管理员鉴权或「已改密」闸门时明确返回 503，绝不放行。
func adminNotConfigured(c *gin.Context) {
	c.AbortWithStatusJSON(http.StatusServiceUnavailable, sharedhttp.Response[any]{
		Code:    http.StatusServiceUnavailable,
		Message: "admin api is not configured",
		Data:    nil,
	})
}

// SetGrantRequest 是赠送接口的请求体；ExpiresAt 省略或为 null 表示永久。
type SetGrantRequest struct {
	ExpiresAt *string `json:"expires_at"`
	Reason    string  `json:"reason"`
}

// RevokeRequest 是撤销接口的请求体。
type RevokeRequest struct {
	Reason string `json:"reason"`
}

// grantResponse 是两个写接口返回的 data，与用户详情里的 membership 对象结构相同。
type grantResponse struct {
	Source    string  `json:"source"`
	State     string  `json:"state"`
	GrantedAt string  `json:"granted_at"`
	ExpiresAt *string `json:"expires_at"`
	RevokedAt *string `json:"revoked_at"`
	Reason    string  `json:"reason"`
}

// setGrant 处理赠送或修改赠送：原因与到期时间是否合法由用例校验，这里只做协议解析。
func (h *Handler) setGrant(adminFromContext func(*gin.Context) (ports.Actor, bool)) gin.HandlerFunc {
	return func(c *gin.Context) {
		userID, ok := userIDFromPath(c)
		if !ok {
			return
		}
		var req SetGrantRequest
		if !readJSONBody(c, &req) {
			return
		}
		expiresAt, err := parseExpiresAt(req.ExpiresAt)
		if err != nil {
			sharedhttpapi.WriteError(c, err)
			return
		}

		grant, err := h.useCase.SetGrant(c.Request.Context(), userID, adminActor(c, adminFromContext), application.SetGrantCommand{
			ExpiresAt: expiresAt,
			Reason:    req.Reason,
		})
		if err != nil {
			sharedhttpapi.WriteError(c, err)
			return
		}
		sharedhttpapi.WriteSuccess(c, toGrantResponse(grant))
	}
}

// revoke 处理撤销赠送；没有有效赠送时用例返回 ErrNoActiveGrant，按 Kind 映射为 409。
func (h *Handler) revoke(adminFromContext func(*gin.Context) (ports.Actor, bool)) gin.HandlerFunc {
	return func(c *gin.Context) {
		userID, ok := userIDFromPath(c)
		if !ok {
			return
		}
		var req RevokeRequest
		if !readJSONBody(c, &req) {
			return
		}

		grant, err := h.useCase.Revoke(c.Request.Context(), userID, adminActor(c, adminFromContext), application.RevokeCommand{
			Reason: req.Reason,
		})
		if err != nil {
			sharedhttpapi.WriteError(c, err)
			return
		}
		sharedhttpapi.WriteSuccess(c, toGrantResponse(grant))
	}
}

// parseExpiresAt 把请求里的 expires_at 解析为时间；省略或为 null 表示永久（nil）。
func parseExpiresAt(raw *string) (*time.Time, error) {
	if raw == nil {
		return nil, nil
	}
	parsed, err := time.Parse(time.RFC3339, *raw)
	if err != nil {
		return nil, sharederror.Wrap(sharederror.KindValidation, "expires_at must be an RFC 3339 timestamp", err)
	}
	return &parsed, nil
}

// adminActor 取管理员身份；未提供提取函数或取不到时返回空的 Actor，
// 不拒绝请求（鉴权已由中间件完成）。
func adminActor(c *gin.Context, adminFromContext func(*gin.Context) (ports.Actor, bool)) ports.Actor {
	if adminFromContext == nil {
		return ports.Actor{}
	}
	actor, ok := adminFromContext(c)
	if !ok {
		return ports.Actor{}
	}
	return actor
}

// userIDFromPath 解析路径参数 :id；不是正整数时写出 400。
func userIDFromPath(c *gin.Context) (int64, bool) {
	userID, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || userID <= 0 {
		writeStatusError(c, http.StatusBadRequest, "invalid user id")
		return 0, false
	}
	return userID, true
}

// readJSONBody 读取并解析不超过 maxJSONRequestBodyBytes 的 JSON 请求体；
// 失败时写出 422 并返回 false。
func readJSONBody(c *gin.Context, target any) bool {
	body, err := io.ReadAll(io.LimitReader(c.Request.Body, maxJSONRequestBodyBytes+1))
	if err != nil {
		sharedhttpapi.WriteError(c, sharederror.New(sharederror.KindValidation, "failed to read request body"))
		return false
	}
	if len(body) > maxJSONRequestBodyBytes {
		sharedhttpapi.WriteError(c, sharederror.New(sharederror.KindValidation, "request body too large"))
		return false
	}
	if err := json.Unmarshal(body, target); err != nil {
		sharedhttpapi.WriteError(c, sharederror.Wrap(sharederror.KindValidation, "invalid JSON request body", err))
		return false
	}
	return true
}

func toGrantResponse(grant domain.Grant) grantResponse {
	return grantResponse{
		Source:    domain.SourceGrant,
		State:     string(grant.StateAt(time.Now())),
		GrantedAt: grant.GrantedAt.UTC().Format(time.RFC3339),
		ExpiresAt: formatOptionalRFC3339(grant.ExpiresAt),
		RevokedAt: formatOptionalRFC3339(grant.RevokedAt),
		Reason:    grant.Reason,
	}
}

func formatOptionalRFC3339(t *time.Time) *string {
	if t == nil {
		return nil
	}
	formatted := t.UTC().Format(time.RFC3339)
	return &formatted
}

func writeStatusError(c *gin.Context, status int, message string) {
	c.JSON(status, sharedhttp.Response[any]{
		Code:    status,
		Message: message,
		Data:    nil,
	})
}
