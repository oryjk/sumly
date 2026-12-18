package userhttp

import (
	"context"
	"net/http"
	"strconv"
	"strings"
	"time"

	membershipdomain "gitee.com/oryjk/sumly/sumly_go/internal/membership/domain"
	sharedhttpapi "gitee.com/oryjk/sumly/sumly_go/internal/shared/adapters/httpapi"
	sharedhttp "gitee.com/oryjk/sumly/sumly_go/internal/shared/http"
	"gitee.com/oryjk/sumly/sumly_go/internal/user/domain"
	"github.com/gin-gonic/gin"
)

// AdminUsers 定义 HTTP 层依赖的管理端用户只读查询能力。
type AdminUsers interface {
	ListAdmin(context.Context, domain.AdminListFilter) (domain.AdminListResult, error)
	GetAdmin(context.Context, int64) (domain.AdminUserDetail, error)
}

// AdminRouteConfig 由调用方提供管理员鉴权中间件。
type AdminRouteConfig struct {
	AuthMiddleware gin.HandlerFunc
}

// AdminHandler 把管理端的用户列表与详情查询适配为 HTTP 接口。
type AdminHandler struct {
	users AdminUsers
}

func NewAdminHandler(users AdminUsers) *AdminHandler {
	return &AdminHandler{users: users}
}

// RegisterAdminRoutes 注册两条管理端只读接口：用户列表与用户详情。
// 两条接口只要求管理员会话鉴权，不要求已修改初始密码。
func (h *AdminHandler) RegisterAdminRoutes(group *gin.RouterGroup, cfg AdminRouteConfig) {
	authMW := cfg.AuthMiddleware
	if authMW == nil {
		// Fail-closed：未提供管理员鉴权中间件时明确返回 503，绝不裸奔放行。
		authMW = func(c *gin.Context) {
			c.AbortWithStatusJSON(http.StatusServiceUnavailable, sharedhttp.Response[any]{
				Code:    http.StatusServiceUnavailable,
				Message: "admin api is not configured",
				Data:    nil,
			})
		}
	}

	protected := group.Group("")
	// 响应带有用户资料，任何响应（包括鉴权中间件写出的错误）都不得被缓存。
	protected.Use(func(c *gin.Context) {
		c.Header("Cache-Control", "no-store")
		c.Next()
	})
	protected.Use(authMW)
	protected.GET("/users", h.listAdmin)
	protected.GET("/users/:id", h.getAdmin)
}

// listAdmin 处理用户列表：分页参数在这里解析，筛选条件归一化一次后原样交给用例，
// 响应里的 limit、offset 回显的是归一化之后的结果。
func (h *AdminHandler) listAdmin(c *gin.Context) {
	limit, offset, ok := adminPaging(c)
	if !ok {
		return
	}
	filter, err := domain.NormalizeAdminListFilter(domain.AdminListFilter{
		Member:   c.Query("member"),
		Status:   c.Query("status"),
		Provider: c.Query("provider"),
		Query:    c.Query("q"),
		Limit:    limit,
		Offset:   offset,
	})
	if err != nil {
		sharedhttpapi.WriteError(c, err)
		return
	}

	result, err := h.users.ListAdmin(c.Request.Context(), filter)
	if err != nil {
		sharedhttpapi.WriteError(c, err)
		return
	}
	sharedhttpapi.WriteSuccess(c, toAdminListResponse(result, filter))
}

// adminPaging 解析 limit 与 offset：不是整数、limit 小于 1、offset 小于 0 时写出 400 并返回 false。
// 省略或为空白时返回 0，交给归一化取默认值。
func adminPaging(c *gin.Context) (limit int, offset int, ok bool) {
	if raw := strings.TrimSpace(c.Query("limit")); raw != "" {
		parsed, err := strconv.Atoi(raw)
		if err != nil || parsed <= 0 {
			writeStatusError(c, http.StatusBadRequest, "limit must be a positive integer")
			return 0, 0, false
		}
		limit = parsed
	}
	if raw := strings.TrimSpace(c.Query("offset")); raw != "" {
		parsed, err := strconv.Atoi(raw)
		if err != nil || parsed < 0 {
			writeStatusError(c, http.StatusBadRequest, "offset must be a non-negative integer")
			return 0, 0, false
		}
		offset = parsed
	}
	return limit, offset, true
}

// getAdmin 处理用户详情：路径参数不是正整数时写出 400；用户不存在时用例返回
// sharederror.ErrNotFound，由 WriteError 映射为 404。
func (h *AdminHandler) getAdmin(c *gin.Context) {
	userID, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || userID <= 0 {
		writeStatusError(c, http.StatusBadRequest, "invalid user id")
		return
	}

	detail, err := h.users.GetAdmin(c.Request.Context(), userID)
	if err != nil {
		sharedhttpapi.WriteError(c, err)
		return
	}
	sharedhttpapi.WriteSuccess(c, toAdminUserDetailResponse(detail))
}

// membershipResponse 是列表项与详情里的 membership 对象，与会员赠送接口返回的结构相同（六个字段）。
type membershipResponse struct {
	Source    string  `json:"source"`
	State     string  `json:"state"`
	GrantedAt string  `json:"granted_at"`
	ExpiresAt *string `json:"expires_at"`
	RevokedAt *string `json:"revoked_at"`
	Reason    string  `json:"reason"`
}

// adminUserSummaryResponse 是列表中的一行。读模型内嵌的 User 带着未脱敏的 openid、手机号、
// 真实姓名，JSON 编码会把它们一并输出，所以这里逐个字段挑出来，不得直接序列化读模型。
type adminUserSummaryResponse struct {
	ID            int64               `json:"id"`
	Nickname      string              `json:"nickname"`
	AvatarURL     *string             `json:"avatar_url"`
	Status        string              `json:"status"`
	CreatedAt     string              `json:"created_at"`
	Providers     []string            `json:"providers"`
	ContactMasked string              `json:"contact_masked"`
	Membership    *membershipResponse `json:"membership"`
}

// adminListResponse 是用户列表的 data；limit、offset 回显归一化后的筛选条件。
type adminListResponse struct {
	Items   []adminUserSummaryResponse `json:"items"`
	Total   int64                      `json:"total"`
	Summary adminSummaryResponse       `json:"summary"`
	Limit   int                        `json:"limit"`
	Offset  int                        `json:"offset"`
}

// adminSummaryResponse 是全站用户与会员的汇总数字，不随筛选变化。
type adminSummaryResponse struct {
	TotalUsers     int64 `json:"total_users"`
	GrantedMembers int64 `json:"granted_members"`
	GrantedTimed   int64 `json:"granted_timed"`
}

// adminIdentityResponse 是一条已脱敏的登录身份。
type adminIdentityResponse struct {
	Provider          string  `json:"provider"`
	Masked            string  `json:"masked"`
	LinkedEmailMasked *string `json:"linked_email_masked"`
}

// adminUserDetailResponse 是用户详情的 data；与列表项一样逐个字段挑出来，不输出 openid 与手机号。
type adminUserDetailResponse struct {
	ID         int64                   `json:"id"`
	Nickname   string                  `json:"nickname"`
	AvatarURL  *string                 `json:"avatar_url"`
	RealName   *string                 `json:"real_name"`
	Status     string                  `json:"status"`
	CreatedAt  string                  `json:"created_at"`
	UpdatedAt  string                  `json:"updated_at"`
	Identities []adminIdentityResponse `json:"identities"`
	Membership *membershipResponse     `json:"membership"`
	Sessions   adminSessionsResponse   `json:"sessions"`
}

// adminSessionsResponse 是用户当前的有效会话数与最近一次登录时间。
type adminSessionsResponse struct {
	ActiveCount         int64   `json:"active_count"`
	LastAuthenticatedAt *string `json:"last_authenticated_at"`
}

func toAdminListResponse(result domain.AdminListResult, filter domain.AdminListFilter) adminListResponse {
	items := make([]adminUserSummaryResponse, 0, len(result.Items))
	for _, item := range result.Items {
		items = append(items, adminUserSummaryResponse{
			ID:            item.ID,
			Nickname:      item.Nickname,
			AvatarURL:     nullableString(item.AvatarURL),
			Status:        string(item.Status),
			CreatedAt:     formatAdminTime(item.CreatedAt),
			Providers:     nonNilStrings(item.Providers),
			ContactMasked: item.ContactMasked,
			Membership:    toMembershipResponse(item.Membership),
		})
	}
	return adminListResponse{
		Items: items,
		Total: result.Total,
		Summary: adminSummaryResponse{
			TotalUsers:     result.Summary.TotalUsers,
			GrantedMembers: result.Summary.GrantedMembers,
			GrantedTimed:   result.Summary.GrantedTimed,
		},
		Limit:  filter.Limit,
		Offset: filter.Offset,
	}
}

func toAdminUserDetailResponse(detail domain.AdminUserDetail) adminUserDetailResponse {
	identities := make([]adminIdentityResponse, 0, len(detail.Identities))
	for _, identity := range detail.Identities {
		identities = append(identities, adminIdentityResponse{
			Provider:          identity.Provider,
			Masked:            identity.Masked,
			LinkedEmailMasked: nullableString(identity.LinkedEmailMasked),
		})
	}
	return adminUserDetailResponse{
		ID:         detail.ID,
		Nickname:   detail.Nickname,
		AvatarURL:  nullableString(detail.AvatarURL),
		RealName:   nullableString(detail.RealName),
		Status:     string(detail.Status),
		CreatedAt:  formatAdminTime(detail.CreatedAt),
		UpdatedAt:  formatAdminTime(detail.UpdatedAt),
		Identities: identities,
		Membership: toMembershipResponse(detail.Membership),
		Sessions: adminSessionsResponse{
			ActiveCount:         detail.ActiveSessions,
			LastAuthenticatedAt: formatAdminOptionalTime(detail.LastAuthenticatedAt),
		},
	}
}

// toMembershipResponse 把会员快照转成契约里的 membership 对象；nil 保持为 null。
// granted_at 在契约里是非空字符串，快照里却没有值时输出空串。
func toMembershipResponse(snapshot *membershipdomain.Snapshot) *membershipResponse {
	if snapshot == nil {
		return nil
	}
	var grantedAt string
	if snapshot.GrantedAt != nil {
		grantedAt = formatAdminTime(*snapshot.GrantedAt)
	}
	return &membershipResponse{
		Source:    snapshot.Source,
		State:     string(snapshot.State),
		GrantedAt: grantedAt,
		ExpiresAt: formatAdminOptionalTime(snapshot.ExpiresAt),
		RevokedAt: formatAdminOptionalTime(snapshot.RevokedAt),
		Reason:    snapshot.Reason,
	}
}

// formatAdminTime 把时间输出为 UTC 的 RFC 3339，与会员赠送接口的时间格式一致。
func formatAdminTime(t time.Time) string {
	return t.UTC().Format(time.RFC3339)
}

// formatAdminOptionalTime 同 formatAdminTime，nil 输出 null。
func formatAdminOptionalTime(t *time.Time) *string {
	if t == nil {
		return nil
	}
	formatted := formatAdminTime(*t)
	return &formatted
}

// nullableString 把可选字符串输出为 null：nil 与空串都是 null。
func nullableString(value *string) *string {
	if value == nil || *value == "" {
		return nil
	}
	return value
}

// nonNilStrings 保证空切片编码成 [] 而不是 null。
func nonNilStrings(values []string) []string {
	if values == nil {
		return []string{}
	}
	return values
}

func writeStatusError(c *gin.Context, status int, message string) {
	c.JSON(status, sharedhttp.Response[any]{
		Code:    status,
		Message: message,
		Data:    nil,
	})
}
