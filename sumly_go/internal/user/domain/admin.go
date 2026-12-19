package domain

import (
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	membershipdomain "gitee.com/oryjk/sumly/sumly_go/internal/membership/domain"
	sharederror "gitee.com/oryjk/sumly/sumly_go/internal/shared/domain"
)

// UserType 是运营视角的账号归属分类。
type UserType string

const (
	UserTypeNormal   UserType = "normal"
	UserTypeInternal UserType = "internal"
	UserTypeTest     UserType = "test"
)

// UserTypeSource 说明生效的 UserType 来源：人工标记优先于客观自动信号。
type UserTypeSource string

const (
	UserTypeSourceManual    UserTypeSource = "manual"
	UserTypeSourceAutoDev   UserTypeSource = "auto_dev"
	UserTypeSourceAutoDebug UserTypeSource = "auto_debug"
	UserTypeSourceDefault   UserTypeSource = "default"
)

// ClientChannel 是客户端构建渠道白名单（X-App-Channel）。
type ClientChannel string

const (
	ClientChannelAppStore   ClientChannel = "appstore"
	ClientChannelTestFlight ClientChannel = "testflight"
	ClientChannelDebug      ClientChannel = "debug"
)

// AdminFilterAll 表示不按该维度筛选；其余常量对应各维度的合法取值。
const (
	AdminFilterAll     = "all"
	AdminMemberGranted = "granted"
	AdminMemberNone    = "none"

	AdminUserTypeReal   = "real"
	AdminChannelUnknown = "unknown"
	AdminHoldingsYes    = "yes"
	AdminHoldingsNo     = "no"

	AdminSortCreatedDesc  = "created_desc"
	AdminSortActiveDesc   = "active_desc"
	AdminSortHoldingsDesc = "holdings_desc"
)

// 管理端用户列表、备注、原因与最近记录的限制。
const (
	AdminDefaultListLimit     = 20
	AdminMaxListLimit         = 100
	AdminMaxQueryRunes        = 64
	AdminMaxNoteRunes         = 200
	AdminMaxReasonRunes       = 200
	AdminFeedbackPreviewRunes = 120
	AdminRecentItemsLimit     = 20
)

// 管理端用户写操作的审计动作与目标类型。
const (
	AdminActionUserProfileUpdate  = "user_profile.update"
	AdminActionUserStatusFreeze   = "user_status.freeze"
	AdminActionUserStatusUnfreeze = "user_status.unfreeze"
	AdminTargetTypeUser           = "user"
)

// 登录身份的提供商。只有 openid、没有身份行的老用户也按 wechat 计。
const (
	ProviderApple  = "apple"
	ProviderPhone  = "phone"
	ProviderEmail  = "email"
	ProviderWechat = "wechat"
	ProviderGoogle = "google"
)

// adminPhoneMinDigits 是手机号打码后仍保留前 3 位和后 4 位所需的最少位数；取 8 而不是 7，
// 是为了保证至少遮住 1 位（7 位时保留 3+4 会露出全部数字）。
const adminPhoneMinDigits = 8

// 带国家码的 +86 手机号：认证模块把手机身份的 subject 规范成 +86 加 11 位，共 13 位数字。
// 脱敏前先去掉国家码，展示的才是用户熟悉的 11 位号码。
const (
	adminPhoneCountryCode       = "86"
	adminPhoneDigitsWithCountry = 13
)

// AdminListFilter 是管理端用户列表的筛选与排序条件。各枚举字符串交给查询之前必须先经过
// NormalizeAdminListFilter 归一化。
type AdminListFilter struct {
	Member   string
	Status   string
	Provider string
	UserType string
	Channel  string
	Holdings string
	Sort     string
	Query    string
	Limit    int
	Offset   int
}

// AdminSummary 是全站用户与会员的汇总数字，不随筛选变化，与当页查询处于同一只读快照。
type AdminSummary struct {
	TotalUsers         int64
	RealUsers          int64
	InternalTestUsers  int64
	RealWithHoldings   int64
	RealActive7d       int64
	GrantedMembers     int64
	GrantedTimed       int64
	RealGrantedMembers int64
	RealGrantedTimed   int64
}

// AdminListResult 是一页用户列表、筛选后的总数与全站汇总。
type AdminListResult struct {
	Items   []AdminUserSummary
	Total   int64
	Summary AdminSummary
}

// AdminHoldingsSummary 是用户列表中展示的记账深度元数据（不含任何克重、金额或明文记录）。
type AdminHoldingsSummary struct {
	RecordCount int
	Revision    int64
	UpdatedAt   *time.Time
}

// AdminUserSummary 是用户列表中的一行。ContactMasked 已脱敏；内嵌的 User 带着 OpenID 原值，它只用于
// 判定与脱敏，JSON 编码会把内嵌字段一并输出：不得直接序列化，接口层必须用显式 DTO 挑字段。
// Membership 只在用户当前有有效赠送（permanent、timed）时非 nil。
type AdminUserSummary struct {
	User
	Providers      []string
	ContactMasked  string
	Membership     *membershipdomain.Snapshot
	UserType       UserType
	UserTypeSource UserTypeSource
	AdminNote      string
	ClientChannel  *ClientChannel
	Holdings       AdminHoldingsSummary
	LastActiveAt   *time.Time
	FeedbackCount  int
}

// AdminIdentity 是一条登录身份，subject 已脱敏。LinkedEmailMasked 只在 apple、google 身份
// 关联了邮箱时非 nil。
type AdminIdentity struct {
	Provider          string
	Masked            string
	LinkedEmailMasked *string
}

// AdminClientChannelDetail 是用户详情里的客户端渠道上报记录。
type AdminClientChannelDetail struct {
	First      ClientChannel
	Last       ClientChannel
	LastSeenAt time.Time
}

// AdminHoldingsDetail 是用户详情里的记账深度元数据（不含任何克重、金额或明文记录）。
type AdminHoldingsDetail struct {
	HasSnapshot bool
	LedgerCount int
	RecordCount int
	Revision    int64
	UpdatedAt   *time.Time
}

// AdminRecentFeedback 是用户详情里展示的最近一条反馈摘要。
type AdminRecentFeedback struct {
	ID             int64
	Category       string
	ContentPreview string
	Status         string
	CreatedAt      time.Time
}

// AdminOperationLog 是用户详情里展示的一条后台操作日志。
type AdminOperationLog struct {
	ID            int64
	AdminUsername string
	Action        string
	Note          string
	CreatedAt     time.Time
}

// AdminUserDetail 是管理端的用户详情。Identities 已脱敏，但内嵌的 User 仍是原值（带着 OpenID、
// RealName）：OpenID 原值只用于判定与脱敏，JSON 编码会把内嵌字段一并输出，不得直接序列化，接口层
// 必须用显式 DTO 挑字段。Membership 在有赠送记录时非 nil，包含 expired、revoked 状态。
type AdminUserDetail struct {
	User
	Identities          []AdminIdentity
	Membership          *membershipdomain.Snapshot
	ActiveSessions      int64
	LastAuthenticatedAt *time.Time
	UserType            UserType
	UserTypeSource      UserTypeSource
	AdminNote           string
	ProfileUpdatedBy    string
	ProfileUpdatedAt    *time.Time
	IsDevOpenID         bool
	ClientChannel       *AdminClientChannelDetail
	Holdings            AdminHoldingsDetail
	LastActiveAt        *time.Time
	FeedbackCount       int
	RecentFeedbacks     []AdminRecentFeedback
	OperationLogs       []AdminOperationLog
}

// AdminUserProfileResult 是更新运营归属与备注后的返回值。
type AdminUserProfileResult struct {
	UserType         UserType
	UserTypeSource   UserTypeSource
	AdminNote        string
	ProfileUpdatedBy string
	ProfileUpdatedAt time.Time
}

// AdminUserStatusResult 是冻结/解冻账号后的返回值。
type AdminUserStatusResult struct {
	Status    Status
	UpdatedAt time.Time
}

// ParseClientChannel 按严格白名单解析 X-App-Channel（去空白转小写），不在白名单内返回 false。
func ParseClientChannel(raw string) (ClientChannel, bool) {
	switch ClientChannel(strings.ToLower(strings.TrimSpace(raw))) {
	case ClientChannelAppStore:
		return ClientChannelAppStore, true
	case ClientChannelTestFlight:
		return ClientChannelTestFlight, true
	case ClientChannelDebug:
		return ClientChannelDebug, true
	default:
		return "", false
	}
}

// IsDevOpenID 判断 openid 是否来自开发登录（dev- 前缀）。
func IsDevOpenID(openID string) bool {
	return strings.HasPrefix(openID, "dev-")
}

// ResolveUserType 按「人工 > dev- openid > debug 首次渠道 > 默认」计算生效分类及来源，
// 绝不猜测邮箱或昵称字符串。
func ResolveUserType(manualType *UserType, openID string, firstChannel *ClientChannel) (UserType, UserTypeSource) {
	if manualType != nil {
		return *manualType, UserTypeSourceManual
	}
	if IsDevOpenID(openID) {
		return UserTypeTest, UserTypeSourceAutoDev
	}
	if firstChannel != nil && *firstChannel == ClientChannelDebug {
		return UserTypeTest, UserTypeSourceAutoDebug
	}
	return UserTypeNormal, UserTypeSourceDefault
}

// NormalizeAdminUserType 校验并归一化人工设置的 user_type。
func NormalizeAdminUserType(raw string) (UserType, error) {
	switch UserType(strings.ToLower(strings.TrimSpace(raw))) {
	case UserTypeNormal:
		return UserTypeNormal, nil
	case UserTypeInternal:
		return UserTypeInternal, nil
	case UserTypeTest:
		return UserTypeTest, nil
	default:
		return "", sharederror.New(sharederror.KindValidation, "user_type 必须是 normal、internal 或 test")
	}
}

// NormalizeAdminNote 校验并归一化内部备注：去首尾空白，允许空串，最多 200 个字符且不含 NUL。
func NormalizeAdminNote(raw string) (string, error) {
	note := strings.TrimSpace(raw)
	if !utf8.ValidString(note) || strings.ContainsRune(note, 0) {
		return "", sharederror.New(sharederror.KindValidation, "备注包含不支持的字符")
	}
	if utf8.RuneCountInString(note) > AdminMaxNoteRunes {
		return "", sharederror.New(sharederror.KindValidation, fmt.Sprintf("备注不能超过 %d 个字符", AdminMaxNoteRunes))
	}
	return note, nil
}

// NormalizeAdminStatusChange 校验并归一化账号状态变更请求：status 必须为 active 或 frozen，
// reason 去首尾空白后长度 1..200 字符且不含 NUL。
func NormalizeAdminStatusChange(rawStatus, rawReason string) (Status, string, error) {
	var status Status
	switch Status(strings.ToLower(strings.TrimSpace(rawStatus))) {
	case StatusActive:
		status = StatusActive
	case StatusFrozen:
		status = StatusFrozen
	default:
		return "", "", sharederror.New(sharederror.KindValidation, "status 必须是 active 或 frozen")
	}
	reason := strings.TrimSpace(rawReason)
	if !utf8.ValidString(reason) || strings.ContainsRune(reason, 0) {
		return "", "", sharederror.New(sharederror.KindValidation, "原因包含不支持的字符")
	}
	count := utf8.RuneCountInString(reason)
	if count == 0 {
		return "", "", sharederror.New(sharederror.KindValidation, "原因不能为空")
	}
	if count > AdminMaxReasonRunes {
		return "", "", sharederror.New(sharederror.KindValidation, fmt.Sprintf("原因不能超过 %d 个字符", AdminMaxReasonRunes))
	}
	return status, reason, nil
}

// TruncateContentPreview 把反馈正文截断到最多 maxRunes 个 Unicode 字符。
func TruncateContentPreview(content string, maxRunes int) string {
	if maxRunes <= 0 {
		return ""
	}
	trimmed := strings.TrimSpace(content)
	if utf8.RuneCountInString(trimmed) <= maxRunes {
		return trimmed
	}
	runes := []rune(trimmed)
	return string(runes[:maxRunes])
}

// LatestTime 返回多个可选时间中的最晚时刻；全部为 nil 时返回 nil。
func LatestTime(values ...*time.Time) *time.Time {
	var latest *time.Time
	for _, value := range values {
		if value == nil {
			continue
		}
		if latest == nil || value.After(*latest) {
			copied := *value
			latest = &copied
		}
	}
	return latest
}

// NormalizeAdminListFilter 归一化管理端用户列表的筛选与排序条件：枚举字段去掉首尾空白并转小写，
// 筛选空串视为 all，Sort 空串视为 created_desc；Query 去掉首尾空白，必须是合法的 UTF-8 且不含 NUL，
// 且不能超过 AdminMaxQueryRunes 个字符；Limit 为 0 时取 AdminDefaultListLimit。任何一项不合法时返回
// KindValidation 与零值。
func NormalizeAdminListFilter(filter AdminListFilter) (AdminListFilter, error) {
	sortValue := strings.ToLower(strings.TrimSpace(filter.Sort))
	if sortValue == "" {
		sortValue = AdminSortCreatedDesc
	}
	normalized := AdminListFilter{
		Member:   normalizeAdminEnum(filter.Member),
		Status:   normalizeAdminEnum(filter.Status),
		Provider: normalizeAdminEnum(filter.Provider),
		UserType: normalizeAdminEnum(filter.UserType),
		Channel:  normalizeAdminEnum(filter.Channel),
		Holdings: normalizeAdminEnum(filter.Holdings),
		Sort:     sortValue,
		Query:    strings.TrimSpace(filter.Query),
		Limit:    filter.Limit,
		Offset:   filter.Offset,
	}
	switch normalized.Member {
	case AdminFilterAll, AdminMemberGranted, AdminMemberNone:
	default:
		return AdminListFilter{}, sharederror.New(sharederror.KindValidation, "member 必须是 all、granted 或 none")
	}
	switch normalized.Status {
	case AdminFilterAll, string(StatusActive), string(StatusFrozen):
	default:
		return AdminListFilter{}, sharederror.New(sharederror.KindValidation, "status 必须是 all、active 或 frozen")
	}
	switch normalized.Provider {
	case AdminFilterAll, ProviderApple, ProviderPhone, ProviderEmail, ProviderWechat, ProviderGoogle:
	default:
		return AdminListFilter{}, sharederror.New(sharederror.KindValidation, "provider 必须是 all 或 apple、phone、email、wechat、google")
	}
	switch normalized.UserType {
	case AdminFilterAll, AdminUserTypeReal, string(UserTypeNormal), string(UserTypeInternal), string(UserTypeTest):
	default:
		return AdminListFilter{}, sharederror.New(sharederror.KindValidation, "user_type 必须是 all、real、normal、internal 或 test")
	}
	switch normalized.Channel {
	case AdminFilterAll, string(ClientChannelAppStore), string(ClientChannelTestFlight), string(ClientChannelDebug), AdminChannelUnknown:
	default:
		return AdminListFilter{}, sharederror.New(sharederror.KindValidation, "channel 必须是 all、appstore、testflight、debug 或 unknown")
	}
	switch normalized.Holdings {
	case AdminFilterAll, AdminHoldingsYes, AdminHoldingsNo:
	default:
		return AdminListFilter{}, sharederror.New(sharederror.KindValidation, "holdings 必须是 all、yes 或 no")
	}
	switch normalized.Sort {
	case AdminSortCreatedDesc, AdminSortActiveDesc, AdminSortHoldingsDesc:
	default:
		return AdminListFilter{}, sharederror.New(sharederror.KindValidation, "sort 必须是 created_desc、active_desc 或 holdings_desc")
	}
	// PostgreSQL 拒绝无法编码的字符串（SQLSTATE 22021），放过去会变成 500，所以在这里拦下。
	// 文案不回显搜索词：它可能是完整的手机号、邮箱或 openid。
	if !utf8.ValidString(normalized.Query) || strings.ContainsRune(normalized.Query, 0) {
		return AdminListFilter{}, sharederror.New(sharederror.KindValidation, "搜索关键词包含不支持的字符")
	}
	if utf8.RuneCountInString(normalized.Query) > AdminMaxQueryRunes {
		return AdminListFilter{}, sharederror.New(sharederror.KindValidation, fmt.Sprintf("搜索关键词不能超过 %d 个字符", AdminMaxQueryRunes))
	}
	if normalized.Limit < 0 || normalized.Limit > AdminMaxListLimit {
		return AdminListFilter{}, sharederror.New(sharederror.KindValidation, fmt.Sprintf("limit 必须在 1 到 %d 之间", AdminMaxListLimit))
	}
	if normalized.Limit == 0 {
		normalized.Limit = AdminDefaultListLimit
	}
	if normalized.Offset < 0 {
		return AdminListFilter{}, sharederror.New(sharederror.KindValidation, "offset 不能为负数")
	}
	return normalized, nil
}

// normalizeAdminEnum 去掉枚举取值的首尾空白并转小写，空串视为 all。
func normalizeAdminEnum(value string) string {
	value = strings.ToLower(strings.TrimSpace(value))
	if value == "" {
		return AdminFilterAll
	}
	return value
}

// MaskPhone 脱敏手机号：只保留数字，13 位且以 86 开头时先去掉国家码；之后 8 位及以上保留前 3 位和
// 后 4 位，中间换成 ****，不足 8 位全部打码。没有数字时返回空串。
func MaskPhone(phone string) string {
	var digits strings.Builder
	for i := 0; i < len(phone); i++ {
		if c := phone[i]; '0' <= c && c <= '9' {
			digits.WriteByte(c)
		}
	}
	value := digits.String()
	if len(value) == adminPhoneDigitsWithCountry && strings.HasPrefix(value, adminPhoneCountryCode) {
		value = value[len(adminPhoneCountryCode):]
	}
	switch {
	case value == "":
		return ""
	case len(value) < adminPhoneMinDigits:
		return "****"
	default:
		return value[:3] + "****" + value[len(value)-4:]
	}
}

// MaskEmail 脱敏邮箱：本地部分只保留首字符并接 ***，域名原样；本地部分只有 1 个字符时整个打码。
// 没有 @ 时交给 MaskOpaque。
func MaskEmail(email string) string {
	at := strings.LastIndex(email, "@")
	if at < 0 {
		return MaskOpaque(email)
	}
	atDomain := email[at:]
	if utf8.RuneCountInString(email[:at]) <= 1 {
		return "***" + atDomain
	}
	_, size := utf8.DecodeRuneInString(email)
	return email[:size] + "***" + atDomain
}

// MaskOpaque 脱敏其余标识（wechat、apple、google 的 subject）：保留末 4 位，前面换成 ****；
// 不足 5 个字符时只输出 ****。空串返回空串。
func MaskOpaque(value string) string {
	runes := []rune(value)
	switch {
	case len(runes) == 0:
		return ""
	case len(runes) <= 4:
		return "****"
	default:
		return "****" + string(runes[len(runes)-4:])
	}
}

// MaskIdentity 按提供商选择脱敏规则：phone 用 MaskPhone，email 用 MaskEmail，其余用 MaskOpaque。
func MaskIdentity(provider, subject string) string {
	switch provider {
	case ProviderPhone:
		return MaskPhone(subject)
	case ProviderEmail:
		return MaskEmail(subject)
	default:
		return MaskOpaque(subject)
	}
}

// ContactMasked 返回列表展示用的脱敏联系方式：手机号优先，其次邮箱，都没有时返回空串。
func ContactMasked(phone, email string) string {
	if masked := MaskPhone(phone); masked != "" {
		return masked
	}
	return MaskEmail(email)
}
