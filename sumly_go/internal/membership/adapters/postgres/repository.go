package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"gitee.com/oryjk/sumly/sumly_go/internal/membership/domain"
	"gitee.com/oryjk/sumly/sumly_go/internal/membership/ports"
	sharederror "gitee.com/oryjk/sumly/sumly_go/internal/shared/domain"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var _ ports.Store = (*Repository)(nil)

// Repository 是会员赠送与管理员操作记录的 PostgreSQL 适配器。
type Repository struct {
	pool *pgxpool.Pool
}

func NewRepository(pool *pgxpool.Pool) *Repository {
	return &Repository{pool: pool}
}

// grantAuditJSON 是操作记录 before_json / after_json 的持久化格式，
// 只含赠送自身的四个字段，不含任何用户资料。
type grantAuditJSON struct {
	GrantedAt time.Time  `json:"granted_at"`
	ExpiresAt *time.Time `json:"expires_at"`
	RevokedAt *time.Time `json:"revoked_at"`
	Reason    string     `json:"reason"`
}

// Apply 在一个事务内锁定账户、调用 mutate 得到下一状态并持久化，同时写入操作记录。
// mutate 返回的错误原样返回；账户不存在时返回 KindNotFound。
func (r *Repository) Apply(ctx context.Context, userID int64, actor ports.Actor, action string, note string, mutate ports.ApplyFunc) (domain.Grant, error) {
	// 正确性依赖 READ COMMITTED（见下面锁账户行处的说明），所以显式声明，不依赖数据库的默认隔离级别。
	tx, err := r.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.ReadCommitted})
	if err != nil {
		return domain.Grant{}, fmt.Errorf("begin membership grant tx: %w", err)
	}
	defer tx.Rollback(ctx)

	var userExists bool
	if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM users WHERE id = $1)`, userID).Scan(&userExists); err != nil {
		return domain.Grant{}, fmt.Errorf("check user %d: %w", userID, err)
	}
	if !userExists {
		return domain.Grant{}, sharederror.New(sharederror.KindNotFound, "user not found")
	}

	// 两个管理员同时操作同一账户时，在账户行锁上串行化。
	// 这里依赖 READ COMMITTED：等到行锁后，下一步读取赠送行会取新的快照，看得见前一个事务刚提交的
	// 赠送行。REPEATABLE READ 下快照停在事务开始时，并发首次赠送时等到锁的一方读不到刚插入的行，
	// 随后的 INSERT 会撞上 membership_grants 的主键唯一约束（SQLSTATE 23505）。
	var lockedUserID int64
	err = tx.QueryRow(ctx, `SELECT id FROM users WHERE id = $1 FOR UPDATE`, userID).Scan(&lockedUserID)
	if errors.Is(err, pgx.ErrNoRows) {
		// 账户在上一步检查之后被注销。
		return domain.Grant{}, sharederror.New(sharederror.KindNotFound, "user not found")
	}
	if err != nil {
		return domain.Grant{}, fmt.Errorf("lock user %d: %w", userID, err)
	}

	current, err := lockGrant(ctx, tx, userID)
	if err != nil {
		return domain.Grant{}, err
	}

	next, err := mutate(current)
	if err != nil {
		return domain.Grant{}, err
	}

	// 赠送行上的时间一律取 mutate 返回的值（应用层提供的时钟），不用数据库时间覆盖。
	if current == nil {
		_, err = tx.Exec(ctx, `
			INSERT INTO membership_grants (user_id, granted_at, expires_at, revoked_at, reason)
			VALUES ($1, $2, $3, $4, $5)
		`, userID, next.GrantedAt, next.ExpiresAt, next.RevokedAt, next.Reason)
		if err != nil {
			return domain.Grant{}, fmt.Errorf("insert membership grant for user %d: %w", userID, err)
		}
	} else {
		_, err = tx.Exec(ctx, `
			UPDATE membership_grants SET granted_at = $2, expires_at = $3, revoked_at = $4, reason = $5
			WHERE user_id = $1
		`, userID, next.GrantedAt, next.ExpiresAt, next.RevokedAt, next.Reason)
		if err != nil {
			return domain.Grant{}, fmt.Errorf("update membership grant for user %d: %w", userID, err)
		}
	}

	var beforeJSON *string
	if current != nil {
		if beforeJSON, err = encodeGrantAudit(*current); err != nil {
			return domain.Grant{}, fmt.Errorf("encode membership grant before state: %w", err)
		}
	}
	afterJSON, err := encodeGrantAudit(next)
	if err != nil {
		return domain.Grant{}, fmt.Errorf("encode membership grant after state: %w", err)
	}

	// 静态令牌管理员没有账号行，此时 admin_user_id 记为 NULL。
	var adminUserID *int64
	if actor.AdminUserID > 0 {
		adminUserID = &actor.AdminUserID
	}
	_, err = tx.Exec(ctx, `
		INSERT INTO admin_operation_logs (admin_user_id, admin_username, action, target_type, target_id, before_json, after_json, note)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
	`, adminUserID, actor.Username, action, domain.TargetTypeUser, userID, beforeJSON, afterJSON, note)
	if err != nil {
		return domain.Grant{}, fmt.Errorf("insert admin operation log for user %d: %w", userID, err)
	}

	if err := tx.Commit(ctx); err != nil {
		return domain.Grant{}, fmt.Errorf("commit membership grant tx: %w", err)
	}
	return next, nil
}

// lockGrant 锁定并返回账户当前的赠送；没有记录时返回 nil。
func lockGrant(ctx context.Context, tx pgx.Tx, userID int64) (*domain.Grant, error) {
	var grant domain.Grant
	err := tx.QueryRow(ctx, `
		SELECT user_id, granted_at, expires_at, revoked_at, reason
		FROM membership_grants WHERE user_id = $1 FOR UPDATE
	`, userID).Scan(&grant.UserID, &grant.GrantedAt, &grant.ExpiresAt, &grant.RevokedAt, &grant.Reason)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("lock membership grant for user %d: %w", userID, err)
	}
	return &grant, nil
}

// encodeGrantAudit 把一条赠送记录编码成操作记录用的 JSON 文本。
func encodeGrantAudit(grant domain.Grant) (*string, error) {
	raw, err := json.Marshal(grantAuditJSON{
		GrantedAt: grant.GrantedAt,
		ExpiresAt: grant.ExpiresAt,
		RevokedAt: grant.RevokedAt,
		Reason:    grant.Reason,
	})
	if err != nil {
		return nil, err
	}
	encoded := string(raw)
	return &encoded, nil
}
