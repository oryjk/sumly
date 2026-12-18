package ports

import (
	"context"

	"gitee.com/oryjk/sumly/sumly_go/internal/membership/domain"
)

// Actor 是执行管理操作的管理员身份，写入操作记录。
type Actor struct {
	AdminUserID int64
	Username    string
}

// ApplyFunc 基于账户当前的赠送（nil 表示没有记录）计算下一状态。
type ApplyFunc func(current *domain.Grant) (domain.Grant, error)

// Store 在一个事务内锁定账户的赠送行、调用 mutate 得到下一状态并持久化，同时写入操作记录。
type Store interface {
	Apply(ctx context.Context, userID int64, actor Actor, action string, note string, mutate ApplyFunc) (domain.Grant, error)
}
