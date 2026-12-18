package postgres

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"time"

	membershipdomain "gitee.com/oryjk/sumly/sumly_go/internal/membership/domain"
	"gitee.com/oryjk/sumly/sumly_go/internal/user/domain"
	"gitee.com/oryjk/sumly/sumly_go/internal/user/ports"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var _ ports.AdminRepository = (*AdminRepository)(nil)

// adminFromSQL 是管理端用户查询共用的 FROM。每个用户最多一条赠送记录，LEFT JOIN 不会让用户重复出现。
const adminFromSQL = " FROM users u LEFT JOIN membership_grants g ON g.user_id = u.id"

// adminActiveGrantSQL 是「当前有效赠送」的判定，与 membership/domain.Grant.ActiveAt 同口径：
// 未撤销，且没有到期时间或到期时间晚于现在。
const adminActiveGrantSQL = "g.revoked_at IS NULL AND (g.expires_at IS NULL OR g.expires_at > now())"

// adminSummarySQL 统计全站数字。LEFT JOIN 下没有赠送行的用户 g.* 全为 NULL，有效赠送判定对他们
// 反而为真，所以两个 FILTER 都先要求有赠送行。
const adminSummarySQL = `SELECT COUNT(*),
	COUNT(*) FILTER (WHERE g.user_id IS NOT NULL AND ` + adminActiveGrantSQL + `),
	COUNT(*) FILTER (WHERE g.user_id IS NOT NULL AND ` + adminActiveGrantSQL + ` AND g.expires_at IS NOT NULL)` + adminFromSQL

// adminReadTxOptions 让一次查询里的多条语句看到同一个数据快照：只读、可重复读。
var adminReadTxOptions = pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly}

// AdminRepository 是管理端用户只读查询（用户列表、用户详情）的 PostgreSQL 适配器。
type AdminRepository struct {
	pool *pgxpool.Pool
}

func NewAdminRepository(pool *pgxpool.Pool) *AdminRepository {
	return &AdminRepository{pool: pool}
}

// ListAdmin 返回按筛选条件查询的一页用户、筛选后的总数与全站汇总；filter 必须已经过
// domain.NormalizeAdminListFilter 归一化。三条语句在同一个只读的可重复读事务里执行，快照状态用
// 事务内的时钟生成。列表行的 User 只填充 ID、OpenID、Nickname、AvatarURL、Status、CreatedAt；
// Membership 只在用户当前有有效赠送（permanent、timed）时非 nil。
func (r *AdminRepository) ListAdmin(ctx context.Context, filter domain.AdminListFilter) (domain.AdminListResult, error) {
	whereParts := make([]string, 0, 4)
	args := make([]any, 0, 6)
	nextArg := func(v any) string {
		args = append(args, v)
		return "$" + strconv.Itoa(len(args))
	}

	// 拼接 WHERE 时会统一为每个条件加一层括号，所以条件内部可以含 OR，不必自己加括号。
	// LEFT JOIN 下没有赠送行的用户 g.* 全为 NULL，有效赠送判定对他们反而为真：granted 要先把他们
	// 排除，none 则用 g.user_id IS NULL 把他们包含进来。
	switch filter.Member {
	case domain.AdminMemberGranted:
		whereParts = append(whereParts, "g.user_id IS NOT NULL AND "+adminActiveGrantSQL)
	case domain.AdminMemberNone:
		whereParts = append(whereParts, "g.user_id IS NULL OR NOT ("+adminActiveGrantSQL+")")
	}
	if filter.Status != domain.AdminFilterAll {
		whereParts = append(whereParts, "u.status = "+nextArg(filter.Status))
	}
	if filter.Provider == domain.ProviderWechat {
		// 只有 openid、没有任何身份行的老微信用户也算微信。
		whereParts = append(whereParts, "EXISTS (SELECT 1 FROM auth_identities pi WHERE pi.user_id = u.id AND pi.provider = "+nextArg(filter.Provider)+")"+
			" OR (u.openid <> '' AND NOT EXISTS (SELECT 1 FROM auth_identities pi WHERE pi.user_id = u.id))")
	} else if filter.Provider != domain.AdminFilterAll {
		whereParts = append(whereParts, "EXISTS (SELECT 1 FROM auth_identities pi WHERE pi.user_id = u.id AND pi.provider = "+nextArg(filter.Provider)+")")
	}
	if filter.Query != "" {
		likePattern := "%" + escapeILIKE(filter.Query) + "%"
		p := nextArg(likePattern)
		exact := nextArg(filter.Query)
		whereParts = append(whereParts, fmt.Sprintf(
			`CAST(u.id AS TEXT) = %[1]s OR u.nickname ILIKE %[2]s ESCAPE '\' OR u.openid ILIKE %[2]s ESCAPE '\' OR u.phone_number ILIKE %[2]s ESCAPE '\' OR EXISTS (SELECT 1 FROM auth_identities si WHERE si.user_id = u.id AND si.subject ILIKE %[2]s ESCAPE '\')`,
			exact, p,
		))
	}

	whereSQL := adminWhereSQL(whereParts)

	// 三条语句——全站汇总（不带 WHERE）、筛选后的总数、当前页——在同一个只读的可重复读事务里执行：
	// 三者看到同一个快照，并发赠送或撤销时不会对不上。
	tx, err := r.pool.BeginTx(ctx, adminReadTxOptions)
	if err != nil {
		return domain.AdminListResult{}, fmt.Errorf("begin admin user list tx: %w", err)
	}
	defer tx.Rollback(ctx)

	now, err := loadAdminNow(ctx, tx)
	if err != nil {
		return domain.AdminListResult{}, err
	}

	var summary domain.AdminSummary
	if err := tx.QueryRow(ctx, adminSummarySQL).Scan(&summary.TotalUsers, &summary.GrantedMembers, &summary.GrantedTimed); err != nil {
		return domain.AdminListResult{}, fmt.Errorf("summarize admin users: %w", err)
	}

	var total int64
	if err := tx.QueryRow(ctx, "SELECT COUNT(*)"+adminFromSQL+whereSQL, args...).Scan(&total); err != nil {
		return domain.AdminListResult{}, fmt.Errorf("count admin users: %w", err)
	}

	limitPlaceholder := nextArg(filter.Limit)
	offsetPlaceholder := nextArg(filter.Offset)
	listSQL := `
		SELECT u.id, u.nickname, u.avatar_url, u.status, u.created_at, u.openid,
		       COALESCE(ARRAY(SELECT i.provider FROM auth_identities i WHERE i.user_id = u.id ORDER BY i.provider), '{}') AS providers,
		       COALESCE((SELECT i.subject FROM auth_identities i WHERE i.user_id = u.id AND i.provider = 'phone' ORDER BY i.subject LIMIT 1), u.phone_number, '') AS phone,
		       COALESCE((SELECT i.subject FROM auth_identities i WHERE i.user_id = u.id AND i.provider = 'email' ORDER BY i.subject LIMIT 1), '') AS email,
		       g.granted_at, g.expires_at, g.revoked_at, COALESCE(g.reason, '') AS grant_reason` + adminFromSQL + whereSQL + `
		ORDER BY u.created_at DESC, u.id DESC
		LIMIT ` + limitPlaceholder + ` OFFSET ` + offsetPlaceholder

	rows, err := tx.Query(ctx, listSQL, args...)
	if err != nil {
		return domain.AdminListResult{}, fmt.Errorf("list admin users: %w", err)
	}
	defer rows.Close()

	items := make([]domain.AdminUserSummary, 0)
	for rows.Next() {
		var (
			item        domain.AdminUserSummary
			status      string
			providers   []string
			phone       string
			email       string
			grantedAt   *time.Time
			expiresAt   *time.Time
			revokedAt   *time.Time
			grantReason string
		)
		if err := rows.Scan(&item.ID, &item.Nickname, &item.AvatarURL, &status, &item.CreatedAt, &item.OpenID,
			&providers, &phone, &email, &grantedAt, &expiresAt, &revokedAt, &grantReason); err != nil {
			return domain.AdminListResult{}, fmt.Errorf("scan admin user list row: %w", err)
		}
		item.Status = domain.Status(status)
		item.Providers = adminProviders(item.OpenID, providers)
		item.ContactMasked = domain.ContactMasked(phone, email)
		// granted_at 非空说明有赠送行（该列 NOT NULL）。
		if grantedAt != nil {
			snapshot := membershipdomain.NewSnapshot(&membershipdomain.Grant{
				UserID:    item.ID,
				GrantedAt: *grantedAt,
				ExpiresAt: expiresAt,
				RevokedAt: revokedAt,
				Reason:    grantReason,
			}, now)
			if snapshot.State == membershipdomain.StatePermanent || snapshot.State == membershipdomain.StateTimed {
				item.Membership = snapshot
			}
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return domain.AdminListResult{}, fmt.Errorf("iterate admin users: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return domain.AdminListResult{}, fmt.Errorf("commit admin user list tx: %w", err)
	}
	return domain.AdminListResult{Items: items, Total: total, Summary: summary}, nil
}

// GetAdmin 在一个只读的可重复读事务里读取用户详情，快照状态用事务内的时钟生成；Membership 在有
// 赠送记录时非 nil（包含 expired、revoked）。手机号只来自身份行，不读资料里的 users.phone_number。
// 用户不存在时返回零值、false 和 nil。
func (r *AdminRepository) GetAdmin(ctx context.Context, userID int64) (domain.AdminUserDetail, bool, error) {
	tx, err := r.pool.BeginTx(ctx, adminReadTxOptions)
	if err != nil {
		return domain.AdminUserDetail{}, false, fmt.Errorf("begin admin user detail tx: %w", err)
	}
	defer tx.Rollback(ctx)

	var (
		detail domain.AdminUserDetail
		status string
	)
	err = tx.QueryRow(ctx, `
		SELECT id, openid, nickname, avatar_url, real_name, status, created_at, updated_at
		FROM users WHERE id = $1
	`, userID).Scan(&detail.ID, &detail.OpenID, &detail.Nickname, &detail.AvatarURL, &detail.RealName,
		&status, &detail.CreatedAt, &detail.UpdatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.AdminUserDetail{}, false, nil
	}
	if err != nil {
		return domain.AdminUserDetail{}, false, fmt.Errorf("load admin user %d: %w", userID, err)
	}
	detail.Status = domain.Status(status)

	now, err := loadAdminNow(ctx, tx)
	if err != nil {
		return domain.AdminUserDetail{}, false, err
	}

	identities, err := loadAdminIdentities(ctx, tx, userID)
	if err != nil {
		return domain.AdminUserDetail{}, false, err
	}
	// 只有 openid、没有任何身份行的老微信用户没有身份行可查，补一条 wechat 身份。
	if detail.OpenID != "" && len(identities) == 0 {
		identities = append(identities, domain.AdminIdentity{Provider: domain.ProviderWechat, Masked: domain.MaskOpaque(detail.OpenID)})
	}
	detail.Identities = identities

	membership, err := loadAdminMembership(ctx, tx, userID, now)
	if err != nil {
		return domain.AdminUserDetail{}, false, err
	}
	detail.Membership = membership

	activeSessions, lastAuthenticatedAt, err := loadAdminSessions(ctx, tx, userID)
	if err != nil {
		return domain.AdminUserDetail{}, false, err
	}
	detail.ActiveSessions = activeSessions
	detail.LastAuthenticatedAt = lastAuthenticatedAt

	if err := tx.Commit(ctx); err != nil {
		return domain.AdminUserDetail{}, false, fmt.Errorf("commit admin user detail tx: %w", err)
	}
	return detail, true, nil
}

// adminProviders 返回用户登录方式的去重、字母序列表。原生认证注册时总会同时写入身份行，
// 所以「没有任何身份行」的用户就是只有 openid 的老微信用户，按 wechat 计。
func adminProviders(openID string, identityProviders []string) []string {
	providers := make([]string, 0, len(identityProviders)+1)
	providers = append(providers, identityProviders...)
	slices.Sort(providers)
	providers = slices.Compact(providers)
	if len(providers) == 0 && openID != "" {
		providers = append(providers, domain.ProviderWechat)
	}
	return providers
}

// loadAdminIdentities 读取用户全部身份行并脱敏，按提供商排序。
func loadAdminIdentities(ctx context.Context, tx pgx.Tx, userID int64) ([]domain.AdminIdentity, error) {
	rows, err := tx.Query(ctx, `
		SELECT i.provider, i.subject,
		       COALESCE((SELECT e.subject FROM auth_identities e WHERE e.user_id = i.user_id AND e.provider = 'email' LIMIT 1), '') AS linked_email
		FROM auth_identities i WHERE i.user_id = $1 ORDER BY i.provider
	`, userID)
	if err != nil {
		return nil, fmt.Errorf("list identities of admin user %d: %w", userID, err)
	}
	defer rows.Close()

	identities := make([]domain.AdminIdentity, 0, 2)
	for rows.Next() {
		var provider, subject, linkedEmail string
		if err := rows.Scan(&provider, &subject, &linkedEmail); err != nil {
			return nil, fmt.Errorf("scan identity of admin user %d: %w", userID, err)
		}
		identities = append(identities, adminIdentity(provider, subject, linkedEmail))
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate identities of admin user %d: %w", userID, err)
	}
	return identities, nil
}

// adminIdentity 把一条身份行转成脱敏后的展示项；只有 apple、google 关联了邮箱时才带关联邮箱。
func adminIdentity(provider, subject, linkedEmail string) domain.AdminIdentity {
	identity := domain.AdminIdentity{Provider: provider, Masked: domain.MaskIdentity(provider, subject)}
	if (provider == domain.ProviderApple || provider == domain.ProviderGoogle) && linkedEmail != "" {
		masked := domain.MaskEmail(linkedEmail)
		identity.LinkedEmailMasked = &masked
	}
	return identity
}

// loadAdminNow 读取事务内的时钟。可重复读事务里 now() 是事务开始时刻、整条事务稳定，所以 SQL 里
// 的有效期判定与 Go 侧的快照状态用的是同一个时刻。
func loadAdminNow(ctx context.Context, tx pgx.Tx) (time.Time, error) {
	var now time.Time
	if err := tx.QueryRow(ctx, "SELECT now()").Scan(&now); err != nil {
		return time.Time{}, fmt.Errorf("load admin user clock: %w", err)
	}
	return now, nil
}

// loadAdminMembership 读取用户的赠送记录并生成 now 这一时刻的快照；任何状态都保留，没有记录时返回 nil。
func loadAdminMembership(ctx context.Context, tx pgx.Tx, userID int64, now time.Time) (*membershipdomain.Snapshot, error) {
	grant := membershipdomain.Grant{UserID: userID}
	err := tx.QueryRow(ctx, `
		SELECT granted_at, expires_at, revoked_at, reason FROM membership_grants WHERE user_id = $1
	`, userID).Scan(&grant.GrantedAt, &grant.ExpiresAt, &grant.RevokedAt, &grant.Reason)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("load membership grant of admin user %d: %w", userID, err)
	}
	return membershipdomain.NewSnapshot(&grant, now), nil
}

// loadAdminSessions 统计用户当前有效会话的数量与其中最近一次认证时间；没有有效会话时该时间为 nil。
func loadAdminSessions(ctx context.Context, tx pgx.Tx, userID int64) (int64, *time.Time, error) {
	var (
		activeSessions      int64
		lastAuthenticatedAt *time.Time
	)
	err := tx.QueryRow(ctx, `
		SELECT COUNT(*), MAX(authenticated_at) FROM auth_sessions WHERE user_id = $1 AND expires_at > now()
	`, userID).Scan(&activeSessions, &lastAuthenticatedAt)
	if err != nil {
		return 0, nil, fmt.Errorf("count sessions of admin user %d: %w", userID, err)
	}
	return activeSessions, lastAuthenticatedAt, nil
}

// adminWhereSQL 用 AND 拼接筛选条件，并统一为每个条件加一层括号，所以条件内部可以含 OR。
// 没有条件时返回空串。
func adminWhereSQL(conditions []string) string {
	if len(conditions) == 0 {
		return ""
	}
	wrapped := make([]string, len(conditions))
	for i, condition := range conditions {
		wrapped[i] = "(" + condition + ")"
	}
	return " WHERE " + strings.Join(wrapped, " AND ")
}

// adminLikeEscaper 把 LIKE / ILIKE 模式里的转义符与通配符换成它们的字面形式。strings.Replacer 并发安全，
// 建成一次反复使用。
var adminLikeEscaper = strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`)

// escapeILIKE 转义搜索关键词，让它按字面匹配；SQL 里需配合 ESCAPE '\'。
func escapeILIKE(s string) string {
	return adminLikeEscaper.Replace(s)
}
