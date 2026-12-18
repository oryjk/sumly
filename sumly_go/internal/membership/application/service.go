package application

import (
	"context"
	"time"

	"gitee.com/oryjk/sumly/sumly_go/internal/membership/domain"
	"gitee.com/oryjk/sumly/sumly_go/internal/membership/ports"
)

// SetGrantCommand 是赠送或修改赠送的入参；ExpiresAt 为 nil 表示永久。
type SetGrantCommand struct {
	ExpiresAt *time.Time
	Reason    string
}

// RevokeCommand 是撤销赠送的入参。
type RevokeCommand struct {
	Reason string
}

// Service 编排赠送与撤销用例：入口处校验入参，状态规则由 domain 决定，
// 加锁、持久化与操作记录由 ports.Store 在一个事务内完成。
type Service struct {
	store ports.Store
}

func NewService(store ports.Store) *Service {
	return &Service{store: store}
}

func (s *Service) SetGrant(ctx context.Context, userID int64, actor ports.Actor, cmd SetGrantCommand) (domain.Grant, error) {
	now := time.Now()
	reason, err := domain.NormalizeReason(cmd.Reason)
	if err != nil {
		return domain.Grant{}, err
	}
	if err := domain.ValidateExpiry(cmd.ExpiresAt, now); err != nil {
		return domain.Grant{}, err
	}
	return s.store.Apply(ctx, userID, actor, domain.ActionGrantSet, reason, func(current *domain.Grant) (domain.Grant, error) {
		if current == nil {
			return domain.NewGrant(userID, now, cmd.ExpiresAt, reason)
		}
		return current.Set(now, cmd.ExpiresAt, reason)
	})
}

func (s *Service) Revoke(ctx context.Context, userID int64, actor ports.Actor, cmd RevokeCommand) (domain.Grant, error) {
	now := time.Now()
	reason, err := domain.NormalizeReason(cmd.Reason)
	if err != nil {
		return domain.Grant{}, err
	}
	return s.store.Apply(ctx, userID, actor, domain.ActionGrantRevoke, reason, func(current *domain.Grant) (domain.Grant, error) {
		if current == nil {
			return domain.Grant{}, domain.ErrNoActiveGrant
		}
		return current.Revoke(now)
	})
}
