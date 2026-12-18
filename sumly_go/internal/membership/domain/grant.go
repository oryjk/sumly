package domain

import (
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	sharederror "gitee.com/oryjk/sumly/sumly_go/internal/shared/domain"
)

// SourceGrant 表示赠送来源；一期只有赠送会员，source 字段为后续内购同步预留。
const SourceGrant = "grant"

// MaxReasonRunes 是赠送原因允许的最大字符数。
const MaxReasonRunes = 200

// ActionGrantSet、ActionGrantRevoke 与 TargetTypeUser 供操作记录使用。
const (
	ActionGrantSet    = "membership_grant.set"
	ActionGrantRevoke = "membership_grant.revoke"
	TargetTypeUser    = "user"
)

// State 是赠送在某一时刻的状态。
type State string

const (
	StatePermanent State = "permanent"
	StateTimed     State = "timed"
	StateExpired   State = "expired"
	StateRevoked   State = "revoked"
)

// ErrNoActiveGrant 表示账户当前没有有效赠送（无记录、已到期或已撤销），由 HTTP 适配层映射为 409。
var ErrNoActiveGrant = sharederror.New(sharederror.KindConflict, "no active membership grant")

// Grant 是一个账户的赠送记录，每个账户最多一行。
type Grant struct {
	UserID    int64
	GrantedAt time.Time
	ExpiresAt *time.Time
	RevokedAt *time.Time
	Reason    string
}

// Snapshot 是只读接口使用的状态快照。
type Snapshot struct {
	Source    string
	State     State
	GrantedAt *time.Time
	ExpiresAt *time.Time
	RevokedAt *time.Time
	Reason    string
}

// NormalizeReason 去掉原因首尾空白；原因为空或超过 MaxReasonRunes 个字符时返回 KindValidation。
func NormalizeReason(reason string) (string, error) {
	trimmed := strings.TrimSpace(reason)
	if trimmed == "" {
		return "", sharederror.New(sharederror.KindValidation, "reason is required")
	}
	if utf8.RuneCountInString(trimmed) > MaxReasonRunes {
		return "", sharederror.New(sharederror.KindValidation, fmt.Sprintf("reason must not exceed %d characters", MaxReasonRunes))
	}
	return trimmed, nil
}

// ValidateExpiry 校验到期时间：nil 表示永久有效，否则必须晚于 now。
func ValidateExpiry(expiresAt *time.Time, now time.Time) error {
	if expiresAt == nil {
		return nil
	}
	if !expiresAt.After(now) {
		return sharederror.New(sharederror.KindValidation, "expires_at must be later than now")
	}
	return nil
}

// NewGrant 创建一条新的赠送记录：赠送时间记为 now，尚未撤销。
func NewGrant(userID int64, now time.Time, expiresAt *time.Time, reason string) (Grant, error) {
	normalized, err := NormalizeReason(reason)
	if err != nil {
		return Grant{}, err
	}
	if err := ValidateExpiry(expiresAt, now); err != nil {
		return Grant{}, err
	}
	return Grant{
		UserID:    userID,
		GrantedAt: now,
		ExpiresAt: expiresAt,
		Reason:    normalized,
	}, nil
}

// ActiveAt 判断赠送在 now 这一时刻是否有效：未撤销，且没有到期时间或到期时间晚于 now。
func (g Grant) ActiveAt(now time.Time) bool {
	return g.RevokedAt == nil && (g.ExpiresAt == nil || g.ExpiresAt.After(now))
}

// StateAt 返回赠送在 now 这一时刻的状态；已撤销优先于已到期。
func (g Grant) StateAt(now time.Time) State {
	switch {
	case g.RevokedAt != nil:
		return StateRevoked
	case g.ExpiresAt == nil:
		return StatePermanent
	case g.ExpiresAt.After(now):
		return StateTimed
	default:
		return StateExpired
	}
}

// Set 赠送或修改赠送。当前赠送有效时只更新到期时间和原因，保留原赠送时间；
// 当前赠送无效（已撤销或已到期）时视为新赠送，赠送时间记为 now 并清除撤销时间。
func (g Grant) Set(now time.Time, expiresAt *time.Time, reason string) (Grant, error) {
	normalized, err := NormalizeReason(reason)
	if err != nil {
		return Grant{}, err
	}
	if err := ValidateExpiry(expiresAt, now); err != nil {
		return Grant{}, err
	}
	if !g.ActiveAt(now) {
		g.GrantedAt = now
		g.RevokedAt = nil
	}
	g.ExpiresAt = expiresAt
	g.Reason = normalized
	return g, nil
}

// Revoke 撤销当前有效的赠送；没有有效赠送时返回 ErrNoActiveGrant。
func (g Grant) Revoke(now time.Time) (Grant, error) {
	if !g.ActiveAt(now) {
		return Grant{}, ErrNoActiveGrant
	}
	revokedAt := now
	g.RevokedAt = &revokedAt
	return g, nil
}

// NewSnapshot 由赠送记录生成 now 这一时刻的状态快照；没有记录时返回 nil。
func NewSnapshot(grant *Grant, now time.Time) *Snapshot {
	if grant == nil {
		return nil
	}
	grantedAt := grant.GrantedAt
	return &Snapshot{
		Source:    SourceGrant,
		State:     grant.StateAt(now),
		GrantedAt: &grantedAt,
		ExpiresAt: grant.ExpiresAt,
		RevokedAt: grant.RevokedAt,
		Reason:    grant.Reason,
	}
}
