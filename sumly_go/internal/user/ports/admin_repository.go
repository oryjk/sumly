package ports

import (
	"context"

	"gitee.com/oryjk/sumly/sumly_go/internal/user/domain"
)

// AdminActor 是执行管理端写操作的管理员身份。使用静态兜底令牌时 AdminUserID 为 0，
// 写入操作日志时 admin_user_id 记为 NULL。
type AdminActor struct {
	AdminUserID int64
	Username    string
}

// AdminRepository 是管理端用户查询与运营写操作的持久化端口。filter 必须已经过
// domain.NormalizeAdminListFilter 归一化；GetAdmin 找不到用户时返回 found == false 且 err == nil。
// 联系方式与登录标识由实现用 domain 的脱敏函数处理后放进 ContactMasked 与 Identities。
//
// 返回的读模型内嵌 domain.User，带着未脱敏的字段：OpenID 原值只用于判定「只有 openid 的老用户」、
// 「开发登录账号」与生成脱敏值，不得出现在响应里。接口层必须用显式 DTO 挑字段，不得序列化读模型。
type AdminRepository interface {
	ListAdmin(ctx context.Context, filter domain.AdminListFilter) (domain.AdminListResult, error)
	GetAdmin(ctx context.Context, userID int64) (domain.AdminUserDetail, bool, error)
	UpdateAdminProfile(ctx context.Context, userID int64, actor AdminActor, userType domain.UserType, adminNote string) (domain.AdminUserProfileResult, error)
	UpdateAdminStatus(ctx context.Context, userID int64, actor AdminActor, status domain.Status, reason string) (domain.AdminUserStatusResult, error)
}

// ClientChannelRepository 负责记录已登录用户的客观客户端构建渠道（X-App-Channel）。
type ClientChannelRepository interface {
	RecordClientChannel(ctx context.Context, userID int64, channel domain.ClientChannel) error
}
