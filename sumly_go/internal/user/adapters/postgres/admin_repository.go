package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"time"

	membershipdomain "gitee.com/oryjk/sumly/sumly_go/internal/membership/domain"
	sharederror "gitee.com/oryjk/sumly/sumly_go/internal/shared/domain"
	"gitee.com/oryjk/sumly/sumly_go/internal/user/domain"
	"gitee.com/oryjk/sumly/sumly_go/internal/user/ports"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var _ ports.AdminRepository = (*AdminRepository)(nil)

// adminFromSQL 是管理端用户查询共用的 FROM。所有关联表按 user_id 唯一（或按 user_id 分组），
// LEFT JOIN 不会让用户重复出现。
const adminFromSQL = ` FROM users u
	LEFT JOIN membership_grants g ON g.user_id = u.id
	LEFT JOIN admin_user_profiles p ON p.user_id = u.id
	LEFT JOIN user_client_channels c ON c.user_id = u.id
	LEFT JOIN holdings_snapshots h ON h.user_id = u.id
	LEFT JOIN (
		SELECT user_id, MAX(authenticated_at) AS max_auth_at
		FROM auth_sessions
		GROUP BY user_id
	) sa ON sa.user_id = u.id`

// adminActiveGrantSQL 是「当前有效赠送」的判定，与 membership/domain.Grant.ActiveAt 同口径：
// 未撤销，且没有到期时间或到期时间晚于现在。
const adminActiveGrantSQL = "g.revoked_at IS NULL AND (g.expires_at IS NULL OR g.expires_at > now())"

// adminEffectiveUserTypeSQL 与 domain.ResolveUserType 同口径：
// 人工标记 > dev- openid > debug 首次渠道 > 默认 normal。绝不猜测邮箱或昵称。
const adminEffectiveUserTypeSQL = `CASE
	WHEN p.user_id IS NOT NULL THEN p.user_type
	WHEN u.openid LIKE 'dev-%' THEN 'test'
	WHEN c.first_channel = 'debug' THEN 'test'
	ELSE 'normal'
END`

// adminEffectiveUserTypeSourceSQL 说明生效分类的来源，与 adminEffectiveUserTypeSQL 严格一一对应。
const adminEffectiveUserTypeSourceSQL = `CASE
	WHEN p.user_id IS NOT NULL THEN 'manual'
	WHEN u.openid LIKE 'dev-%' THEN 'auto_dev'
	WHEN c.first_channel = 'debug' THEN 'auto_debug'
	ELSE 'default'
END`

// adminHoldingsRecordCountSQL 从持仓快照 JSONB 中仅提取记录笔数，不暴露任何克重、金额或正文。
const adminHoldingsRecordCountSQL = `CASE
	WHEN h.user_id IS NOT NULL AND jsonb_typeof(h.document->'records') = 'array'
	THEN jsonb_array_length(h.document->'records')
	ELSE 0
END`

// adminLastActiveAtSQL 计算用户最近活跃时间：会话认证、持仓同步、渠道上报三者取最晚，全为 NULL 则 NULL。
const adminLastActiveAtSQL = "GREATEST(sa.max_auth_at, h.updated_at, c.last_seen_at)"

// adminSummarySQL 统计全站汇总指标（含全站与真实用户双口径），与当页查询在同一只读快照内执行。
const adminSummarySQL = `SELECT
	COUNT(*),
	COUNT(*) FILTER (WHERE (` + adminEffectiveUserTypeSQL + `) = 'normal'),
	COUNT(*) FILTER (WHERE (` + adminEffectiveUserTypeSQL + `) IN ('internal', 'test')),
	COUNT(*) FILTER (WHERE (` + adminEffectiveUserTypeSQL + `) = 'normal' AND (` + adminHoldingsRecordCountSQL + `) > 0),
	COUNT(*) FILTER (WHERE (` + adminEffectiveUserTypeSQL + `) = 'normal' AND ` + adminLastActiveAtSQL + ` >= now() - interval '7 days'),
	COUNT(*) FILTER (WHERE g.user_id IS NOT NULL AND ` + adminActiveGrantSQL + `),
	COUNT(*) FILTER (WHERE g.user_id IS NOT NULL AND ` + adminActiveGrantSQL + ` AND g.expires_at IS NOT NULL),
	COUNT(*) FILTER (WHERE (` + adminEffectiveUserTypeSQL + `) = 'normal' AND g.user_id IS NOT NULL AND ` + adminActiveGrantSQL + `),
	COUNT(*) FILTER (WHERE (` + adminEffectiveUserTypeSQL + `) = 'normal' AND g.user_id IS NOT NULL AND ` + adminActiveGrantSQL + ` AND g.expires_at IS NOT NULL)` + adminFromSQL

// adminReadTxOptions 让一次查询里的多条语句看到同一个数据快照：只读、可重复读。
var adminReadTxOptions = pgx.TxOptions{IsoLevel: pgx.RepeatableRead, AccessMode: pgx.ReadOnly}

// AdminRepository 是管理端用户查询与写操作的 PostgreSQL 适配器。
type AdminRepository struct {
	pool *pgxpool.Pool
}

func NewAdminRepository(pool *pgxpool.Pool) *AdminRepository {
	return &AdminRepository{pool: pool}
}

type profileAuditJSON struct {
	UserType  string `json:"user_type"`
	AdminNote string `json:"admin_note"`
}

type statusAuditJSON struct {
	Status string `json:"status"`
}

// ListAdmin 返回按筛选条件查询的一页用户、筛选后的总数与全站汇总；filter 必须已经过
// domain.NormalizeAdminListFilter 归一化。三条语句在同一个只读的可重复读事务里执行，快照状态用
// 事务内的时钟生成。列表行的 User 只填充 ID、OpenID、Nickname、AvatarURL、Status、CreatedAt；
// Membership 只在用户当前有有效赠送（permanent、timed）时非 nil。
func (r *AdminRepository) ListAdmin(ctx context.Context, filter domain.AdminListFilter) (domain.AdminListResult, error) {
	whereParts := make([]string, 0, 7)
	args := make([]any, 0, 8)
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
	switch filter.UserType {
	case domain.AdminUserTypeReal, string(domain.UserTypeNormal):
		whereParts = append(whereParts, "("+adminEffectiveUserTypeSQL+") = 'normal'")
	case string(domain.UserTypeInternal):
		whereParts = append(whereParts, "("+adminEffectiveUserTypeSQL+") = 'internal'")
	case string(domain.UserTypeTest):
		whereParts = append(whereParts, "("+adminEffectiveUserTypeSQL+") = 'test'")
	}
	switch filter.Channel {
	case domain.AdminChannelUnknown:
		whereParts = append(whereParts, "c.last_channel IS NULL")
	case string(domain.ClientChannelAppStore), string(domain.ClientChannelTestFlight), string(domain.ClientChannelDebug):
		whereParts = append(whereParts, "c.last_channel = "+nextArg(filter.Channel))
	}
	switch filter.Holdings {
	case domain.AdminHoldingsYes:
		whereParts = append(whereParts, "("+adminHoldingsRecordCountSQL+") > 0")
	case domain.AdminHoldingsNo:
		whereParts = append(whereParts, "("+adminHoldingsRecordCountSQL+") = 0")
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

	var orderBySQL string
	switch filter.Sort {
	case domain.AdminSortActiveDesc:
		orderBySQL = " ORDER BY last_active_at DESC NULLS LAST, u.created_at DESC, u.id DESC"
	case domain.AdminSortHoldingsDesc:
		orderBySQL = " ORDER BY holdings_record_count DESC, holdings_updated_at DESC NULLS LAST, u.created_at DESC, u.id DESC"
	default:
		orderBySQL = " ORDER BY u.created_at DESC, u.id DESC"
	}

	// 三条语句——全站汇总（不带 WHERE）、筛选后的总数、当前页——在同一个只读的可重复读事务里执行：
	// 三者看到同一个快照，并发赠送、改分类或记账时不会对不上。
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
	if err := tx.QueryRow(ctx, adminSummarySQL).Scan(
		&summary.TotalUsers,
		&summary.RealUsers,
		&summary.InternalTestUsers,
		&summary.RealWithHoldings,
		&summary.RealActive7d,
		&summary.GrantedMembers,
		&summary.GrantedTimed,
		&summary.RealGrantedMembers,
		&summary.RealGrantedTimed,
	); err != nil {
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
		       g.granted_at, g.expires_at, g.revoked_at, COALESCE(g.reason, '') AS grant_reason,
		       (` + adminEffectiveUserTypeSQL + `) AS user_type,
		       (` + adminEffectiveUserTypeSourceSQL + `) AS user_type_source,
		       COALESCE(p.admin_note, '') AS admin_note,
		       c.last_channel,
		       (` + adminHoldingsRecordCountSQL + `) AS holdings_record_count,
		       COALESCE(h.revision, 0) AS holdings_revision,
		       h.updated_at AS holdings_updated_at,
		       ` + adminLastActiveAtSQL + ` AS last_active_at,
		       (SELECT COUNT(*) FROM user_feedbacks uf WHERE uf.user_id = u.id) AS feedback_count` +
		adminFromSQL + whereSQL + orderBySQL + `
		LIMIT ` + limitPlaceholder + ` OFFSET ` + offsetPlaceholder

	rows, err := tx.Query(ctx, listSQL, args...)
	if err != nil {
		return domain.AdminListResult{}, fmt.Errorf("list admin users: %w", err)
	}
	defer rows.Close()

	items := make([]domain.AdminUserSummary, 0)
	for rows.Next() {
		var (
			item           domain.AdminUserSummary
			status         string
			providers      []string
			phone          string
			email          string
			grantedAt      *time.Time
			expiresAt      *time.Time
			revokedAt      *time.Time
			grantReason    string
			userType       string
			userTypeSource string
			lastChannel    *string
			feedbackCount  int64
		)
		if err := rows.Scan(
			&item.ID, &item.Nickname, &item.AvatarURL, &status, &item.CreatedAt, &item.OpenID,
			&providers, &phone, &email, &grantedAt, &expiresAt, &revokedAt, &grantReason,
			&userType, &userTypeSource, &item.AdminNote, &lastChannel,
			&item.Holdings.RecordCount, &item.Holdings.Revision, &item.Holdings.UpdatedAt,
			&item.LastActiveAt, &feedbackCount,
		); err != nil {
			return domain.AdminListResult{}, fmt.Errorf("scan admin user list row: %w", err)
		}
		item.Status = domain.Status(status)
		item.Providers = adminProviders(item.OpenID, providers)
		item.ContactMasked = domain.ContactMasked(phone, email)
		item.UserType = domain.UserType(userType)
		item.UserTypeSource = domain.UserTypeSource(userTypeSource)
		if lastChannel != nil {
			ch := domain.ClientChannel(*lastChannel)
			item.ClientChannel = &ch
		}
		item.FeedbackCount = int(feedbackCount)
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
	detail.IsDevOpenID = domain.IsDevOpenID(detail.OpenID)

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

	activeSessions, lastAuthenticatedAt, maxSessionAuthAt, err := loadAdminSessions(ctx, tx, userID)
	if err != nil {
		return domain.AdminUserDetail{}, false, err
	}
	detail.ActiveSessions = activeSessions
	detail.LastAuthenticatedAt = lastAuthenticatedAt

	manualType, adminNote, profileUpdatedBy, profileUpdatedAt, err := loadAdminProfile(ctx, tx, userID)
	if err != nil {
		return domain.AdminUserDetail{}, false, err
	}
	detail.AdminNote = adminNote
	detail.ProfileUpdatedBy = profileUpdatedBy
	detail.ProfileUpdatedAt = profileUpdatedAt

	clientChannel, err := loadAdminClientChannel(ctx, tx, userID)
	if err != nil {
		return domain.AdminUserDetail{}, false, err
	}
	detail.ClientChannel = clientChannel

	var firstChannel *domain.ClientChannel
	var channelLastSeenAt *time.Time
	if clientChannel != nil {
		first := clientChannel.First
		firstChannel = &first
		lastSeen := clientChannel.LastSeenAt
		channelLastSeenAt = &lastSeen
	}
	detail.UserType, detail.UserTypeSource = domain.ResolveUserType(manualType, detail.OpenID, firstChannel)

	holdings, err := loadAdminHoldings(ctx, tx, userID)
	if err != nil {
		return domain.AdminUserDetail{}, false, err
	}
	detail.Holdings = holdings
	detail.LastActiveAt = domain.LatestTime(maxSessionAuthAt, holdings.UpdatedAt, channelLastSeenAt)

	feedbackCount, recentFeedbacks, err := loadAdminFeedbacks(ctx, tx, userID)
	if err != nil {
		return domain.AdminUserDetail{}, false, err
	}
	detail.FeedbackCount = feedbackCount
	detail.RecentFeedbacks = recentFeedbacks

	operationLogs, err := loadAdminOperationLogs(ctx, tx, userID)
	if err != nil {
		return domain.AdminUserDetail{}, false, err
	}
	detail.OperationLogs = operationLogs

	if err := tx.Commit(ctx); err != nil {
		return domain.AdminUserDetail{}, false, fmt.Errorf("commit admin user detail tx: %w", err)
	}
	return detail, true, nil
}

// UpdateAdminProfile 在单事务内锁定用户行、upsert admin_user_profiles 并写入 admin_operation_logs。
func (r *AdminRepository) UpdateAdminProfile(ctx context.Context, userID int64, actor ports.AdminActor, userType domain.UserType, adminNote string) (domain.AdminUserProfileResult, error) {
	tx, err := r.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.ReadCommitted})
	if err != nil {
		return domain.AdminUserProfileResult{}, fmt.Errorf("begin admin user profile tx: %w", err)
	}
	defer tx.Rollback(ctx)

	var lockedUserID int64
	err = tx.QueryRow(ctx, `SELECT id FROM users WHERE id = $1 FOR UPDATE`, userID).Scan(&lockedUserID)
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.AdminUserProfileResult{}, sharederror.New(sharederror.KindNotFound, "user not found")
	}
	if err != nil {
		return domain.AdminUserProfileResult{}, fmt.Errorf("lock user %d: %w", userID, err)
	}

	var (
		beforeJSON *string
		prevType   string
		prevNote   string
	)
	err = tx.QueryRow(ctx, `
		SELECT user_type, admin_note FROM admin_user_profiles WHERE user_id = $1 FOR UPDATE
	`, userID).Scan(&prevType, &prevNote)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return domain.AdminUserProfileResult{}, fmt.Errorf("lock admin profile for user %d: %w", userID, err)
	}
	if err == nil {
		encoded, marshalErr := encodeAuditJSON(profileAuditJSON{UserType: prevType, AdminNote: prevNote})
		if marshalErr != nil {
			return domain.AdminUserProfileResult{}, fmt.Errorf("encode admin profile before state: %w", marshalErr)
		}
		beforeJSON = encoded
	}

	var updatedAt time.Time
	err = tx.QueryRow(ctx, `
		INSERT INTO admin_user_profiles (user_id, user_type, admin_note, updated_by, updated_at)
		VALUES ($1, $2, $3, $4, NOW())
		ON CONFLICT (user_id) DO UPDATE
		SET user_type = EXCLUDED.user_type,
		    admin_note = EXCLUDED.admin_note,
		    updated_by = EXCLUDED.updated_by,
		    updated_at = NOW()
		RETURNING updated_at
	`, userID, string(userType), adminNote, actor.Username).Scan(&updatedAt)
	if err != nil {
		return domain.AdminUserProfileResult{}, fmt.Errorf("upsert admin profile for user %d: %w", userID, err)
	}

	afterJSON, err := encodeAuditJSON(profileAuditJSON{UserType: string(userType), AdminNote: adminNote})
	if err != nil {
		return domain.AdminUserProfileResult{}, fmt.Errorf("encode admin profile after state: %w", err)
	}

	if err := insertAdminOperationLog(ctx, tx, actor, domain.AdminActionUserProfileUpdate, userID, beforeJSON, afterJSON, adminNote); err != nil {
		return domain.AdminUserProfileResult{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return domain.AdminUserProfileResult{}, fmt.Errorf("commit admin user profile tx: %w", err)
	}
	return domain.AdminUserProfileResult{
		UserType:         userType,
		UserTypeSource:   domain.UserTypeSourceManual,
		AdminNote:        adminNote,
		ProfileUpdatedBy: actor.Username,
		ProfileUpdatedAt: updatedAt,
	}, nil
}

// UpdateAdminStatus 在单事务内锁定用户行、校验状态变化、更新 users.status（冻结时清除 auth_sessions）
// 并写入 admin_operation_logs。用户不存在返回 KindNotFound，状态未变化返回 KindConflict。
func (r *AdminRepository) UpdateAdminStatus(ctx context.Context, userID int64, actor ports.AdminActor, status domain.Status, reason string) (domain.AdminUserStatusResult, error) {
	tx, err := r.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.ReadCommitted})
	if err != nil {
		return domain.AdminUserStatusResult{}, fmt.Errorf("begin admin user status tx: %w", err)
	}
	defer tx.Rollback(ctx)

	var currentStatus string
	err = tx.QueryRow(ctx, `SELECT status FROM users WHERE id = $1 FOR UPDATE`, userID).Scan(&currentStatus)
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.AdminUserStatusResult{}, sharederror.New(sharederror.KindNotFound, "user not found")
	}
	if err != nil {
		return domain.AdminUserStatusResult{}, fmt.Errorf("lock user %d: %w", userID, err)
	}
	if domain.Status(currentStatus) == status {
		return domain.AdminUserStatusResult{}, sharederror.New(sharederror.KindConflict, "用户状态未变化")
	}

	var updatedAt time.Time
	err = tx.QueryRow(ctx, `
		UPDATE users SET status = $2, updated_at = NOW() WHERE id = $1 RETURNING updated_at
	`, userID, string(status)).Scan(&updatedAt)
	if err != nil {
		return domain.AdminUserStatusResult{}, fmt.Errorf("update status for user %d: %w", userID, err)
	}

	if status == domain.StatusFrozen {
		if _, err := tx.Exec(ctx, `DELETE FROM auth_sessions WHERE user_id = $1`, userID); err != nil {
			return domain.AdminUserStatusResult{}, fmt.Errorf("revoke auth sessions for user %d: %w", userID, err)
		}
	}

	action := domain.AdminActionUserStatusUnfreeze
	if status == domain.StatusFrozen {
		action = domain.AdminActionUserStatusFreeze
	}
	beforeJSON, err := encodeAuditJSON(statusAuditJSON{Status: currentStatus})
	if err != nil {
		return domain.AdminUserStatusResult{}, fmt.Errorf("encode user status before state: %w", err)
	}
	afterJSON, err := encodeAuditJSON(statusAuditJSON{Status: string(status)})
	if err != nil {
		return domain.AdminUserStatusResult{}, fmt.Errorf("encode user status after state: %w", err)
	}
	if err := insertAdminOperationLog(ctx, tx, actor, action, userID, beforeJSON, afterJSON, reason); err != nil {
		return domain.AdminUserStatusResult{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return domain.AdminUserStatusResult{}, fmt.Errorf("commit admin user status tx: %w", err)
	}
	return domain.AdminUserStatusResult{
		Status:    status,
		UpdatedAt: updatedAt,
	}, nil
}

func insertAdminOperationLog(ctx context.Context, tx pgx.Tx, actor ports.AdminActor, action string, userID int64, beforeJSON, afterJSON *string, note string) error {
	var adminUserID *int64
	if actor.AdminUserID > 0 {
		id := actor.AdminUserID
		adminUserID = &id
	}
	_, err := tx.Exec(ctx, `
		INSERT INTO admin_operation_logs (admin_user_id, admin_username, action, target_type, target_id, before_json, after_json, note)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
	`, adminUserID, actor.Username, action, domain.AdminTargetTypeUser, userID, beforeJSON, afterJSON, note)
	if err != nil {
		return fmt.Errorf("insert admin operation log for user %d: %w", userID, err)
	}
	return nil
}

func encodeAuditJSON(value any) (*string, error) {
	raw, err := json.Marshal(value)
	if err != nil {
		return nil, err
	}
	encoded := string(raw)
	return &encoded, nil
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

// loadAdminSessions 统计用户当前有效会话数、有效会话中最近认证时间，以及全部会话中最近认证时间（供 last_active_at 使用）。
func loadAdminSessions(ctx context.Context, tx pgx.Tx, userID int64) (int64, *time.Time, *time.Time, error) {
	var (
		activeSessions      int64
		lastAuthenticatedAt *time.Time
		maxSessionAuthAt    *time.Time
	)
	err := tx.QueryRow(ctx, `
		SELECT COUNT(*) FILTER (WHERE expires_at > now()),
		       MAX(authenticated_at) FILTER (WHERE expires_at > now()),
		       MAX(authenticated_at)
		FROM auth_sessions WHERE user_id = $1
	`, userID).Scan(&activeSessions, &lastAuthenticatedAt, &maxSessionAuthAt)
	if err != nil {
		return 0, nil, nil, fmt.Errorf("count sessions of admin user %d: %w", userID, err)
	}
	return activeSessions, lastAuthenticatedAt, maxSessionAuthAt, nil
}

func loadAdminProfile(ctx context.Context, tx pgx.Tx, userID int64) (*domain.UserType, string, string, *time.Time, error) {
	var (
		rawType   string
		adminNote string
		updatedBy string
		updatedAt time.Time
	)
	err := tx.QueryRow(ctx, `
		SELECT user_type, admin_note, updated_by, updated_at
		FROM admin_user_profiles WHERE user_id = $1
	`, userID).Scan(&rawType, &adminNote, &updatedBy, &updatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, "", "", nil, nil
	}
	if err != nil {
		return nil, "", "", nil, fmt.Errorf("load admin profile of user %d: %w", userID, err)
	}
	userType := domain.UserType(rawType)
	return &userType, adminNote, updatedBy, &updatedAt, nil
}

func loadAdminClientChannel(ctx context.Context, tx pgx.Tx, userID int64) (*domain.AdminClientChannelDetail, error) {
	var (
		first      string
		last       string
		lastSeenAt time.Time
	)
	err := tx.QueryRow(ctx, `
		SELECT first_channel, last_channel, last_seen_at
		FROM user_client_channels WHERE user_id = $1
	`, userID).Scan(&first, &last, &lastSeenAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("load client channel of user %d: %w", userID, err)
	}
	return &domain.AdminClientChannelDetail{
		First:      domain.ClientChannel(first),
		Last:       domain.ClientChannel(last),
		LastSeenAt: lastSeenAt,
	}, nil
}

func loadAdminHoldings(ctx context.Context, tx pgx.Tx, userID int64) (domain.AdminHoldingsDetail, error) {
	var (
		revision    int64
		ledgerCount int
		recordCount int
		updatedAt   time.Time
	)
	err := tx.QueryRow(ctx, `
		SELECT revision,
		       CASE WHEN jsonb_typeof(document->'books') = 'array' THEN jsonb_array_length(document->'books') ELSE 0 END,
		       CASE WHEN jsonb_typeof(document->'records') = 'array' THEN jsonb_array_length(document->'records') ELSE 0 END,
		       updated_at
		FROM holdings_snapshots WHERE user_id = $1
	`, userID).Scan(&revision, &ledgerCount, &recordCount, &updatedAt)
	if errors.Is(err, pgx.ErrNoRows) {
		return domain.AdminHoldingsDetail{}, nil
	}
	if err != nil {
		return domain.AdminHoldingsDetail{}, fmt.Errorf("load holdings metadata of user %d: %w", userID, err)
	}
	return domain.AdminHoldingsDetail{
		HasSnapshot: true,
		LedgerCount: ledgerCount,
		RecordCount: recordCount,
		Revision:    revision,
		UpdatedAt:   &updatedAt,
	}, nil
}

func loadAdminFeedbacks(ctx context.Context, tx pgx.Tx, userID int64) (int, []domain.AdminRecentFeedback, error) {
	var total int64
	if err := tx.QueryRow(ctx, `SELECT COUNT(*) FROM user_feedbacks WHERE user_id = $1`, userID).Scan(&total); err != nil {
		return 0, nil, fmt.Errorf("count feedbacks of admin user %d: %w", userID, err)
	}
	rows, err := tx.Query(ctx, `
		SELECT id, category, content, status, created_at
		FROM user_feedbacks
		WHERE user_id = $1
		ORDER BY created_at DESC, id DESC
		LIMIT $2
	`, userID, domain.AdminRecentItemsLimit)
	if err != nil {
		return 0, nil, fmt.Errorf("list recent feedbacks of admin user %d: %w", userID, err)
	}
	defer rows.Close()

	items := make([]domain.AdminRecentFeedback, 0)
	for rows.Next() {
		var (
			item    domain.AdminRecentFeedback
			content string
		)
		if err := rows.Scan(&item.ID, &item.Category, &content, &item.Status, &item.CreatedAt); err != nil {
			return 0, nil, fmt.Errorf("scan feedback of admin user %d: %w", userID, err)
		}
		item.ContentPreview = domain.TruncateContentPreview(content, domain.AdminFeedbackPreviewRunes)
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		return 0, nil, fmt.Errorf("iterate feedbacks of admin user %d: %w", userID, err)
	}
	return int(total), items, nil
}

func loadAdminOperationLogs(ctx context.Context, tx pgx.Tx, userID int64) ([]domain.AdminOperationLog, error) {
	rows, err := tx.Query(ctx, `
		SELECT id, admin_username, action, note, created_at
		FROM admin_operation_logs
		WHERE target_type = $1 AND target_id = $2
		ORDER BY created_at DESC, id DESC
		LIMIT $3
	`, domain.AdminTargetTypeUser, userID, domain.AdminRecentItemsLimit)
	if err != nil {
		return nil, fmt.Errorf("list operation logs of admin user %d: %w", userID, err)
	}
	defer rows.Close()

	logs := make([]domain.AdminOperationLog, 0)
	for rows.Next() {
		var entry domain.AdminOperationLog
		if err := rows.Scan(&entry.ID, &entry.AdminUsername, &entry.Action, &entry.Note, &entry.CreatedAt); err != nil {
			return nil, fmt.Errorf("scan operation log of admin user %d: %w", userID, err)
		}
		logs = append(logs, entry)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("iterate operation logs of admin user %d: %w", userID, err)
	}
	return logs, nil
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
