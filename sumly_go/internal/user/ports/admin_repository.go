package ports

import (
	"context"

	"gitee.com/oryjk/sumly/sumly_go/internal/user/domain"
)

// AdminRepository 是管理端的用户只读查询。filter 必须已经过 domain.NormalizeAdminListFilter 归一化；
// GetAdmin 找不到用户时返回 found == false 且 err == nil。联系方式与登录标识由实现用 domain 的脱敏函数
// 处理后放进 ContactMasked 与 Identities。
//
// 返回的读模型内嵌 domain.User，带着未脱敏的字段：OpenID 原值只用于判定「只有 openid 的老用户」与
// 生成脱敏值，不得出现在响应里。接口层必须用显式 DTO 挑字段，不得序列化读模型。
type AdminRepository interface {
	ListAdmin(ctx context.Context, filter domain.AdminListFilter) (domain.AdminListResult, error)
	GetAdmin(ctx context.Context, userID int64) (domain.AdminUserDetail, bool, error)
}
