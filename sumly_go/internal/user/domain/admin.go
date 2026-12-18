package domain

import (
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	membershipdomain "gitee.com/oryjk/sumly/sumly_go/internal/membership/domain"
	sharederror "gitee.com/oryjk/sumly/sumly_go/internal/shared/domain"
)

// AdminFilterAll 表示不按该维度筛选；Member 另有 granted（当前有效赠送）与 none 两个取值。
const (
	AdminFilterAll     = "all"
	AdminMemberGranted = "granted"
	AdminMemberNone    = "none"
)

// 管理端用户列表的分页与搜索限制。
const (
	AdminDefaultListLimit = 20
	AdminMaxListLimit     = 100
	AdminMaxQueryRunes    = 64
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

// AdminListFilter 是管理端用户列表的筛选条件。Member、Status、Provider 是各自的枚举字符串，
// 交给查询之前必须先经过 NormalizeAdminListFilter 归一化。
type AdminListFilter struct {
	Member   string
	Status   string
	Provider string
	Query    string
	Limit    int
	Offset   int
}

// AdminSummary 是全站用户与会员的汇总数字，不随筛选变化。
type AdminSummary struct {
	TotalUsers     int64
	GrantedMembers int64
	GrantedTimed   int64
}

// AdminListResult 是一页用户列表、筛选后的总数与全站汇总。
type AdminListResult struct {
	Items   []AdminUserSummary
	Total   int64
	Summary AdminSummary
}

// AdminUserSummary 是用户列表中的一行。ContactMasked 已脱敏；内嵌的 User 带着 OpenID 原值，它只用于
// 判定与脱敏，JSON 编码会把内嵌字段一并输出：不得直接序列化，接口层必须用显式 DTO 挑字段。
// Membership 只在用户当前有有效赠送（permanent、timed）时非 nil。
type AdminUserSummary struct {
	User
	Providers     []string
	ContactMasked string
	Membership    *membershipdomain.Snapshot
}

// AdminIdentity 是一条登录身份，subject 已脱敏。LinkedEmailMasked 只在 apple、google 身份
// 关联了邮箱时非 nil。
type AdminIdentity struct {
	Provider          string
	Masked            string
	LinkedEmailMasked *string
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
}

// NormalizeAdminListFilter 归一化管理端用户列表的筛选条件：Member、Status、Provider 去掉首尾空白
// 并转小写，空串视为 all；Query 去掉首尾空白，必须是合法的 UTF-8 且不含 NUL，且不能超过
// AdminMaxQueryRunes 个字符；Limit 为 0 时取 AdminDefaultListLimit。任何一项不合法时返回 KindValidation
// 与零值。
func NormalizeAdminListFilter(filter AdminListFilter) (AdminListFilter, error) {
	normalized := AdminListFilter{
		Member:   normalizeAdminEnum(filter.Member),
		Status:   normalizeAdminEnum(filter.Status),
		Provider: normalizeAdminEnum(filter.Provider),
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
