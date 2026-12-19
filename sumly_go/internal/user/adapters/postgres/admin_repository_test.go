package postgres_test

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"testing"
	"time"
	"unicode/utf8"

	membershipdomain "gitee.com/oryjk/sumly/sumly_go/internal/membership/domain"
	sharederror "gitee.com/oryjk/sumly/sumly_go/internal/shared/domain"
	"gitee.com/oryjk/sumly/sumly_go/internal/testsupport"
	userpostgres "gitee.com/oryjk/sumly/sumly_go/internal/user/adapters/postgres"
	userdomain "gitee.com/oryjk/sumly/sumly_go/internal/user/domain"
	userports "gitee.com/oryjk/sumly/sumly_go/internal/user/ports"
	"github.com/jackc/pgx/v5/pgxpool"
)

// 管理端查询测试的造数。原生认证（手机、邮箱、Apple、Google）注册的用户，openid 是
// native- 加随机串的占位值，不是微信 openid。手机号用库里的真实形状：认证模块把手机身份的
// subject 规范成 +86 加 11 位。
const (
	adminSeedPhone         = "+8613800000001"
	adminSeedProfilePhone  = "+8613900000004"
	adminSeedEmail         = "b@example.com"
	adminSeedAppleSubject  = "apple-sub-b-0001"
	adminSeedGoogleSubject = "google-sub-d-0001"
	adminSeedOpenidC       = "wx-openid-c-0001"
)

// adminMaskedEmail 是 b@example.com 的脱敏结果：本地部分只有 1 个字符时整个打码。
const adminMaskedEmail = "***@example.com"

// dbTime 把时间截断到 PostgreSQL 的微秒精度，这样从库里读回的值能与它直接比较。
func dbTime(value time.Time) time.Time {
	return value.Truncate(time.Microsecond)
}

// startUserIDsAfter 让之后新建的用户 ID 从 after+1 开始。
func startUserIDsAfter(t *testing.T, pool *pgxpool.Pool, after int64) {
	t.Helper()
	if _, err := pool.Exec(context.Background(),
		`SELECT setval(pg_get_serial_sequence('users', 'id'), $1)`, after); err != nil {
		t.Fatalf("set users id sequence: %v", err)
	}
}

func insertAdminUser(t *testing.T, pool *pgxpool.Pool, openID, nickname, status string, createdAt time.Time) int64 {
	t.Helper()
	var id int64
	err := pool.QueryRow(context.Background(), `
		INSERT INTO users (openid, nickname, status, created_at) VALUES ($1, $2, $3, $4) RETURNING id;
	`, openID, nickname, status, createdAt).Scan(&id)
	if err != nil {
		t.Fatalf("insert user %s: %v", openID, err)
	}
	return id
}

func insertAdminIdentity(t *testing.T, pool *pgxpool.Pool, userID int64, provider, subject string) {
	t.Helper()
	if _, err := pool.Exec(context.Background(), `
		INSERT INTO auth_identities (user_id, provider, subject) VALUES ($1, $2, $3);
	`, userID, provider, subject); err != nil {
		t.Fatalf("insert %s identity for user %d: %v", provider, userID, err)
	}
}

// insertAdminGrant 造一条 10 天前赠送的记录；expiresAt 为 nil 表示永久，revokedAt 为 nil 表示未撤销。
func insertAdminGrant(t *testing.T, pool *pgxpool.Pool, userID int64, expiresAt, revokedAt *time.Time) {
	t.Helper()
	if _, err := pool.Exec(context.Background(), `
		INSERT INTO membership_grants (user_id, granted_at, expires_at, revoked_at, reason)
		VALUES ($1, now() - interval '10 days', $2, $3, 'seed');
	`, userID, expiresAt, revokedAt); err != nil {
		t.Fatalf("insert membership grant for user %d: %v", userID, err)
	}
}

func insertAdminSession(t *testing.T, pool *pgxpool.Pool, id string, userID int64, authenticatedAt, expiresAt time.Time) {
	t.Helper()
	if _, err := pool.Exec(context.Background(), `
		INSERT INTO auth_sessions (id, user_id, provider, family_id, refresh_hash, authenticated_at, expires_at)
		VALUES ($1, $2, 'email', 'family-1', $3, $4, $5);
	`, id, userID, "refresh-"+id, authenticatedAt, expiresAt); err != nil {
		t.Fatalf("insert session %s for user %d: %v", id, userID, err)
	}
}

// adminFilter 按应用层的做法归一化筛选条件；仓库约定只接收归一化后的筛选。
func adminFilter(t *testing.T, filter userdomain.AdminListFilter) userdomain.AdminListFilter {
	t.Helper()
	normalized, err := userdomain.NormalizeAdminListFilter(filter)
	if err != nil {
		t.Fatalf("normalize filter %+v: %v", filter, err)
	}
	return normalized
}

// listAdminUsers 查询列表，返回按顺序排列的用户 ID 与完整结果。
func listAdminUsers(t *testing.T, repo *userpostgres.AdminRepository, filter userdomain.AdminListFilter) ([]int64, userdomain.AdminListResult) {
	t.Helper()
	result, err := repo.ListAdmin(context.Background(), adminFilter(t, filter))
	if err != nil {
		t.Fatalf("ListAdmin(%+v) error = %v", filter, err)
	}
	if result.Items == nil {
		t.Fatalf("ListAdmin(%+v) Items = nil, want a non-nil slice", filter)
	}
	ids := make([]int64, 0, len(result.Items))
	for _, item := range result.Items {
		ids = append(ids, item.ID)
	}
	return ids, result
}

// adminItemIn 返回列表里指定用户的那一行。
func adminItemIn(t *testing.T, items []userdomain.AdminUserSummary, userID int64) userdomain.AdminUserSummary {
	t.Helper()
	for _, item := range items {
		if item.ID == userID {
			return item
		}
	}
	t.Fatalf("user %d is not in the list", userID)
	return userdomain.AdminUserSummary{}
}

// assertMembershipState 断言会员快照存在、来源为赠送且状态为 want，并返回它。
func assertMembershipState(t *testing.T, snapshot *membershipdomain.Snapshot, want membershipdomain.State) *membershipdomain.Snapshot {
	t.Helper()
	if snapshot == nil {
		t.Fatalf("Membership = nil, want state %s", want)
	}
	if snapshot.Source != membershipdomain.SourceGrant || snapshot.State != want {
		t.Fatalf("Membership = %+v, want source %s and state %s", snapshot, membershipdomain.SourceGrant, want)
	}
	return snapshot
}

// adminIdentitiesText 把身份列表渲染成一行，失败信息里不出现指针地址。
func adminIdentitiesText(identities []userdomain.AdminIdentity) string {
	parts := make([]string, 0, len(identities))
	for _, identity := range identities {
		linkedEmail := "nil"
		if identity.LinkedEmailMasked != nil {
			linkedEmail = *identity.LinkedEmailMasked
		}
		parts = append(parts, fmt.Sprintf("{%s masked=%q linked_email=%s}", identity.Provider, identity.Masked, linkedEmail))
	}
	return "[" + strings.Join(parts, " ") + "]"
}

func TestAdminListFiltersSearchAndSummary(t *testing.T) {
	pool := testsupport.OpenTestPostgres(t)
	repo := userpostgres.NewAdminRepository(pool)

	// 造数里的 subject 都以 0001 结尾，用户 ID 从个位数起会恰好出现在别的可搜索字段里，
	// 所以让 ID 从 1001 开始，按 ID 搜索的结果才是确定的。
	startUserIDsAfter(t, pool, 1000)
	base := time.Date(2026, 12, 1, 0, 0, 0, 0, time.UTC)
	userA := insertAdminUser(t, pool, "native-admin-list-a", "阿甲", string(userdomain.StatusActive), base)
	userB := insertAdminUser(t, pool, "native-admin-list-b", "用户乙", string(userdomain.StatusActive), base.Add(time.Hour))
	userC := insertAdminUser(t, pool, adminSeedOpenidC, "用户丙", string(userdomain.StatusActive), base.Add(2*time.Hour))
	userD := insertAdminUser(t, pool, "native-admin-list-d", "用户丁", string(userdomain.StatusFrozen), base.Add(3*time.Hour))
	if userA != 1001 || userD != 1004 {
		t.Fatalf("user ids = %d..%d, want 1001..1004", userA, userD)
	}

	insertAdminIdentity(t, pool, userA, "phone", adminSeedPhone)
	insertAdminGrant(t, pool, userA, nil, nil)
	insertAdminIdentity(t, pool, userB, "email", adminSeedEmail)
	insertAdminIdentity(t, pool, userB, "apple", adminSeedAppleSubject)
	insertAdminGrant(t, pool, userB, ptrTime(dbTime(time.Now().Add(30*24*time.Hour))), nil)
	insertAdminGrant(t, pool, userC, ptrTime(dbTime(time.Now().Add(-24*time.Hour))), nil)
	insertAdminIdentity(t, pool, userD, "google", adminSeedGoogleSubject)
	// D 没有手机号身份，只有资料里的手机号。
	if _, err := pool.Exec(context.Background(),
		`UPDATE users SET phone_number = $2 WHERE id = $1;`, userD, adminSeedProfilePhone); err != nil {
		t.Fatalf("set profile phone for user D: %v", err)
	}

	// 默认：按注册时间倒序，汇总为全站数字。
	ids, all := listAdminUsers(t, repo, userdomain.AdminListFilter{})
	if want := []int64{userD, userC, userB, userA}; !slices.Equal(ids, want) {
		t.Fatalf("default order = %v, want %v", ids, want)
	}
	if all.Total != 4 {
		t.Fatalf("default Total = %d, want 4", all.Total)
	}
	wantSummary := userdomain.AdminSummary{
		TotalUsers:         4,
		RealUsers:          4,
		InternalTestUsers:  0,
		RealWithHoldings:   0,
		RealActive7d:       0,
		GrantedMembers:     2,
		GrantedTimed:       1,
		RealGrantedMembers: 2,
		RealGrantedTimed:   1,
	}
	if all.Summary != wantSummary {
		t.Fatalf("Summary = %+v, want %+v", all.Summary, wantSummary)
	}

	a := adminItemIn(t, all.Items, userA)
	if a.Nickname != "阿甲" || a.Status != userdomain.StatusActive || !a.CreatedAt.Equal(base) || a.OpenID != "native-admin-list-a" {
		t.Fatalf("user A = %+v", a.User)
	}
	if a.ContactMasked != "138****0001" {
		t.Fatalf("user A ContactMasked = %q, want %q", a.ContactMasked, "138****0001")
	}
	if !slices.Equal(a.Providers, []string{"phone"}) {
		t.Fatalf("user A Providers = %v, want [phone]", a.Providers)
	}
	aMembership := assertMembershipState(t, a.Membership, membershipdomain.StatePermanent)
	if aMembership.ExpiresAt != nil || aMembership.RevokedAt != nil || aMembership.GrantedAt == nil || aMembership.Reason != "seed" {
		t.Fatalf("user A Membership = %+v, want a permanent grant without expiry or revocation", aMembership)
	}

	b := adminItemIn(t, all.Items, userB)
	if b.ContactMasked != adminMaskedEmail {
		t.Fatalf("user B ContactMasked = %q, want %q", b.ContactMasked, adminMaskedEmail)
	}
	if !slices.Equal(b.Providers, []string{"apple", "email"}) {
		t.Fatalf("user B Providers = %v, want [apple email]", b.Providers)
	}
	bMembership := assertMembershipState(t, b.Membership, membershipdomain.StateTimed)
	if bMembership.ExpiresAt == nil || !bMembership.ExpiresAt.After(time.Now()) {
		t.Fatalf("user B Membership = %+v, want a timed grant expiring in the future", bMembership)
	}
	if bMembership.RevokedAt != nil {
		t.Fatalf("user B Membership RevokedAt = %v, want nil", bMembership.RevokedAt)
	}

	c := adminItemIn(t, all.Items, userC)
	if !slices.Equal(c.Providers, []string{"wechat"}) {
		t.Fatalf("user C Providers = %v, want [wechat]", c.Providers)
	}
	if c.Membership != nil {
		t.Fatalf("user C Membership = %+v, want nil for an expired grant", c.Membership)
	}
	if c.ContactMasked != "" {
		t.Fatalf("user C ContactMasked = %q, want an empty string", c.ContactMasked)
	}

	d := adminItemIn(t, all.Items, userD)
	if d.Status != userdomain.StatusFrozen {
		t.Fatalf("user D Status = %s, want frozen", d.Status)
	}
	if d.Providers == nil || !slices.Equal(d.Providers, []string{"google"}) {
		t.Fatalf("user D Providers = %v, want a non-nil [google]", d.Providers)
	}
	if d.Membership != nil {
		t.Fatalf("user D Membership = %+v, want nil for a user without a grant", d.Membership)
	}
	if d.ContactMasked != "139****0004" {
		t.Fatalf("user D ContactMasked = %q, want %q from the profile phone", d.ContactMasked, "139****0004")
	}

	cases := []struct {
		name      string
		filter    userdomain.AdminListFilter
		want      []int64
		wantTotal int64
	}{
		{name: "member granted keeps active grants only", filter: userdomain.AdminListFilter{Member: "granted"}, want: []int64{userB, userA}, wantTotal: 2},
		{name: "member none keeps expired and missing grants", filter: userdomain.AdminListFilter{Member: "none"}, want: []int64{userD, userC}, wantTotal: 2},
		{name: "status frozen", filter: userdomain.AdminListFilter{Status: "frozen"}, want: []int64{userD}, wantTotal: 1},
		{name: "provider phone", filter: userdomain.AdminListFilter{Provider: "phone"}, want: []int64{userA}, wantTotal: 1},
		{name: "provider wechat includes the openid only legacy user", filter: userdomain.AdminListFilter{Provider: "wechat"}, want: []int64{userC}, wantTotal: 1},
		// 手机号带不带国家码都要能搜到。
		{name: "query phone identity with the country code", filter: userdomain.AdminListFilter{Query: adminSeedPhone}, want: []int64{userA}, wantTotal: 1},
		{name: "query phone identity without the country code", filter: userdomain.AdminListFilter{Query: "13800000001"}, want: []int64{userA}, wantTotal: 1},
		{name: "query email identity", filter: userdomain.AdminListFilter{Query: adminSeedEmail}, want: []int64{userB}, wantTotal: 1},
		{name: "query user id", filter: userdomain.AdminListFilter{Query: strconv.FormatInt(userA, 10)}, want: []int64{userA}, wantTotal: 1},
		{name: "query user id is an exact match", filter: userdomain.AdminListFilter{Query: "100"}, want: []int64{}, wantTotal: 0},
		{name: "query nickname", filter: userdomain.AdminListFilter{Query: "阿甲"}, want: []int64{userA}, wantTotal: 1},
		{name: "query openid", filter: userdomain.AdminListFilter{Query: adminSeedOpenidC}, want: []int64{userC}, wantTotal: 1},
		// D 的手机号只在资料里：搜索同样覆盖 users.phone_number。
		{name: "query profile phone without the country code", filter: userdomain.AdminListFilter{Query: "13900000004"}, want: []int64{userD}, wantTotal: 1},
		{name: "limit and offset do not change the total", filter: userdomain.AdminListFilter{Limit: 2, Offset: 2}, want: []int64{userB, userA}, wantTotal: 4},
		// member=none 与其他条件组合时，没有赠送行的用户（D）也必须满足其余条件。
		{name: "member none with status active", filter: userdomain.AdminListFilter{Member: "none", Status: "active"}, want: []int64{userC}, wantTotal: 1},
		{name: "member none with provider phone", filter: userdomain.AdminListFilter{Member: "none", Provider: "phone"}, want: []int64{}, wantTotal: 0},
		{name: "member none with a query nobody matches", filter: userdomain.AdminListFilter{Member: "none", Query: "zzz-no-such-user"}, want: []int64{}, wantTotal: 0},
		// status、provider、q 与分页同时出现，守住占位符的编号与参数顺序。
		{name: "status provider query and paging together", filter: userdomain.AdminListFilter{Status: "active", Provider: "email", Query: "b@example", Limit: 1, Offset: 0}, want: []int64{userB}, wantTotal: 1},
		// 另外两个含 OR 的条件（provider=wechat、搜索）与会排除其匹配用户的条件组合时，同样不能把人漏进来。
		{name: "status frozen with provider wechat", filter: userdomain.AdminListFilter{Status: "frozen", Provider: "wechat"}, want: []int64{}, wantTotal: 0},
		{name: "status frozen with a query matching an active user", filter: userdomain.AdminListFilter{Status: "frozen", Query: "b@example"}, want: []int64{}, wantTotal: 0},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			ids, result := listAdminUsers(t, repo, tc.filter)
			if !slices.Equal(ids, tc.want) {
				t.Fatalf("order = %v, want %v", ids, tc.want)
			}
			if result.Total != tc.wantTotal {
				t.Fatalf("Total = %d, want %d", result.Total, tc.wantTotal)
			}
			if result.Summary != wantSummary {
				t.Fatalf("Summary = %+v, want the site-wide %+v regardless of filters", result.Summary, wantSummary)
			}
		})
	}
}

func TestAdminGetAggregatesIdentitiesMembershipSessions(t *testing.T) {
	pool := testsupport.OpenTestPostgres(t)
	repo := userpostgres.NewAdminRepository(pool)
	ctx := context.Background()

	// A：手机号登录。subject 是 +86 加 11 位，脱敏先去掉国家码。
	userA := insertAdminUser(t, pool, "native-admin-detail-a", "用户甲", string(userdomain.StatusActive), time.Now())
	insertAdminIdentity(t, pool, userA, "phone", adminSeedPhone)

	detailA, foundA, errA := repo.GetAdmin(ctx, userA)
	if errA != nil || !foundA {
		t.Fatalf("GetAdmin(user A) found = %v, err = %v", foundA, errA)
	}
	if want := []userdomain.AdminIdentity{{Provider: "phone", Masked: "138****0001"}}; !slices.Equal(detailA.Identities, want) {
		t.Fatalf("user A Identities = %s, want %s", adminIdentitiesText(detailA.Identities), adminIdentitiesText(want))
	}

	// B：邮箱加 Apple，限时赠送 30 天。
	userB := insertAdminUser(t, pool, "native-admin-detail-b", "用户乙", string(userdomain.StatusActive), time.Now())
	insertAdminIdentity(t, pool, userB, "email", adminSeedEmail)
	insertAdminIdentity(t, pool, userB, "apple", adminSeedAppleSubject)
	expiresAt := dbTime(time.Now().Add(30 * 24 * time.Hour))
	insertAdminGrant(t, pool, userB, &expiresAt, nil)

	detail, found, err := repo.GetAdmin(ctx, userB)
	if err != nil || !found {
		t.Fatalf("GetAdmin(user B) found = %v, err = %v", found, err)
	}
	if detail.ID != userB || detail.Nickname != "用户乙" || detail.Status != userdomain.StatusActive || detail.OpenID != "native-admin-detail-b" {
		t.Fatalf("user B = %+v", detail.User)
	}
	if len(detail.Identities) != 2 {
		t.Fatalf("user B Identities = %s, want apple and email", adminIdentitiesText(detail.Identities))
	}
	apple, email := detail.Identities[0], detail.Identities[1]
	if apple.Provider != "apple" || apple.Masked != "****0001" {
		t.Fatalf("apple identity = %s, want masked %q", adminIdentitiesText([]userdomain.AdminIdentity{apple}), "****0001")
	}
	if apple.LinkedEmailMasked == nil || *apple.LinkedEmailMasked != adminMaskedEmail {
		t.Fatalf("apple identity = %s, want linked email %q", adminIdentitiesText([]userdomain.AdminIdentity{apple}), adminMaskedEmail)
	}
	if email != (userdomain.AdminIdentity{Provider: "email", Masked: adminMaskedEmail}) {
		t.Fatalf("email identity = %s, want masked %q and no linked email", adminIdentitiesText([]userdomain.AdminIdentity{email}), adminMaskedEmail)
	}
	bMembership := assertMembershipState(t, detail.Membership, membershipdomain.StateTimed)
	if bMembership.ExpiresAt == nil || !bMembership.ExpiresAt.Equal(expiresAt) || bMembership.RevokedAt != nil || bMembership.Reason != "seed" {
		t.Fatalf("user B Membership = %+v, want the timed grant expiring at %v", bMembership, expiresAt)
	}
	if detail.ActiveSessions != 0 || detail.LastAuthenticatedAt != nil {
		t.Fatalf("user B sessions = %d, last authenticated at %v, want none", detail.ActiveSessions, detail.LastAuthenticatedAt)
	}

	// 一条已过期、一条有效的会话；已过期那条的认证时间更晚，不应被统计。
	authenticatedAt := time.Date(2026, 12, 10, 8, 30, 0, 0, time.UTC)
	insertAdminSession(t, pool, "session-expired", userB, authenticatedAt.Add(time.Hour), time.Now().Add(-time.Hour))
	insertAdminSession(t, pool, "session-active", userB, authenticatedAt, time.Now().Add(time.Hour))

	detail, found, err = repo.GetAdmin(ctx, userB)
	if err != nil || !found {
		t.Fatalf("GetAdmin(user B) after sessions found = %v, err = %v", found, err)
	}
	if detail.ActiveSessions != 1 {
		t.Fatalf("user B ActiveSessions = %d, want 1", detail.ActiveSessions)
	}
	if detail.LastAuthenticatedAt == nil || !detail.LastAuthenticatedAt.Equal(authenticatedAt) {
		t.Fatalf("user B LastAuthenticatedAt = %v, want %v", detail.LastAuthenticatedAt, authenticatedAt)
	}

	// C：只有 openid 的老用户，赠送已到期。详情保留已到期的赠送，并补一条 wechat 身份。
	userC := insertAdminUser(t, pool, adminSeedOpenidC, "用户丙", string(userdomain.StatusActive), time.Now())
	expiredAt := dbTime(time.Now().Add(-24 * time.Hour))
	insertAdminGrant(t, pool, userC, &expiredAt, nil)

	detail, found, err = repo.GetAdmin(ctx, userC)
	if err != nil || !found {
		t.Fatalf("GetAdmin(user C) found = %v, err = %v", found, err)
	}
	cMembership := assertMembershipState(t, detail.Membership, membershipdomain.StateExpired)
	if cMembership.ExpiresAt == nil || !cMembership.ExpiresAt.Equal(expiredAt) {
		t.Fatalf("user C Membership = %+v, want the expired grant expiring at %v", cMembership, expiredAt)
	}
	if want := []userdomain.AdminIdentity{{Provider: "wechat", Masked: "****0001"}}; !slices.Equal(detail.Identities, want) {
		t.Fatalf("user C Identities = %s, want %s", adminIdentitiesText(detail.Identities), adminIdentitiesText(want))
	}

	// D：Google 身份、没有赠送记录，也没有关联邮箱。
	userD := insertAdminUser(t, pool, "native-admin-detail-d", "用户丁", string(userdomain.StatusFrozen), time.Now())
	insertAdminIdentity(t, pool, userD, "google", adminSeedGoogleSubject)

	detail, found, err = repo.GetAdmin(ctx, userD)
	if err != nil || !found {
		t.Fatalf("GetAdmin(user D) found = %v, err = %v", found, err)
	}
	if detail.Membership != nil {
		t.Fatalf("user D Membership = %+v, want nil for a user without a grant", detail.Membership)
	}
	if want := []userdomain.AdminIdentity{{Provider: "google", Masked: "****0001"}}; !slices.Equal(detail.Identities, want) {
		t.Fatalf("user D Identities = %s, want %s", adminIdentitiesText(detail.Identities), adminIdentitiesText(want))
	}

	detail, found, err = repo.GetAdmin(ctx, 999999)
	if err != nil || found {
		t.Fatalf("GetAdmin(missing) found = %v, err = %v, want false and nil", found, err)
	}
	if detail.ID != 0 || detail.Identities != nil || detail.Membership != nil || detail.ActiveSessions != 0 || detail.LastAuthenticatedAt != nil {
		t.Fatalf("GetAdmin(missing) = %+v, want the zero value", detail)
	}
}

// 详情里的手机号只来自身份行，不读资料里的 users.phone_number（详情没有任何消费者）：
// 在本用例的隔离 schema 里去掉这一列之后，详情查询照常工作。
func TestAdminGetDoesNotReadTheProfilePhoneColumn(t *testing.T) {
	pool := testsupport.OpenTestPostgres(t)
	repo := userpostgres.NewAdminRepository(pool)

	userID := insertAdminUser(t, pool, "native-admin-detail-phone", "用户庚", string(userdomain.StatusActive), time.Now())
	insertAdminIdentity(t, pool, userID, "phone", adminSeedPhone)
	if _, err := pool.Exec(context.Background(), `ALTER TABLE users DROP COLUMN phone_number;`); err != nil {
		t.Fatalf("drop users.phone_number in the isolated test schema: %v", err)
	}

	detail, found, err := repo.GetAdmin(context.Background(), userID)
	if err != nil || !found {
		t.Fatalf("GetAdmin() found = %v, err = %v", found, err)
	}
	if detail.PhoneNumber != nil {
		t.Fatalf("PhoneNumber = %q, want nil: the detail must not read the profile phone", *detail.PhoneNumber)
	}
	if want := []userdomain.AdminIdentity{{Provider: "phone", Masked: "138****0001"}}; !slices.Equal(detail.Identities, want) {
		t.Fatalf("Identities = %s, want %s", adminIdentitiesText(detail.Identities), adminIdentitiesText(want))
	}
}

// 注册时间相同的用户按 ID 倒序排列。
func TestAdminListBreaksCreatedAtTiesByIDDescending(t *testing.T) {
	pool := testsupport.OpenTestPostgres(t)
	repo := userpostgres.NewAdminRepository(pool)

	createdAt := time.Date(2026, 12, 2, 9, 0, 0, 0, time.UTC)
	first := insertAdminUser(t, pool, "native-tie-1", "同刻甲", string(userdomain.StatusActive), createdAt)
	newer := insertAdminUser(t, pool, "native-tie-2", "稍晚", string(userdomain.StatusActive), createdAt.Add(time.Hour))
	third := insertAdminUser(t, pool, "native-tie-3", "同刻乙", string(userdomain.StatusActive), createdAt)
	if first >= third {
		t.Fatalf("user ids = %d and %d, want the user created later to have the larger id", first, third)
	}

	ids, _ := listAdminUsers(t, repo, userdomain.AdminListFilter{})
	if want := []int64{newer, third, first}; !slices.Equal(ids, want) {
		t.Fatalf("order = %v, want %v (on a tie the user with the larger id comes first)", ids, want)
	}
}

// 已撤销的赠送不再有效：列表不显示会员，member=none 能筛到；详情保留 revoked 快照。
func TestAdminListAndDetailTreatRevokedGrantAsInactive(t *testing.T) {
	pool := testsupport.OpenTestPostgres(t)
	repo := userpostgres.NewAdminRepository(pool)
	ctx := context.Background()

	userID := insertAdminUser(t, pool, "native-admin-revoked", "用户戊", string(userdomain.StatusActive), time.Now())
	// 撤销的是限时赠送，到期时间仍在未来。
	expiresAt := dbTime(time.Now().Add(20 * 24 * time.Hour))
	revokedAt := dbTime(time.Now().Add(-24 * time.Hour))
	insertAdminGrant(t, pool, userID, &expiresAt, &revokedAt)

	_, all := listAdminUsers(t, repo, userdomain.AdminListFilter{})
	if item := adminItemIn(t, all.Items, userID); item.Membership != nil {
		t.Fatalf("Membership = %+v, want nil in the list for a revoked grant", item.Membership)
	}
	if _, granted := listAdminUsers(t, repo, userdomain.AdminListFilter{Member: "granted"}); granted.Total != 0 || len(granted.Items) != 0 {
		t.Fatalf("member=granted = %+v, want no users", granted.Items)
	}
	if ids, _ := listAdminUsers(t, repo, userdomain.AdminListFilter{Member: "none"}); !slices.Equal(ids, []int64{userID}) {
		t.Fatalf("member=none = %v, want [%d]", ids, userID)
	}
	if want := (userdomain.AdminSummary{TotalUsers: 1, RealUsers: 1}); all.Summary != want {
		t.Fatalf("Summary = %+v, want %+v", all.Summary, want)
	}

	detail, found, err := repo.GetAdmin(ctx, userID)
	if err != nil || !found {
		t.Fatalf("GetAdmin() found = %v, err = %v", found, err)
	}
	membership := assertMembershipState(t, detail.Membership, membershipdomain.StateRevoked)
	if membership.RevokedAt == nil || !membership.RevokedAt.Equal(revokedAt) || membership.ExpiresAt == nil || !membership.ExpiresAt.Equal(expiresAt) {
		t.Fatalf("Membership = %+v, want the revoked grant revoked at %v", membership, revokedAt)
	}
}

// 搜索关键词里的 LIKE 通配符与转义符按字面匹配。
func TestAdminListSearchTreatsWildcardCharactersLiterally(t *testing.T) {
	pool := testsupport.OpenTestPostgres(t)
	repo := userpostgres.NewAdminRepository(pool)

	underscore := insertAdminUser(t, pool, "native-wildcard-1", "a_b", string(userdomain.StatusActive), time.Now())
	percent := insertAdminUser(t, pool, "native-wildcard-2", "a%b", string(userdomain.StatusActive), time.Now())
	backslash := insertAdminUser(t, pool, "native-wildcard-3", `a\b`, string(userdomain.StatusActive), time.Now())
	insertAdminUser(t, pool, "native-wildcard-4", "axb", string(userdomain.StatusActive), time.Now())
	insertAdminUser(t, pool, "native-wildcard-5", "ab", string(userdomain.StatusActive), time.Now())

	cases := []struct {
		name  string
		query string
		want  int64
	}{
		// 不转义时 _ 还会匹配 axb、a%b、a\b。
		{name: "underscore", query: "a_b", want: underscore},
		// 不转义时 % 匹配所有人。
		{name: "percent", query: "%", want: percent},
		// 不转义时 \b 等于 b，会匹配 ab。
		{name: "backslash", query: `a\b`, want: backslash},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			ids, result := listAdminUsers(t, repo, userdomain.AdminListFilter{Query: tc.query})
			if !slices.Equal(ids, []int64{tc.want}) || result.Total != 1 {
				t.Fatalf("q=%q = %v (total %d), want only [%d]", tc.query, ids, result.Total, tc.want)
			}
		})
	}
}

func ptrTime(value time.Time) *time.Time {
	return &value
}

func insertAdminHoldingsSnapshot(t *testing.T, pool *pgxpool.Pool, userID, revision int64, books []string, recordCount int, updatedAt time.Time) {
	t.Helper()
	var recordsBuilder strings.Builder
	recordsBuilder.WriteByte('[')
	for i := 0; i < recordCount; i++ {
		if i > 0 {
			recordsBuilder.WriteByte(',')
		}
		recordsBuilder.WriteString(fmt.Sprintf(`{"id":"%08d-0000-0000-0000-000000000000","grams":1.5}`, i+1))
	}
	recordsBuilder.WriteByte(']')
	var booksBuilder strings.Builder
	booksBuilder.WriteByte('[')
	for i, book := range books {
		if i > 0 {
			booksBuilder.WriteByte(',')
		}
		booksBuilder.WriteString(strconv.Quote(book))
	}
	booksBuilder.WriteByte(']')
	doc := fmt.Sprintf(`{"schemaVersion":1,"books":%s,"records":%s}`, booksBuilder.String(), recordsBuilder.String())
	if _, err := pool.Exec(context.Background(), `
		INSERT INTO holdings_snapshots (user_id, revision, document, updated_at)
		VALUES ($1, $2, $3::jsonb, $4);
	`, userID, revision, doc, updatedAt); err != nil {
		t.Fatalf("insert holdings snapshot for user %d: %v", userID, err)
	}
}

func insertAdminClientChannel(t *testing.T, pool *pgxpool.Pool, userID int64, first, last string, lastSeenAt time.Time) {
	t.Helper()
	if _, err := pool.Exec(context.Background(), `
		INSERT INTO user_client_channels (user_id, first_channel, last_channel, last_seen_at)
		VALUES ($1, $2, $3, $4);
	`, userID, first, last, lastSeenAt); err != nil {
		t.Fatalf("insert client channel for user %d: %v", userID, err)
	}
}

func insertAdminProfile(t *testing.T, pool *pgxpool.Pool, userID int64, userType, note, updatedBy string, updatedAt time.Time) {
	t.Helper()
	if _, err := pool.Exec(context.Background(), `
		INSERT INTO admin_user_profiles (user_id, user_type, admin_note, updated_by, updated_at)
		VALUES ($1, $2, $3, $4, $5);
	`, userID, userType, note, updatedBy, updatedAt); err != nil {
		t.Fatalf("insert admin profile for user %d: %v", userID, err)
	}
}

func insertAdminFeedback(t *testing.T, pool *pgxpool.Pool, userID int64, category, content, status string, createdAt time.Time) {
	t.Helper()
	if _, err := pool.Exec(context.Background(), `
		INSERT INTO user_feedbacks (user_id, device_hash, category, content, status, created_at, updated_at)
		VALUES ($1, 'devhash', $2, $3, $4, $5, $5);
	`, userID, category, content, status, createdAt); err != nil {
		t.Fatalf("insert feedback for user %d: %v", userID, err)
	}
}

func TestAdminClassificationFiltersSortsAndSummaryMetrics(t *testing.T) {
	pool := testsupport.OpenTestPostgres(t)
	repo := userpostgres.NewAdminRepository(pool)

	now := dbTime(time.Now().UTC())
	base := now.Add(-20 * 24 * time.Hour)

	// uRealActive: normal(default), appstore, 5 records, active 1 day ago, permanent grant
	uRealActive := insertAdminUser(t, pool, "native-real-1", "真实活跃", string(userdomain.StatusActive), base)
	insertAdminClientChannel(t, pool, uRealActive, "appstore", "appstore", now.Add(-24*time.Hour))
	insertAdminHoldingsSnapshot(t, pool, uRealActive, 3, []string{"默认账本"}, 5, now.Add(-48*time.Hour))
	insertAdminGrant(t, pool, uRealActive, nil, nil)
	insertAdminFeedback(t, pool, uRealActive, "bug", "反馈一", "new", now.Add(-2*time.Hour))

	// uRealIdle: normal(manual overriding dev- openid & debug channel), 0 records (empty snapshot), active 15 days ago, timed grant
	uRealIdle := insertAdminUser(t, pool, "dev-promoted-real", "人工纠正真实", string(userdomain.StatusActive), base.Add(time.Hour))
	insertAdminClientChannel(t, pool, uRealIdle, "debug", "testflight", now.Add(-15*24*time.Hour))
	insertAdminProfile(t, pool, uRealIdle, "normal", "人工确认真实用户", "ops", now.Add(-10*24*time.Hour))
	insertAdminHoldingsSnapshot(t, pool, uRealIdle, 1, []string{"默认账本"}, 0, now.Add(-16*24*time.Hour))
	insertAdminGrant(t, pool, uRealIdle, ptrTime(now.Add(10*24*time.Hour)), nil)

	// uInternal: internal(manual), unknown channel, 10 records, permanent grant (must not count toward real_*)
	uInternal := insertAdminUser(t, pool, "native-internal", "内部成员", string(userdomain.StatusActive), base.Add(2*time.Hour))
	insertAdminProfile(t, pool, uInternal, "internal", "创始团队", "ops", now.Add(-5*24*time.Hour))
	insertAdminHoldingsSnapshot(t, pool, uInternal, 9, []string{"默认账本", "婚金"}, 10, now.Add(-3*time.Hour))
	insertAdminGrant(t, pool, uInternal, nil, nil)

	// uAutoDev: test(auto_dev), unknown channel, no holdings
	uAutoDev := insertAdminUser(t, pool, "dev-local-tester", "开发测试", string(userdomain.StatusActive), base.Add(3*time.Hour))

	// uAutoDebug: test(auto_debug), first=debug last=appstore (still auto_debug because first_channel=debug!)
	uAutoDebug := insertAdminUser(t, pool, "native-debug-first", "调试首包", string(userdomain.StatusActive), base.Add(4*time.Hour))
	insertAdminClientChannel(t, pool, uAutoDebug, "debug", "appstore", now.Add(-1*time.Hour))

	ids, res := listAdminUsers(t, repo, userdomain.AdminListFilter{})
	wantSummary := userdomain.AdminSummary{
		TotalUsers:         5,
		RealUsers:          2,
		InternalTestUsers:  3,
		RealWithHoldings:   1,
		RealActive7d:       1,
		GrantedMembers:     3,
		GrantedTimed:       1,
		RealGrantedMembers: 2,
		RealGrantedTimed:   1,
	}
	if res.Summary != wantSummary {
		t.Fatalf("Summary = %+v, want %+v", res.Summary, wantSummary)
	}
	if len(ids) != 5 {
		t.Fatalf("len(ids) = %d, want 5", len(ids))
	}

	// Verify classification sources
	if item := adminItemIn(t, res.Items, uRealActive); item.UserType != userdomain.UserTypeNormal || item.UserTypeSource != userdomain.UserTypeSourceDefault || item.FeedbackCount != 1 || item.Holdings.RecordCount != 5 {
		t.Fatalf("uRealActive item = %+v", item)
	}
	if item := adminItemIn(t, res.Items, uRealIdle); item.UserType != userdomain.UserTypeNormal || item.UserTypeSource != userdomain.UserTypeSourceManual || item.AdminNote != "人工确认真实用户" {
		t.Fatalf("uRealIdle item = %+v", item)
	}
	if item := adminItemIn(t, res.Items, uAutoDev); item.UserType != userdomain.UserTypeTest || item.UserTypeSource != userdomain.UserTypeSourceAutoDev {
		t.Fatalf("uAutoDev item = %+v", item)
	}
	if item := adminItemIn(t, res.Items, uAutoDebug); item.UserType != userdomain.UserTypeTest || item.UserTypeSource != userdomain.UserTypeSourceAutoDebug || item.ClientChannel == nil || *item.ClientChannel != userdomain.ClientChannelAppStore {
		t.Fatalf("uAutoDebug item = %+v", item)
	}

	// Filter user_type=real / internal / test
	if got, _ := listAdminUsers(t, repo, userdomain.AdminListFilter{UserType: "real"}); !slices.Equal(got, []int64{uRealIdle, uRealActive}) {
		t.Fatalf("user_type=real got %v", got)
	}
	if got, _ := listAdminUsers(t, repo, userdomain.AdminListFilter{UserType: "internal"}); !slices.Equal(got, []int64{uInternal}) {
		t.Fatalf("user_type=internal got %v", got)
	}
	if got, _ := listAdminUsers(t, repo, userdomain.AdminListFilter{UserType: "test"}); !slices.Equal(got, []int64{uAutoDebug, uAutoDev}) {
		t.Fatalf("user_type=test got %v", got)
	}

	// Filter channel=appstore / unknown
	if got, _ := listAdminUsers(t, repo, userdomain.AdminListFilter{Channel: "appstore"}); !slices.Equal(got, []int64{uAutoDebug, uRealActive}) {
		t.Fatalf("channel=appstore got %v", got)
	}
	if got, _ := listAdminUsers(t, repo, userdomain.AdminListFilter{Channel: "unknown"}); !slices.Equal(got, []int64{uAutoDev, uInternal}) {
		t.Fatalf("channel=unknown got %v", got)
	}

	// Filter holdings=yes / no (0-record snapshot counts as no)
	if got, _ := listAdminUsers(t, repo, userdomain.AdminListFilter{Holdings: "yes"}); !slices.Equal(got, []int64{uInternal, uRealActive}) {
		t.Fatalf("holdings=yes got %v", got)
	}
	if got, _ := listAdminUsers(t, repo, userdomain.AdminListFilter{Holdings: "no"}); !slices.Equal(got, []int64{uAutoDebug, uAutoDev, uRealIdle}) {
		t.Fatalf("holdings=no got %v", got)
	}

	// Sort active_desc (NULLS LAST) and holdings_desc
	if got, _ := listAdminUsers(t, repo, userdomain.AdminListFilter{Sort: "active_desc"}); !slices.Equal(got, []int64{uAutoDebug, uInternal, uRealActive, uRealIdle, uAutoDev}) {
		t.Fatalf("sort=active_desc got %v", got)
	}
	if got, _ := listAdminUsers(t, repo, userdomain.AdminListFilter{Sort: "holdings_desc"}); !slices.Equal(got, []int64{uInternal, uRealActive, uRealIdle, uAutoDebug, uAutoDev}) {
		t.Fatalf("sort=holdings_desc got %v", got)
	}
}

func TestAdminDetailAggregatesProfileChannelHoldingsFeedbacksAndLogs(t *testing.T) {
	pool := testsupport.OpenTestPostgres(t)
	repo := userpostgres.NewAdminRepository(pool)
	ctx := context.Background()

	now := dbTime(time.Now().UTC())
	userID := insertAdminUser(t, pool, "dev-detail-user", "详情测试", string(userdomain.StatusActive), now.Add(-24*time.Hour))
	insertAdminClientChannel(t, pool, userID, "debug", "testflight", now.Add(-30*time.Minute))
	insertAdminHoldingsSnapshot(t, pool, userID, 7, []string{"默认账本", "婚金"}, 3, now.Add(-2*time.Hour))
	insertAdminSession(t, pool, "sess-1", userID, now.Add(-10*time.Minute), now.Add(time.Hour))

	// Insert 22 feedbacks; detail must return total=22 and recent 20 with preview <= 120 runes
	longContent := strings.Repeat("金", 150)
	for i := 0; i < 22; i++ {
		insertAdminFeedback(t, pool, userID, "feature", longContent, "new", now.Add(-time.Duration(22-i)*time.Minute))
	}

	detail, found, err := repo.GetAdmin(ctx, userID)
	if err != nil || !found {
		t.Fatalf("GetAdmin() found=%v err=%v", found, err)
	}
	if !detail.IsDevOpenID || detail.UserType != userdomain.UserTypeTest || detail.UserTypeSource != userdomain.UserTypeSourceAutoDev {
		t.Fatalf("unexpected classification: dev=%v type=%s source=%s", detail.IsDevOpenID, detail.UserType, detail.UserTypeSource)
	}
	if detail.ClientChannel == nil || detail.ClientChannel.First != userdomain.ClientChannelDebug || detail.ClientChannel.Last != userdomain.ClientChannelTestFlight {
		t.Fatalf("unexpected client_channel: %+v", detail.ClientChannel)
	}
	if !detail.Holdings.HasSnapshot || detail.Holdings.LedgerCount != 2 || detail.Holdings.RecordCount != 3 || detail.Holdings.Revision != 7 {
		t.Fatalf("unexpected holdings: %+v", detail.Holdings)
	}
	if detail.LastActiveAt == nil || !detail.LastActiveAt.Equal(now.Add(-10*time.Minute)) {
		t.Fatalf("LastActiveAt = %v, want session auth time %v", detail.LastActiveAt, now.Add(-10*time.Minute))
	}
	if detail.FeedbackCount != 22 || len(detail.RecentFeedbacks) != 20 {
		t.Fatalf("FeedbackCount=%d len(RecentFeedbacks)=%d, want 22 and 20", detail.FeedbackCount, len(detail.RecentFeedbacks))
	}
	if runes := utf8.RuneCountInString(detail.RecentFeedbacks[0].ContentPreview); runes != 120 {
		t.Fatalf("ContentPreview runes = %d, want 120", runes)
	}
	if detail.OperationLogs == nil || len(detail.OperationLogs) != 0 {
		t.Fatalf("OperationLogs = %v, want empty non-nil slice", detail.OperationLogs)
	}
}

func TestAdminUpdateProfileStatusAndClientChannelTransactions(t *testing.T) {
	pool := testsupport.OpenTestPostgres(t)
	repo := userpostgres.NewAdminRepository(pool)
	channelRepo := userpostgres.NewClientChannelRepository(pool)
	ctx := context.Background()

	userID := insertAdminUser(t, pool, "native-tx-user", "事务用户", string(userdomain.StatusActive), time.Now().UTC())
	insertAdminHoldingsSnapshot(t, pool, userID, 2, []string{"默认账本"}, 4, time.Now().UTC())
	insertAdminSession(t, pool, "sess-active-1", userID, time.Now().UTC(), time.Now().UTC().Add(time.Hour))

	// Client channel upsert preserves first_channel and updates last_channel
	if err := channelRepo.RecordClientChannel(ctx, userID, userdomain.ClientChannelTestFlight); err != nil {
		t.Fatalf("first RecordClientChannel: %v", err)
	}
	if err := channelRepo.RecordClientChannel(ctx, userID, userdomain.ClientChannelAppStore); err != nil {
		t.Fatalf("second RecordClientChannel: %v", err)
	}

	actor := userports.AdminActor{AdminUserID: 0, Username: "token-admin"}

	// Missing user -> 404
	if _, err := repo.UpdateAdminProfile(ctx, 999999, actor, userdomain.UserTypeInternal, "note"); !errors.Is(err, sharederror.ErrNotFound) {
		t.Fatalf("UpdateAdminProfile(missing) err = %v, want ErrNotFound", err)
	}
	if _, err := repo.UpdateAdminStatus(ctx, 999999, actor, userdomain.StatusFrozen, "reason"); !errors.Is(err, sharederror.ErrNotFound) {
		t.Fatalf("UpdateAdminStatus(missing) err = %v, want ErrNotFound", err)
	}

	// Update profile twice -> audit logs capture before_json NULL then previous state
	res1, err := repo.UpdateAdminProfile(ctx, userID, actor, userdomain.UserTypeInternal, "初版备注")
	if err != nil || res1.UserType != userdomain.UserTypeInternal || res1.UserTypeSource != userdomain.UserTypeSourceManual || res1.ProfileUpdatedBy != "token-admin" {
		t.Fatalf("UpdateAdminProfile #1 = (%+v, %v)", res1, err)
	}
	res2, err := repo.UpdateAdminProfile(ctx, userID, actor, userdomain.UserTypeTest, "更新备注")
	if err != nil || res2.UserType != userdomain.UserTypeTest || res2.AdminNote != "更新备注" {
		t.Fatalf("UpdateAdminProfile #2 = (%+v, %v)", res2, err)
	}

	// Freeze -> deletes auth_sessions, keeps holdings_snapshots; repeat freeze -> 409 Conflict
	freezeRes, err := repo.UpdateAdminStatus(ctx, userID, actor, userdomain.StatusFrozen, "风控冻结")
	if err != nil || freezeRes.Status != userdomain.StatusFrozen {
		t.Fatalf("UpdateAdminStatus(freeze) = (%+v, %v)", freezeRes, err)
	}
	if _, err := repo.UpdateAdminStatus(ctx, userID, actor, userdomain.StatusFrozen, "重复冻结"); !errors.Is(err, sharederror.ErrConflict) {
		t.Fatalf("repeat freeze err = %v, want ErrConflict", err)
	}

	detail, found, err := repo.GetAdmin(ctx, userID)
	if err != nil || !found {
		t.Fatalf("GetAdmin() after freeze found=%v err=%v", found, err)
	}
	if detail.Status != userdomain.StatusFrozen || detail.ActiveSessions != 0 || !detail.Holdings.HasSnapshot || detail.Holdings.RecordCount != 4 {
		t.Fatalf("after freeze detail status=%s sessions=%d holdings=%+v", detail.Status, detail.ActiveSessions, detail.Holdings)
	}
	if detail.ClientChannel == nil || detail.ClientChannel.First != userdomain.ClientChannelTestFlight || detail.ClientChannel.Last != userdomain.ClientChannelAppStore {
		t.Fatalf("client_channel = %+v, want first=testflight last=appstore", detail.ClientChannel)
	}

	// Unfreeze
	unfreezeRes, err := repo.UpdateAdminStatus(ctx, userID, actor, userdomain.StatusActive, "人工解冻")
	if err != nil || unfreezeRes.Status != userdomain.StatusActive {
		t.Fatalf("UpdateAdminStatus(unfreeze) = (%+v, %v)", unfreezeRes, err)
	}

	detail, _, err = repo.GetAdmin(ctx, userID)
	if err != nil {
		t.Fatalf("GetAdmin() after unfreeze err=%v", err)
	}
	if len(detail.OperationLogs) != 4 {
		t.Fatalf("OperationLogs len = %d, want 4: %+v", len(detail.OperationLogs), detail.OperationLogs)
	}
	wantActions := []string{
		userdomain.AdminActionUserStatusUnfreeze,
		userdomain.AdminActionUserStatusFreeze,
		userdomain.AdminActionUserProfileUpdate,
		userdomain.AdminActionUserProfileUpdate,
	}
	for i, wantAction := range wantActions {
		if detail.OperationLogs[i].Action != wantAction {
			t.Fatalf("OperationLogs[%d].Action = %q, want %q", i, detail.OperationLogs[i].Action, wantAction)
		}
	}
}
