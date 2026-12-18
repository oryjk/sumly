package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"maps"
	"slices"
	"testing"
	"time"

	"gitee.com/oryjk/sumly/sumly_go/internal/membership/domain"
	"gitee.com/oryjk/sumly/sumly_go/internal/membership/ports"
	sharederror "gitee.com/oryjk/sumly/sumly_go/internal/shared/domain"
	"gitee.com/oryjk/sumly/sumly_go/internal/testsupport"
	"github.com/jackc/pgx/v5/pgxpool"
)

// dbTime 把时间截断到 PostgreSQL 的微秒精度，这样从库里读回的值能与它直接比较。
func dbTime(t time.Time) time.Time {
	return t.Truncate(time.Microsecond)
}

func insertUser(t *testing.T, pool *pgxpool.Pool) int64 {
	t.Helper()
	var id int64
	err := pool.QueryRow(context.Background(), `
		INSERT INTO users (openid, nickname) VALUES ($1, $2) RETURNING id;
	`, "openid-"+t.Name(), "测试用户").Scan(&id)
	if err != nil {
		t.Fatalf("insert user: %v", err)
	}
	return id
}

func insertAdminUser(t *testing.T, pool *pgxpool.Pool, username string) int64 {
	t.Helper()
	var id int64
	err := pool.QueryRow(context.Background(), `
		INSERT INTO admin_users (username, password_hash) VALUES ($1, 'test-hash') RETURNING id;
	`, username).Scan(&id)
	if err != nil {
		t.Fatalf("insert admin user: %v", err)
	}
	return id
}

// grantRow 是 membership_grants 一行的只读视图。
type grantRow struct {
	userID    int64
	grantedAt time.Time
	expiresAt *time.Time
	revokedAt *time.Time
	reason    string
}

func sameTime(a, b *time.Time) bool {
	if a == nil || b == nil {
		return a == b
	}
	return a.Equal(*b)
}

func loadGrantRow(t *testing.T, pool *pgxpool.Pool, userID int64) grantRow {
	t.Helper()
	var row grantRow
	err := pool.QueryRow(context.Background(), `
		SELECT user_id, granted_at, expires_at, revoked_at, reason
		FROM membership_grants WHERE user_id = $1;
	`, userID).Scan(&row.userID, &row.grantedAt, &row.expiresAt, &row.revokedAt, &row.reason)
	if err != nil {
		t.Fatalf("load membership grant for user %d: %v", userID, err)
	}
	return row
}

func countGrantRows(t *testing.T, pool *pgxpool.Pool, userID int64) int64 {
	t.Helper()
	var count int64
	err := pool.QueryRow(context.Background(),
		`SELECT COUNT(*) FROM membership_grants WHERE user_id = $1;`, userID).Scan(&count)
	if err != nil {
		t.Fatalf("count membership grants for user %d: %v", userID, err)
	}
	return count
}

// assertGrantRow 断言库里的赠送行与 want 逐列一致，并返回读到的行。
func assertGrantRow(t *testing.T, pool *pgxpool.Pool, want domain.Grant) grantRow {
	t.Helper()
	row := loadGrantRow(t, pool, want.UserID)
	if row.userID != want.UserID ||
		!row.grantedAt.Equal(want.GrantedAt) ||
		!sameTime(row.expiresAt, want.ExpiresAt) ||
		!sameTime(row.revokedAt, want.RevokedAt) ||
		row.reason != want.Reason {
		t.Fatalf("membership_grants row = %+v, want %+v", row, want)
	}
	return row
}

// operationLogRow 是 admin_operation_logs 一行的只读视图；JSON 列为 NULL 时是 nil。
type operationLogRow struct {
	action        string
	adminUserID   *int64
	adminUsername string
	beforeJSON    []byte
	afterJSON     []byte
	note          string
}

// loadOperationLogs 按写入顺序返回针对该用户的操作记录。
func loadOperationLogs(t *testing.T, pool *pgxpool.Pool, userID int64) []operationLogRow {
	t.Helper()
	rows, err := pool.Query(context.Background(), `
		SELECT action, admin_user_id, admin_username, before_json, after_json, note
		FROM admin_operation_logs WHERE target_type = 'user' AND target_id = $1 ORDER BY id;
	`, userID)
	if err != nil {
		t.Fatalf("load operation logs for user %d: %v", userID, err)
	}
	defer rows.Close()

	logs := make([]operationLogRow, 0)
	for rows.Next() {
		var log operationLogRow
		if err := rows.Scan(&log.action, &log.adminUserID, &log.adminUsername, &log.beforeJSON, &log.afterJSON, &log.note); err != nil {
			t.Fatalf("scan operation log: %v", err)
		}
		logs = append(logs, log)
	}
	if err := rows.Err(); err != nil {
		t.Fatalf("iterate operation logs for user %d: %v", userID, err)
	}
	return logs
}

// decodeAuditFields 把操作记录的 JSON 快照拆成字段，便于核对内容与字段集合。
func decodeAuditFields(t *testing.T, raw []byte) map[string]json.RawMessage {
	t.Helper()
	fields := make(map[string]json.RawMessage)
	if err := json.Unmarshal(raw, &fields); err != nil {
		t.Fatalf("decode operation log json %s: %v", raw, err)
	}
	return fields
}

// auditTime 返回快照里 key 对应的时间（RFC 3339）；字段缺失或为 null 时返回 false。
func auditTime(t *testing.T, fields map[string]json.RawMessage, key string) (time.Time, bool) {
	t.Helper()
	raw, ok := fields[key]
	if !ok || string(raw) == "null" {
		return time.Time{}, false
	}
	var text string
	if err := json.Unmarshal(raw, &text); err != nil {
		t.Fatalf("operation log field %q = %s is not a string", key, raw)
	}
	parsed, err := time.Parse(time.RFC3339Nano, text)
	if err != nil {
		t.Fatalf("operation log field %q = %q is not RFC 3339: %v", key, text, err)
	}
	return parsed, true
}

func TestApplySetAndRevokeWritesAuditRows(t *testing.T) {
	pool := testsupport.OpenTestPostgres(t)
	repo := NewRepository(pool)
	ctx := context.Background()

	userID := insertUser(t, pool)
	actor := ports.Actor{AdminUserID: insertAdminUser(t, pool, "ops"), Username: "ops"}

	// mutate 与 application.Service 的写法一致：无记录时新建赠送，否则修改或撤销当前赠送。
	setGrant := func(now time.Time, expiresAt *time.Time, reason string) ports.ApplyFunc {
		return func(current *domain.Grant) (domain.Grant, error) {
			if current == nil {
				return domain.NewGrant(userID, now, expiresAt, reason)
			}
			return current.Set(now, expiresAt, reason)
		}
	}
	revoke := func(now time.Time) ports.ApplyFunc {
		return func(current *domain.Grant) (domain.Grant, error) {
			if current == nil {
				return domain.Grant{}, domain.ErrNoActiveGrant
			}
			return current.Revoke(now)
		}
	}

	// ① 无记录的用户执行限时赠送
	grantedAt := dbTime(time.Now())
	expiresAt := dbTime(grantedAt.Add(72 * time.Hour))
	created, err := repo.Apply(ctx, userID, actor, domain.ActionGrantSet, "活动赠送", setGrant(grantedAt, &expiresAt, "活动赠送"))
	if err != nil {
		t.Fatalf("Apply() first set error = %v", err)
	}
	if !created.GrantedAt.Equal(grantedAt) || created.ExpiresAt == nil || !created.ExpiresAt.Equal(expiresAt) {
		t.Fatalf("Apply() first set = %+v, want granted_at %v expires_at %v", created, grantedAt, expiresAt)
	}
	if count := countGrantRows(t, pool, userID); count != 1 {
		t.Fatalf("membership_grants rows = %d, want 1", count)
	}
	assertGrantRow(t, pool, created)
	logs := loadOperationLogs(t, pool, userID)
	if len(logs) != 1 {
		t.Fatalf("operation logs = %d rows, want 1", len(logs))
	}
	if logs[0].action != "membership_grant.set" {
		t.Fatalf("first log action = %q, want %q", logs[0].action, "membership_grant.set")
	}
	if logs[0].beforeJSON != nil {
		t.Fatalf("first log before_json = %s, want NULL", logs[0].beforeJSON)
	}
	firstAfter := decodeAuditFields(t, logs[0].afterJSON)
	if got, ok := auditTime(t, firstAfter, "expires_at"); !ok || !got.Equal(expiresAt) {
		t.Fatalf("first log after_json = %s, want expires_at %v", logs[0].afterJSON, expiresAt)
	}
	if got := slices.Sorted(maps.Keys(firstAfter)); !slices.Equal(got, []string{"expires_at", "granted_at", "reason", "revoked_at"}) {
		t.Fatalf("first log after_json fields = %v, want only the four grant fields", got)
	}
	if logs[0].adminUserID == nil || *logs[0].adminUserID != actor.AdminUserID {
		t.Fatalf("first log admin_user_id = %v, want %d", logs[0].adminUserID, actor.AdminUserID)
	}
	if logs[0].adminUsername != actor.Username {
		t.Fatalf("first log admin_username = %q, want %q", logs[0].adminUsername, actor.Username)
	}

	// ② 再次赠送，只改到期时间
	newExpiresAt := dbTime(time.Now().Add(30 * 24 * time.Hour))
	updated, err := repo.Apply(ctx, userID, actor, domain.ActionGrantSet, "续期", setGrant(dbTime(time.Now()), &newExpiresAt, "续期"))
	if err != nil {
		t.Fatalf("Apply() second set error = %v", err)
	}
	if !updated.GrantedAt.Equal(grantedAt) || updated.ExpiresAt == nil || !updated.ExpiresAt.Equal(newExpiresAt) {
		t.Fatalf("Apply() second set = %+v, want granted_at %v expires_at %v", updated, grantedAt, newExpiresAt)
	}
	assertGrantRow(t, pool, updated)
	logs = loadOperationLogs(t, pool, userID)
	if len(logs) != 2 {
		t.Fatalf("operation logs = %d rows, want 2", len(logs))
	}
	if len(logs[1].beforeJSON) == 0 {
		t.Fatal("second log before_json is empty, want the grant before the change")
	}
	if got, ok := auditTime(t, decodeAuditFields(t, logs[1].beforeJSON), "expires_at"); !ok || !got.Equal(expiresAt) {
		t.Fatalf("second log before_json = %s, want expires_at %v", logs[1].beforeJSON, expiresAt)
	}

	// ③ 撤销
	revoked, err := repo.Apply(ctx, userID, actor, domain.ActionGrantRevoke, "误操作", revoke(dbTime(time.Now())))
	if err != nil {
		t.Fatalf("Apply() revoke error = %v", err)
	}
	if revoked.RevokedAt == nil {
		t.Fatal("Apply() revoke RevokedAt = nil, want revoke time")
	}
	assertGrantRow(t, pool, revoked)
	logs = loadOperationLogs(t, pool, userID)
	if len(logs) != 3 {
		t.Fatalf("operation logs = %d rows, want 3", len(logs))
	}
	if logs[2].action != "membership_grant.revoke" {
		t.Fatalf("third log action = %q, want %q", logs[2].action, "membership_grant.revoke")
	}
	if logs[2].note != "误操作" {
		t.Fatalf("third log note = %q, want %q", logs[2].note, "误操作")
	}

	// ④ 再次撤销：没有有效赠送，赠送行与操作记录都不变
	_, err = repo.Apply(ctx, userID, actor, domain.ActionGrantRevoke, "重复撤销", revoke(dbTime(time.Now())))
	if !errors.Is(err, domain.ErrNoActiveGrant) {
		t.Fatalf("Apply() second revoke error = %v, want ErrNoActiveGrant", err)
	}
	if err != domain.ErrNoActiveGrant {
		t.Fatalf("Apply() second revoke error = %v, want the mutate error returned as is", err)
	}
	logs = loadOperationLogs(t, pool, userID)
	if len(logs) != 3 {
		t.Fatalf("operation logs after rejected revoke = %d rows, want 3", len(logs))
	}
	assertGrantRow(t, pool, revoked)
}

func TestApplyRejectsMissingUser(t *testing.T) {
	pool := testsupport.OpenTestPostgres(t)
	repo := NewRepository(pool)
	ctx := context.Background()

	const missingUserID = int64(999999)
	mutateCalled := false
	_, err := repo.Apply(ctx, missingUserID, ports.Actor{AdminUserID: 7, Username: "ops"}, domain.ActionGrantSet, "活动赠送", func(current *domain.Grant) (domain.Grant, error) {
		mutateCalled = true
		return domain.NewGrant(missingUserID, dbTime(time.Now()), nil, "活动赠送")
	})
	if !errors.Is(err, sharederror.ErrNotFound) {
		t.Fatalf("Apply() error = %v, want ErrNotFound", err)
	}
	if mutateCalled {
		t.Fatal("mutate was called for a missing user")
	}
	var count int64
	if err := pool.QueryRow(context.Background(), `SELECT COUNT(*) FROM admin_operation_logs;`).Scan(&count); err != nil {
		t.Fatalf("count operation logs: %v", err)
	}
	if count != 0 {
		t.Fatalf("admin_operation_logs rows = %d, want 0", count)
	}
}

func TestApplyWritesAuditForTokenAdminWithoutAccount(t *testing.T) {
	pool := testsupport.OpenTestPostgres(t)
	repo := NewRepository(pool)
	ctx := context.Background()

	userID := insertUser(t, pool)
	actor := ports.Actor{Username: "static-admin"}

	created, err := repo.Apply(ctx, userID, actor, domain.ActionGrantSet, "活动赠送", func(current *domain.Grant) (domain.Grant, error) {
		return domain.NewGrant(userID, dbTime(time.Now()), nil, "活动赠送")
	})
	if err != nil {
		t.Fatalf("Apply() error = %v", err)
	}
	if created.ExpiresAt != nil {
		t.Fatalf("Apply() ExpiresAt = %v, want nil for a permanent grant", created.ExpiresAt)
	}
	assertGrantRow(t, pool, created)

	logs := loadOperationLogs(t, pool, userID)
	if len(logs) != 1 {
		t.Fatalf("operation logs = %d rows, want 1", len(logs))
	}
	if logs[0].adminUserID != nil {
		t.Fatalf("admin_user_id = %d, want NULL for a token admin without an account", *logs[0].adminUserID)
	}
	if logs[0].adminUsername != actor.Username {
		t.Fatalf("admin_username = %q, want %q", logs[0].adminUsername, actor.Username)
	}
}
