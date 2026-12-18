package ports

import (
	"context"

	"gitee.com/oryjk/sumly/sumly_go/internal/user/domain"
)

// AdminRepository 是管理端的用户只读查询。filter 必须已经过 domain.NormalizeAdminListFilter 归一化；
// GetAdmin 找不到用户时返回 found == false 且 err == nil。联系方式与标识由实现用 domain 的脱敏函数
// 处理后返回，不得返回原值。
type AdminRepository interface {
	ListAdmin(ctx context.Context, filter domain.AdminListFilter) (domain.AdminListResult, error)
	GetAdmin(ctx context.Context, userID int64) (domain.AdminUserDetail, bool, error)
}
