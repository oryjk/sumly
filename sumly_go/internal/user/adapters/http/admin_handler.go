package userhttp

import (
	"bytes"
	"context"
	"encoding/json"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"

	membershipdomain "gitee.com/oryjk/sumly/sumly_go/internal/membership/domain"
	sharedhttpapi "gitee.com/oryjk/sumly/sumly_go/internal/shared/adapters/httpapi"
	sharederror "gitee.com/oryjk/sumly/sumly_go/internal/shared/domain"
	sharedhttp "gitee.com/oryjk/sumly/sumly_go/internal/shared/http"
	"gitee.com/oryjk/sumly/sumly_go/internal/user/application"
	"gitee.com/oryjk/sumly/sumly_go/internal/user/domain"
	"gitee.com/oryjk/sumly/sumly_go/internal/user/ports"
	"github.com/gin-gonic/gin"
)

// maxAdminJSONBodyBytes 是管理端写接口请求体大小上限，与会员赠送及反馈接口保持一致。
const maxAdminJSONBodyBytes = 64 * 1024

// AdminUsers 定义 HTTP 层依赖的管理端用户查询与运营写能力。
type AdminUsers interface {
	ListAdmin(context.Context, domain.AdminListFilter) (domain.AdminListResult, error)
	GetAdmin(context.Context, int64) (domain.AdminUserDetail, error)
	UpdateAdminProfile(context.Context, int64, ports.AdminActor, application.UpdateAdminProfileCommand) (domain.AdminUserProfileResult, error)
	UpdateAdminStatus(context.Context, int64, ports.AdminActor, application.UpdateAdminStatusCommand) (domain.AdminUserStatusResult, error)
}

// AdminRouteConfig 由调用方提供管理员鉴权中间件、「已改密」闸门与身份提取函数。
// 读接口只需 AuthMiddleware；写接口同时要求 AuthMiddleware 与 RequirePasswordChanged（任一缺失均 503 fail-closed）。
type AdminRouteConfig struct {
	AuthMiddleware         gin.HandlerFunc
	RequirePasswordChanged gin.HandlerFunc
	AdminFromContext       func(*gin.Context) (ports.AdminActor, bool)
}

// AdminHandler 把管理端的用户查询与运营写用例适配为 HTTP 接口。
type AdminHandler struct {
	users AdminUsers
}

func NewAdminHandler(users AdminUsers) *AdminHandler {
	return &AdminHandler{users: users}
}

// RegisterAdminRoutes 注册管理端用户接口：
// - 读接口（GET /users, GET /users/:id）：只需管理员会话鉴权，不要求已修改初始密码；
// - 写接口（PUT /users/:id/profile, PUT /users/:id/status）：同时要求管理员会话鉴权与已修改初始密码。
func (h *AdminHandler) RegisterAdminRoutes(group *gin.RouterGroup, cfg AdminRouteConfig) {
	authMW := adminMiddlewareOrUnavailable(cfg.AuthMiddleware)
	passwordChangedMW := adminMiddlewareOrUnavailable(cfg.RequirePasswordChanged)

	protected := group.Group("")
	// 响应带有用户资料，任何响应（包括鉴权与闸门中间件写出的错误）都不得被缓存。
	protected.Use(func(c *gin.Context) {
		c.Header("Cache-Control", "no-store")
		c.Next()
	})
	protected.Use(authMW)
	protected.GET("/users", h.listAdmin)
	protected.GET("/users/:id", h.getAdmin)

	writable := protected.Group("")
	writable.Use(passwordChangedMW)
	writable.PUT("/users/:id/profile", h.updateAdminProfile(cfg.AdminFromContext))
	writable.PUT("/users/:id/status", h.updateAdminStatus(cfg.AdminFromContext))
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

// listAdmin 处理用户列表：分页参数在这里解析，筛选与排序条件归一化一次后原样交给用例，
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
		UserType: c.Query("user_type"),
		Channel:  c.Query("channel"),
		Holdings: c.Query("holdings"),
		Sort:     c.Query("sort"),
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
	userID, ok := adminUserIDFromPath(c)
	if !ok {
		return
	}

	detail, err := h.users.GetAdmin(c.Request.Context(), userID)
	if err != nil {
		sharedhttpapi.WriteError(c, err)
		return
	}
	sharedhttpapi.WriteSuccess(c, toAdminUserDetailResponse(detail))
}

type updateAdminProfileRequest struct {
	UserType  string `json:"user_type"`
	AdminNote string `json:"admin_note"`
}

type updateAdminStatusRequest struct {
	Status string `json:"status"`
	Reason string `json:"reason"`
}

func (h *AdminHandler) updateAdminProfile(adminFromContext func(*gin.Context) (ports.AdminActor, bool)) gin.HandlerFunc {
	return func(c *gin.Context) {
		userID, ok := adminUserIDFromPath(c)
		if !ok {
			return
		}
		var req updateAdminProfileRequest
		if !readStrictJSONBody(c, &req) {
			return
		}
		result, err := h.users.UpdateAdminProfile(c.Request.Context(), userID, adminActorFromContext(c, adminFromContext), application.UpdateAdminProfileCommand{
			UserType:  req.UserType,
			AdminNote: req.AdminNote,
		})
		if err != nil {
			sharedhttpapi.WriteError(c, err)
			return
		}
		sharedhttpapi.WriteSuccess(c, adminUserProfileResponse{
			UserType:         string(result.UserType),
			UserTypeSource:   string(result.UserTypeSource),
			AdminNote:        result.AdminNote,
			ProfileUpdatedBy: result.ProfileUpdatedBy,
			ProfileUpdatedAt: formatAdminTime(result.ProfileUpdatedAt),
		})
	}
}

func (h *AdminHandler) updateAdminStatus(adminFromContext func(*gin.Context) (ports.AdminActor, bool)) gin.HandlerFunc {
	return func(c *gin.Context) {
		userID, ok := adminUserIDFromPath(c)
		if !ok {
			return
		}
		var req updateAdminStatusRequest
		if !readStrictJSONBody(c, &req) {
			return
		}
		result, err := h.users.UpdateAdminStatus(c.Request.Context(), userID, adminActorFromContext(c, adminFromContext), application.UpdateAdminStatusCommand{
			Status: req.Status,
			Reason: req.Reason,
		})
		if err != nil {
			sharedhttpapi.WriteError(c, err)
			return
		}
		sharedhttpapi.WriteSuccess(c, adminUserStatusResponse{
			Status:    string(result.Status),
			UpdatedAt: formatAdminTime(result.UpdatedAt),
		})
	}
}

func adminUserIDFromPath(c *gin.Context) (int64, bool) {
	userID, err := strconv.ParseInt(strings.TrimSpace(c.Param("id")), 10, 64)
	if err != nil || userID <= 0 {
		writeStatusError(c, http.StatusBadRequest, "invalid user id")
		return 0, false
	}
	return userID, true
}

func adminActorFromContext(c *gin.Context, extract func(*gin.Context) (ports.AdminActor, bool)) ports.AdminActor {
	if extract == nil {
		return ports.AdminActor{}
	}
	actor, ok := extract(c)
	if !ok {
		return ports.AdminActor{}
	}
	return actor
}

// readStrictJSONBody 读取并严格校验 JSON 请求体（DisallowUnknownFields、拒绝 null、拒绝尾随内容、限制 64 KiB）。
func readStrictJSONBody[T any](c *gin.Context, target *T) bool {
	body, err := io.ReadAll(io.LimitReader(c.Request.Body, maxAdminJSONBodyBytes+1))
	if err != nil {
		sharedhttpapi.WriteError(c, sharederror.New(sharederror.KindValidation, "failed to read request body"))
		return false
	}
	if len(body) > maxAdminJSONBodyBytes {
		sharedhttpapi.WriteError(c, sharederror.New(sharederror.KindValidation, "request body too large"))
		return false
	}
	decoder := json.NewDecoder(bytes.NewReader(body))
	decoder.DisallowUnknownFields()
	var decoded *T
	if err := decoder.Decode(&decoded); err != nil || decoded == nil {
		sharedhttpapi.WriteError(c, sharederror.New(sharederror.KindValidation, "invalid JSON request body"))
		return false
	}
	if err := decoder.Decode(new(any)); err != io.EOF {
		sharedhttpapi.WriteError(c, sharederror.New(sharederror.KindValidation, "invalid JSON request body"))
		return false
	}
	*target = *decoded
	return true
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

// adminHoldingsSummaryResponse 是列表行里的记账深度元数据（不含克重、金额或明文记录）。
type adminHoldingsSummaryResponse struct {
	RecordCount int     `json:"record_count"`
	Revision    int64   `json:"revision"`
	UpdatedAt   *string `json:"updated_at"`
}

// adminUserSummaryResponse 是列表中的一行。读模型内嵌的 User 带着未脱敏的 openid、手机号、
// 真实姓名，JSON 编码会把它们一并输出，所以这里逐个字段挑出来，不得直接序列化读模型。
type adminUserSummaryResponse struct {
	ID             int64                        `json:"id"`
	Nickname       string                       `json:"nickname"`
	AvatarURL      *string                      `json:"avatar_url"`
	Status         string                       `json:"status"`
	CreatedAt      string                       `json:"created_at"`
	Providers      []string                     `json:"providers"`
	ContactMasked  string                       `json:"contact_masked"`
	Membership     *membershipResponse          `json:"membership"`
	UserType       string                       `json:"user_type"`
	UserTypeSource string                       `json:"user_type_source"`
	AdminNote      string                       `json:"admin_note"`
	ClientChannel  *string                      `json:"client_channel"`
	Holdings       adminHoldingsSummaryResponse `json:"holdings"`
	LastActiveAt   *string                      `json:"last_active_at"`
	FeedbackCount  int                          `json:"feedback_count"`
}

// adminListResponse 是用户列表的 data；limit、offset 回显归一化后的筛选条件。
type adminListResponse struct {
	Items   []adminUserSummaryResponse `json:"items"`
	Total   int64                      `json:"total"`
	Summary adminSummaryResponse       `json:"summary"`
	Limit   int                        `json:"limit"`
	Offset  int                        `json:"offset"`
}

// adminSummaryResponse 是全站与真实用户双口径的汇总数字，不随筛选变化。
type adminSummaryResponse struct {
	TotalUsers         int64 `json:"total_users"`
	RealUsers          int64 `json:"real_users"`
	InternalTestUsers  int64 `json:"internal_test_users"`
	RealWithHoldings   int64 `json:"real_with_holdings"`
	RealActive7d       int64 `json:"real_active_7d"`
	GrantedMembers     int64 `json:"granted_members"`
	GrantedTimed       int64 `json:"granted_timed"`
	RealGrantedMembers int64 `json:"real_granted_members"`
	RealGrantedTimed   int64 `json:"real_granted_timed"`
}

// adminIdentityResponse 是一条已脱敏的登录身份。
type adminIdentityResponse struct {
	Provider          string  `json:"provider"`
	Masked            string  `json:"masked"`
	LinkedEmailMasked *string `json:"linked_email_masked"`
}

// adminClientChannelDetailResponse 是用户详情里的客户端渠道上报信息。
type adminClientChannelDetailResponse struct {
	First      string `json:"first"`
	Last       string `json:"last"`
	LastSeenAt string `json:"last_seen_at"`
}

// adminHoldingsDetailResponse 是用户详情里的记账深度元数据（不含克重、金额或明文记录）。
type adminHoldingsDetailResponse struct {
	HasSnapshot bool    `json:"has_snapshot"`
	LedgerCount int     `json:"ledger_count"`
	RecordCount int     `json:"record_count"`
	Revision    int64   `json:"revision"`
	UpdatedAt   *string `json:"updated_at"`
}

// adminRecentFeedbackResponse 是用户详情里的最近反馈摘要。
type adminRecentFeedbackResponse struct {
	ID             int64  `json:"id"`
	Category       string `json:"category"`
	ContentPreview string `json:"content_preview"`
	Status         string `json:"status"`
	CreatedAt      string `json:"created_at"`
}

// adminOperationLogResponse 是用户详情里的后台操作日志。
type adminOperationLogResponse struct {
	ID            int64  `json:"id"`
	AdminUsername string `json:"admin_username"`
	Action        string `json:"action"`
	Note          string `json:"note"`
	CreatedAt     string `json:"created_at"`
}

// adminUserDetailResponse 是用户详情的 data；与列表项一样逐个字段挑出来，不输出 openid 与手机号。
type adminUserDetailResponse struct {
	ID               int64                             `json:"id"`
	Nickname         string                            `json:"nickname"`
	AvatarURL        *string                           `json:"avatar_url"`
	RealName         *string                           `json:"real_name"`
	Status           string                            `json:"status"`
	CreatedAt        string                            `json:"created_at"`
	UpdatedAt        string                            `json:"updated_at"`
	Identities       []adminIdentityResponse           `json:"identities"`
	Membership       *membershipResponse               `json:"membership"`
	Sessions         adminSessionsResponse             `json:"sessions"`
	UserType         string                            `json:"user_type"`
	UserTypeSource   string                            `json:"user_type_source"`
	AdminNote        string                            `json:"admin_note"`
	ProfileUpdatedBy string                            `json:"profile_updated_by"`
	ProfileUpdatedAt *string                           `json:"profile_updated_at"`
	IsDevOpenID      bool                              `json:"is_dev_openid"`
	ClientChannel    *adminClientChannelDetailResponse `json:"client_channel"`
	Holdings         adminHoldingsDetailResponse       `json:"holdings"`
	LastActiveAt     *string                           `json:"last_active_at"`
	FeedbackCount    int                               `json:"feedback_count"`
	RecentFeedbacks  []adminRecentFeedbackResponse     `json:"recent_feedbacks"`
	OperationLogs    []adminOperationLogResponse       `json:"operation_logs"`
}

// adminSessionsResponse 是用户当前的有效会话数与最近一次登录时间。
type adminSessionsResponse struct {
	ActiveCount         int64   `json:"active_count"`
	LastAuthenticatedAt *string `json:"last_authenticated_at"`
}

type adminUserProfileResponse struct {
	UserType         string `json:"user_type"`
	UserTypeSource   string `json:"user_type_source"`
	AdminNote        string `json:"admin_note"`
	ProfileUpdatedBy string `json:"profile_updated_by"`
	ProfileUpdatedAt string `json:"profile_updated_at"`
}

type adminUserStatusResponse struct {
	Status    string `json:"status"`
	UpdatedAt string `json:"updated_at"`
}

func toAdminListResponse(result domain.AdminListResult, filter domain.AdminListFilter) adminListResponse {
	items := make([]adminUserSummaryResponse, 0, len(result.Items))
	for _, item := range result.Items {
		userType := item.UserType
		if userType == "" {
			userType = domain.UserTypeNormal
		}
		userTypeSource := item.UserTypeSource
		if userTypeSource == "" {
			userTypeSource = domain.UserTypeSourceDefault
		}
		items = append(items, adminUserSummaryResponse{
			ID:             item.ID,
			Nickname:       item.Nickname,
			AvatarURL:      nullableString(item.AvatarURL),
			Status:         string(item.Status),
			CreatedAt:      formatAdminTime(item.CreatedAt),
			Providers:      nonNilStrings(item.Providers),
			ContactMasked:  item.ContactMasked,
			Membership:     toMembershipResponse(item.Membership),
			UserType:       string(userType),
			UserTypeSource: string(userTypeSource),
			AdminNote:      item.AdminNote,
			ClientChannel:  optionalClientChannel(item.ClientChannel),
			Holdings: adminHoldingsSummaryResponse{
				RecordCount: item.Holdings.RecordCount,
				Revision:    item.Holdings.Revision,
				UpdatedAt:   formatAdminOptionalTime(item.Holdings.UpdatedAt),
			},
			LastActiveAt:  formatAdminOptionalTime(item.LastActiveAt),
			FeedbackCount: item.FeedbackCount,
		})
	}
	return adminListResponse{
		Items: items,
		Total: result.Total,
		Summary: adminSummaryResponse{
			TotalUsers:         result.Summary.TotalUsers,
			RealUsers:          result.Summary.RealUsers,
			InternalTestUsers:  result.Summary.InternalTestUsers,
			RealWithHoldings:   result.Summary.RealWithHoldings,
			RealActive7d:       result.Summary.RealActive7d,
			GrantedMembers:     result.Summary.GrantedMembers,
			GrantedTimed:       result.Summary.GrantedTimed,
			RealGrantedMembers: result.Summary.RealGrantedMembers,
			RealGrantedTimed:   result.Summary.RealGrantedTimed,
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
	feedbacks := make([]adminRecentFeedbackResponse, 0, len(detail.RecentFeedbacks))
	for _, fb := range detail.RecentFeedbacks {
		feedbacks = append(feedbacks, adminRecentFeedbackResponse{
			ID:             fb.ID,
			Category:       fb.Category,
			ContentPreview: fb.ContentPreview,
			Status:         fb.Status,
			CreatedAt:      formatAdminTime(fb.CreatedAt),
		})
	}
	logs := make([]adminOperationLogResponse, 0, len(detail.OperationLogs))
	for _, entry := range detail.OperationLogs {
		logs = append(logs, adminOperationLogResponse{
			ID:            entry.ID,
			AdminUsername: entry.AdminUsername,
			Action:        entry.Action,
			Note:          entry.Note,
			CreatedAt:     formatAdminTime(entry.CreatedAt),
		})
	}
	var clientChannel *adminClientChannelDetailResponse
	if detail.ClientChannel != nil {
		clientChannel = &adminClientChannelDetailResponse{
			First:      string(detail.ClientChannel.First),
			Last:       string(detail.ClientChannel.Last),
			LastSeenAt: formatAdminTime(detail.ClientChannel.LastSeenAt),
		}
	}
	userType := detail.UserType
	if userType == "" {
		userType = domain.UserTypeNormal
	}
	userTypeSource := detail.UserTypeSource
	if userTypeSource == "" {
		userTypeSource = domain.UserTypeSourceDefault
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
		UserType:         string(userType),
		UserTypeSource:   string(userTypeSource),
		AdminNote:        detail.AdminNote,
		ProfileUpdatedBy: detail.ProfileUpdatedBy,
		ProfileUpdatedAt: formatAdminOptionalTime(detail.ProfileUpdatedAt),
		IsDevOpenID:      detail.IsDevOpenID,
		ClientChannel:    clientChannel,
		Holdings: adminHoldingsDetailResponse{
			HasSnapshot: detail.Holdings.HasSnapshot,
			LedgerCount: detail.Holdings.LedgerCount,
			RecordCount: detail.Holdings.RecordCount,
			Revision:    detail.Holdings.Revision,
			UpdatedAt:   formatAdminOptionalTime(detail.Holdings.UpdatedAt),
		},
		LastActiveAt:    formatAdminOptionalTime(detail.LastActiveAt),
		FeedbackCount:   detail.FeedbackCount,
		RecentFeedbacks: feedbacks,
		OperationLogs:   logs,
	}
}

func optionalClientChannel(channel *domain.ClientChannel) *string {
	if channel == nil || *channel == "" {
		return nil
	}
	value := string(*channel)
	return &value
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
