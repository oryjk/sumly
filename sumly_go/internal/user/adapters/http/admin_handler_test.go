package userhttp

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"time"

	membershipdomain "gitee.com/oryjk/sumly/sumly_go/internal/membership/domain"
	sharederror "gitee.com/oryjk/sumly/sumly_go/internal/shared/domain"
	"gitee.com/oryjk/sumly/sumly_go/internal/user/domain"
	"github.com/gin-gonic/gin"
)

const (
	adminListPath   = "/api/v1/admin/users"
	adminDetailPath = "/api/v1/admin/users/42"
)

// cst 是比 UTC 快 8 小时的固定时区，用来验证时间字段被换算成 UTC 输出。
var cst = time.FixedZone("CST", 8*60*60)

// 读模型内嵌的 User 带着这些原值，接口不得把它们带出去。
const (
	secretOpenID   = "openid-SECRET-0001"
	secretPhone    = "13800001234"
	secretRealName = "张三丰"
)

// fakeAdminUsers 记录最后一次调用，并返回预设的结果或错误。
type fakeAdminUsers struct {
	listResult domain.AdminListResult
	detail     domain.AdminUserDetail
	err        error

	calls      int
	lastFilter domain.AdminListFilter
	lastID     int64
}

func (f *fakeAdminUsers) ListAdmin(_ context.Context, filter domain.AdminListFilter) (domain.AdminListResult, error) {
	f.calls++
	f.lastFilter = filter
	return f.listResult, f.err
}

func (f *fakeAdminUsers) GetAdmin(_ context.Context, userID int64) (domain.AdminUserDetail, error) {
	f.calls++
	f.lastID = userID
	return f.detail, f.err
}

var adminUserRoutes = []string{adminListPath, adminDetailPath}

// 共同契约里各个对象的键，用来钉住响应结构。
var (
	listKeys     = []string{"items", "total", "summary", "limit", "offset"}
	summaryKeys  = []string{"id", "nickname", "avatar_url", "status", "created_at", "providers", "contact_masked", "membership"}
	detailKeys   = []string{"id", "nickname", "avatar_url", "real_name", "status", "created_at", "updated_at", "identities", "membership", "sessions"}
	identityKeys = []string{"provider", "masked", "linked_email_masked"}
	sessionKeys  = []string{"active_count", "last_authenticated_at"}

	membershipKeys = []string{"source", "state", "granted_at", "expires_at", "revoked_at", "reason"}
)

// membershipJSON 按共同契约的字段名声明，与会员赠送接口返回的 membership 对象相同。
type membershipJSON struct {
	Source    string  `json:"source"`
	State     string  `json:"state"`
	GrantedAt string  `json:"granted_at"`
	ExpiresAt *string `json:"expires_at"`
	RevokedAt *string `json:"revoked_at"`
	Reason    string  `json:"reason"`
}

func ptr[T any](value T) *T { return &value }

// newAdminRouter 在 /api/v1/admin 下注册用户管理路由。
func newAdminRouter(users AdminUsers, cfg AdminRouteConfig) *gin.Engine {
	gin.SetMode(gin.TestMode)
	router := gin.New()
	NewAdminHandler(users).RegisterAdminRoutes(router.Group("/api/v1/admin"), cfg)
	return router
}

// allowAllConfig 返回放行所有请求的鉴权配置。
func allowAllConfig() AdminRouteConfig {
	return AdminRouteConfig{AuthMiddleware: func(c *gin.Context) { c.Next() }}
}

func serveAdmin(router *gin.Engine, path string) *httptest.ResponseRecorder {
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, path, nil))
	return rec
}

// adminEnvelope 是 { code, message, data } 信封；data 按用例再解码。
type adminEnvelope struct {
	Code    int             `json:"code"`
	Message string          `json:"message"`
	Data    json.RawMessage `json:"data"`
}

// decodeAdmin 断言状态码与 no-store 响应头，并解码信封。
func decodeAdmin(t *testing.T, rec *httptest.ResponseRecorder, wantStatus int) adminEnvelope {
	t.Helper()
	if rec.Code != wantStatus {
		t.Fatalf("status = %d, want %d; body = %s", rec.Code, wantStatus, rec.Body.String())
	}
	if got := rec.Header().Get("Cache-Control"); got != "no-store" {
		t.Fatalf("status %d: Cache-Control = %q, want no-store", rec.Code, got)
	}
	var env adminEnvelope
	if err := json.Unmarshal(rec.Body.Bytes(), &env); err != nil {
		t.Fatalf("decode response %q: %v", rec.Body.String(), err)
	}
	return env
}

// assertEnvelopeCode 断言成功时 code 为 0、失败时 code 等于 HTTP 状态码。
func assertEnvelopeCode(t *testing.T, env adminEnvelope, want int) {
	t.Helper()
	if env.Code != want {
		t.Fatalf("envelope code = %d, want %d (message %q, data %s)", env.Code, want, env.Message, env.Data)
	}
}

// assertObjectKeys 断言 raw 是一个对象，且键的集合恰好等于 want，返回各个键的原始 JSON。
func assertObjectKeys(t *testing.T, raw json.RawMessage, want ...string) map[string]json.RawMessage {
	t.Helper()
	var object map[string]json.RawMessage
	if err := json.Unmarshal(raw, &object); err != nil {
		t.Fatalf("decode object %s: %v", raw, err)
	}
	if len(object) != len(want) {
		t.Fatalf("object %s has %d keys, want exactly %v", raw, len(object), want)
	}
	for _, key := range want {
		if _, ok := object[key]; !ok {
			t.Fatalf("key %q missing from object %s, want exactly %v", key, raw, want)
		}
	}
	return object
}

// decodeArray 断言 raw 是 JSON 数组（不是 null），并返回各个元素。
func decodeArray(t *testing.T, raw json.RawMessage) []json.RawMessage {
	t.Helper()
	if !strings.HasPrefix(strings.TrimSpace(string(raw)), "[") {
		t.Fatalf("expected a JSON array, got %s", raw)
	}
	var items []json.RawMessage
	if err := json.Unmarshal(raw, &items); err != nil {
		t.Fatalf("decode array %s: %v", raw, err)
	}
	return items
}

// assertNoKeys 断言响应 JSON 的任何层级都没有出现这些键。比较时忽略大小写与下划线：
// 泄露的键无论是契约里的 phone_number，还是直接序列化读模型得到的 PhoneNumber，都能抓住。
func assertNoKeys(t *testing.T, body []byte, forbidden ...string) {
	t.Helper()
	keys := map[string]bool{}
	var walk func(any)
	walk = func(node any) {
		switch typed := node.(type) {
		case map[string]any:
			for key, child := range typed {
				keys[flattenKey(key)] = true
				walk(child)
			}
		case []any:
			for _, child := range typed {
				walk(child)
			}
		}
	}
	var value any
	if err := json.Unmarshal(body, &value); err != nil {
		t.Fatalf("decode response %q: %v", body, err)
	}
	walk(value)
	for _, key := range forbidden {
		if keys[flattenKey(key)] {
			t.Fatalf("response must not carry key %q: %s", key, body)
		}
	}
}

func flattenKey(key string) string {
	return strings.ToLower(strings.ReplaceAll(key, "_", ""))
}

// assertNoRawValues 断言响应正文不含读模型里的原值。
func assertNoRawValues(t *testing.T, body []byte, values ...string) {
	t.Helper()
	for _, value := range values {
		if strings.Contains(string(body), value) {
			t.Fatalf("response leaked raw value %q: %s", value, body)
		}
	}
}

func TestAdminListParsesQueryAndMapsResponse(t *testing.T) {
	grantedAt := time.Date(2026, 12, 1, 11, 0, 0, 0, cst)
	expiresAt := time.Date(2027, 1, 31, 23, 59, 59, 0, cst)
	createdAt := time.Date(2026, 11, 2, 16, 12, 33, 0, cst)
	useCase := &fakeAdminUsers{listResult: domain.AdminListResult{
		Items: []domain.AdminUserSummary{
			{
				User: domain.User{
					ID:          123,
					OpenID:      secretOpenID,
					Nickname:    "小明",
					RealName:    ptr(secretRealName),
					PhoneNumber: ptr(secretPhone),
					Status:      domain.StatusActive,
					CreatedAt:   createdAt,
				},
				Providers:     []string{"apple", "email"},
				ContactMasked: "138****1234",
				Membership: &membershipdomain.Snapshot{
					Source:    membershipdomain.SourceGrant,
					State:     membershipdomain.StateTimed,
					GrantedAt: &grantedAt,
					ExpiresAt: &expiresAt,
					Reason:    "活动赠送",
				},
			},
			{
				// 没有登录方式、没有有效赠送：providers 是 []，membership 是 null。
				User: domain.User{ID: 124, OpenID: secretOpenID, Nickname: "小红", Status: domain.StatusFrozen},
			},
		},
		Total:   132,
		Summary: domain.AdminSummary{TotalUsers: 132, GrantedMembers: 4, GrantedTimed: 1},
	}}
	router := newAdminRouter(useCase, allowAllConfig())

	rec := serveAdmin(router, adminListPath+"?member=granted&status=active&provider=phone&q=%20abc%20&limit=10&offset=20")

	env := decodeAdmin(t, rec, http.StatusOK)
	assertEnvelopeCode(t, env, 0)
	if env.Message != "ok" {
		t.Fatalf("envelope message = %q, want ok", env.Message)
	}

	// 归一化后的筛选条件原样交给用例：关键词去掉了首尾空白。
	wantFilter := domain.AdminListFilter{Member: "granted", Status: "active", Provider: "phone", Query: "abc", Limit: 10, Offset: 20}
	if useCase.calls != 1 || useCase.lastFilter != wantFilter {
		t.Fatalf("use case calls = %d filter = %+v, want 1 and %+v", useCase.calls, useCase.lastFilter, wantFilter)
	}

	data := assertObjectKeys(t, env.Data, listKeys...)
	assertObjectKeys(t, data["summary"], "total_users", "granted_members", "granted_timed")
	var page struct {
		Total   int64 `json:"total"`
		Summary struct {
			TotalUsers     int64 `json:"total_users"`
			GrantedMembers int64 `json:"granted_members"`
			GrantedTimed   int64 `json:"granted_timed"`
		} `json:"summary"`
		Limit  int `json:"limit"`
		Offset int `json:"offset"`
	}
	if err := json.Unmarshal(env.Data, &page); err != nil {
		t.Fatalf("decode data %s: %v", env.Data, err)
	}
	if page.Total != 132 || page.Summary.TotalUsers != 132 || page.Summary.GrantedMembers != 4 || page.Summary.GrantedTimed != 1 {
		t.Fatalf("unexpected total and summary: %+v", page)
	}
	if page.Limit != 10 || page.Offset != 20 {
		t.Fatalf("limit = %d offset = %d, want 10 and 20", page.Limit, page.Offset)
	}

	items := decodeArray(t, data["items"])
	if len(items) != 2 {
		t.Fatalf("items has %d entries, want 2: %s", len(items), data["items"])
	}
	first := assertObjectKeys(t, items[0], summaryKeys...)
	var summary struct {
		ID            int64           `json:"id"`
		Nickname      string          `json:"nickname"`
		AvatarURL     *string         `json:"avatar_url"`
		Status        string          `json:"status"`
		CreatedAt     string          `json:"created_at"`
		ContactMasked string          `json:"contact_masked"`
		Membership    *membershipJSON `json:"membership"`
	}
	if err := json.Unmarshal(items[0], &summary); err != nil {
		t.Fatalf("decode item %s: %v", items[0], err)
	}
	if summary.ID != 123 || summary.Nickname != "小明" || summary.AvatarURL != nil || summary.Status != "active" {
		t.Fatalf("unexpected item: %+v", summary)
	}
	if summary.ContactMasked != "138****1234" {
		t.Fatalf("contact_masked = %q, want 138****1234", summary.ContactMasked)
	}
	if summary.CreatedAt != "2026-11-02T08:12:33Z" {
		t.Fatalf("created_at = %q, want UTC RFC 3339 2026-11-02T08:12:33Z", summary.CreatedAt)
	}

	providers := decodeArray(t, first["providers"])
	if len(providers) != 2 || string(providers[0]) != `"apple"` || string(providers[1]) != `"email"` {
		t.Fatalf("providers = %s, want [\"apple\", \"email\"]", first["providers"])
	}

	assertObjectKeys(t, first["membership"], membershipKeys...)
	if summary.Membership == nil {
		t.Fatalf("membership must be an object, got %s", first["membership"])
	}
	if summary.Membership.Source != "grant" || summary.Membership.State != "timed" || summary.Membership.Reason != "活动赠送" {
		t.Fatalf("unexpected membership: %+v", summary.Membership)
	}
	if summary.Membership.GrantedAt != "2026-12-01T03:00:00Z" {
		t.Fatalf("granted_at = %q, want UTC RFC 3339 2026-12-01T03:00:00Z", summary.Membership.GrantedAt)
	}
	if summary.Membership.ExpiresAt == nil || *summary.Membership.ExpiresAt != "2027-01-31T15:59:59Z" {
		t.Fatalf("expires_at = %v, want UTC RFC 3339 2027-01-31T15:59:59Z", summary.Membership.ExpiresAt)
	}
	if summary.Membership.RevokedAt != nil {
		t.Fatalf("revoked_at = %v, want null", summary.Membership.RevokedAt)
	}

	second := assertObjectKeys(t, items[1], summaryKeys...)
	if string(second["providers"]) != "[]" || string(second["membership"]) != "null" {
		t.Fatalf("providers = %s membership = %s, want [] and null", second["providers"], second["membership"])
	}

	// 读模型里的 openid、手机号、真实姓名都没有被序列化。
	assertNoKeys(t, rec.Body.Bytes(), "open_id", "phone_number", "real_name")
	assertNoRawValues(t, rec.Body.Bytes(), secretOpenID, secretPhone, secretRealName)
}

func TestAdminListUsesDefaultPaging(t *testing.T) {
	useCase := &fakeAdminUsers{}
	router := newAdminRouter(useCase, allowAllConfig())

	env := decodeAdmin(t, serveAdmin(router, adminListPath), http.StatusOK)
	assertEnvelopeCode(t, env, 0)

	wantFilter := domain.AdminListFilter{Member: domain.AdminFilterAll, Status: domain.AdminFilterAll, Provider: domain.AdminFilterAll, Limit: domain.AdminDefaultListLimit, Offset: 0}
	if useCase.calls != 1 || useCase.lastFilter != wantFilter {
		t.Fatalf("use case calls = %d filter = %+v, want 1 and %+v", useCase.calls, useCase.lastFilter, wantFilter)
	}

	// 响应回显的是归一化之后的 limit、offset；空列表输出 []。
	data := assertObjectKeys(t, env.Data, listKeys...)
	var page struct {
		Limit  int `json:"limit"`
		Offset int `json:"offset"`
	}
	if err := json.Unmarshal(env.Data, &page); err != nil {
		t.Fatalf("decode data %s: %v", env.Data, err)
	}
	if page.Limit != 20 || page.Offset != 0 {
		t.Fatalf("limit = %d offset = %d, want 20 and 0", page.Limit, page.Offset)
	}
	if items := decodeArray(t, data["items"]); len(items) != 0 {
		t.Fatalf("items = %s, want an empty array", data["items"])
	}
}

func TestAdminListRejectsMalformedPaging(t *testing.T) {
	useCase := &fakeAdminUsers{}
	router := newAdminRouter(useCase, allowAllConfig())

	for _, query := range []string{"limit=abc", "limit=0", "limit=-5", "limit=1.5", "offset=-1", "offset=abc"} {
		callsBefore := useCase.calls
		rec := serveAdmin(router, adminListPath+"?"+query)
		env := decodeAdmin(t, rec, http.StatusBadRequest)
		assertEnvelopeCode(t, env, http.StatusBadRequest)
		if env.Message == "" {
			t.Fatalf("%s: envelope message is empty, body = %s", query, rec.Body.String())
		}
		if useCase.calls != callsBefore {
			t.Fatalf("%s: use case calls = %d, want %d: malformed paging must not reach the use case", query, useCase.calls, callsBefore)
		}
	}

	// 空白取值等同省略，回落到默认分页。
	decodeAdmin(t, serveAdmin(router, adminListPath+"?limit=&offset="), http.StatusOK)
	if useCase.lastFilter.Limit != domain.AdminDefaultListLimit || useCase.lastFilter.Offset != 0 {
		t.Fatalf("blank paging resolved to %+v, want limit 20 and offset 0", useCase.lastFilter)
	}
}

func TestAdminListRejectsInvalidFilters(t *testing.T) {
	useCase := &fakeAdminUsers{}
	router := newAdminRouter(useCase, allowAllConfig())

	for _, tc := range []struct {
		name  string
		query string
	}{
		{name: "member is not an enum value", query: "member=maybe"},
		{name: "status is not an enum value", query: "status=banned"},
		{name: "provider is not an enum value", query: "provider=qq"},
		{name: "q is too long", query: "q=" + strings.Repeat("a", domain.AdminMaxQueryRunes+1)},
		{name: "limit is over the maximum", query: "limit=" + strconv.Itoa(domain.AdminMaxListLimit+1)},
	} {
		t.Run(tc.name, func(t *testing.T) {
			callsBefore := useCase.calls
			rec := serveAdmin(router, adminListPath+"?"+tc.query)
			env := decodeAdmin(t, rec, http.StatusUnprocessableEntity)
			assertEnvelopeCode(t, env, http.StatusUnprocessableEntity)
			if env.Message == "" {
				t.Fatalf("envelope message is empty, body = %s", rec.Body.String())
			}
			if useCase.calls != callsBefore {
				t.Fatalf("use case calls = %d, want %d: an invalid filter must not reach the use case", useCase.calls, callsBefore)
			}
		})
	}

	// 上限以内的取值合法：关键词恰好 64 个字符，limit 恰好 100。
	decodeAdmin(t, serveAdmin(router, adminListPath+"?q="+strings.Repeat("a", domain.AdminMaxQueryRunes)+"&limit=100"), http.StatusOK)
	if useCase.lastFilter.Query != strings.Repeat("a", domain.AdminMaxQueryRunes) || useCase.lastFilter.Limit != domain.AdminMaxListLimit {
		t.Fatalf("boundary filter resolved to %+v, want 64 runes and limit 100", useCase.lastFilter)
	}
}

// 数据库无法编码的搜索词（NUL 字节、非法 UTF-8）如果进到仓库会变成 500；必须在进用例之前拒绝为 422，
// 文案也不回显搜索词。
func TestAdminListRejectsUnencodableQuery(t *testing.T) {
	useCase := &fakeAdminUsers{}
	router := newAdminRouter(useCase, allowAllConfig())

	for _, tc := range []struct {
		name  string
		query string
	}{
		{name: "q contains a NUL byte", query: "q=138%00%0000000001"},
		{name: "q is not valid UTF-8", query: "q=138%FF00000001"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			rec := serveAdmin(router, adminListPath+"?"+tc.query)
			env := decodeAdmin(t, rec, http.StatusUnprocessableEntity)
			assertEnvelopeCode(t, env, http.StatusUnprocessableEntity)
			if env.Message == "" {
				t.Fatalf("envelope message is empty, body = %s", rec.Body.String())
			}
			if body := rec.Body.String(); strings.Contains(body, "138") || strings.Contains(body, "00000001") {
				t.Fatalf("response echoes the rejected query: %s", body)
			}
		})
	}
	if useCase.calls != 0 {
		t.Fatalf("use case calls = %d, want 0: an unencodable query must not reach the use case", useCase.calls)
	}
}

func TestAdminGetNotFound(t *testing.T) {
	useCase := &fakeAdminUsers{err: sharederror.ErrNotFound}
	router := newAdminRouter(useCase, allowAllConfig())

	env := decodeAdmin(t, serveAdmin(router, adminDetailPath), http.StatusNotFound)
	assertEnvelopeCode(t, env, http.StatusNotFound)
	if env.Message != "not found" || string(env.Data) != "null" {
		t.Fatalf("envelope message = %q data = %s, want not found and null", env.Message, env.Data)
	}
	if useCase.calls != 1 || useCase.lastID != 42 {
		t.Fatalf("use case calls = %d id = %d, want 1 and 42", useCase.calls, useCase.lastID)
	}
}

func TestAdminGetRejectsBadID(t *testing.T) {
	useCase := &fakeAdminUsers{}
	router := newAdminRouter(useCase, allowAllConfig())

	for _, id := range []string{"abc", "0", "-1"} {
		rec := serveAdmin(router, "/api/v1/admin/users/"+id)
		env := decodeAdmin(t, rec, http.StatusBadRequest)
		assertEnvelopeCode(t, env, http.StatusBadRequest)
		if env.Message == "" {
			t.Fatalf("id %q: envelope message is empty, body = %s", id, rec.Body.String())
		}
	}
	if useCase.calls != 0 {
		t.Fatalf("use case calls = %d, want 0: an invalid id must not reach the use case", useCase.calls)
	}
}

// 用例出错时列表与详情都映射为 500：信封 code 等于状态码，文案是通用文案，不带底层错误的内容。
// 应用服务会把仓库错误包成 KindInternal，所以两种形状都要守住。
func TestAdminUserRoutesMapUseCaseErrorsToGeneric500(t *testing.T) {
	const cause = `pq: password authentication failed for user "sumly_admin"`
	shapes := []struct {
		name string
		err  error
	}{
		{name: "plain error", err: errors.New(cause)},
		{name: "internal business error", err: sharederror.Wrap(sharederror.KindInternal, "查询用户列表失败", errors.New(cause))},
	}

	for _, shape := range shapes {
		t.Run(shape.name, func(t *testing.T) {
			useCase := &fakeAdminUsers{err: shape.err}
			router := newAdminRouter(useCase, allowAllConfig())

			for _, path := range adminUserRoutes {
				rec := serveAdmin(router, path)
				env := decodeAdmin(t, rec, http.StatusInternalServerError)
				assertEnvelopeCode(t, env, http.StatusInternalServerError)
				if env.Message != "internal error" {
					t.Fatalf("%s: envelope message = %q, want the generic internal error text", path, env.Message)
				}
				if body := rec.Body.String(); strings.Contains(body, "password authentication") || string(env.Data) != "null" {
					t.Fatalf("%s: response carries the underlying error or data: %s", path, body)
				}
			}
			if useCase.calls != len(adminUserRoutes) {
				t.Fatalf("use case calls = %d, want %d", useCase.calls, len(adminUserRoutes))
			}
		})
	}
}

func TestAdminGetMapsDetail(t *testing.T) {
	grantedAt := time.Date(2026, 12, 1, 11, 0, 0, 0, cst)
	revokedAt := time.Date(2026, 12, 10, 9, 0, 0, 0, cst)
	lastAuthenticatedAt := time.Date(2026, 12, 18, 20, 0, 0, 0, cst)
	linkedEmail := "a***@x.com"

	t.Run("full detail", func(t *testing.T) {
		useCase := &fakeAdminUsers{detail: domain.AdminUserDetail{
			User: domain.User{
				ID:          123,
				OpenID:      secretOpenID,
				Nickname:    "小明",
				RealName:    ptr("王小明"),
				PhoneNumber: ptr(secretPhone),
				Status:      domain.StatusActive,
				CreatedAt:   time.Date(2026, 11, 2, 16, 12, 33, 0, cst),
				UpdatedAt:   time.Date(2026, 11, 3, 9, 0, 0, 0, cst),
			},
			Identities: []domain.AdminIdentity{
				{Provider: domain.ProviderApple, Masked: "****ab12", LinkedEmailMasked: &linkedEmail},
				{Provider: domain.ProviderPhone, Masked: "138****5678"},
			},
			// 详情保留任何状态的赠送记录，包括已撤销。
			Membership: &membershipdomain.Snapshot{
				Source:    membershipdomain.SourceGrant,
				State:     membershipdomain.StateRevoked,
				GrantedAt: &grantedAt,
				RevokedAt: &revokedAt,
				Reason:    "活动赠送",
			},
			ActiveSessions:      2,
			LastAuthenticatedAt: &lastAuthenticatedAt,
		}}
		router := newAdminRouter(useCase, allowAllConfig())

		rec := serveAdmin(router, adminDetailPath)
		env := decodeAdmin(t, rec, http.StatusOK)
		assertEnvelopeCode(t, env, 0)
		if useCase.calls != 1 || useCase.lastID != 42 {
			t.Fatalf("use case calls = %d id = %d, want 1 and 42", useCase.calls, useCase.lastID)
		}

		data := assertObjectKeys(t, env.Data, detailKeys...)
		var detail struct {
			ID         int64   `json:"id"`
			Nickname   string  `json:"nickname"`
			AvatarURL  *string `json:"avatar_url"`
			RealName   *string `json:"real_name"`
			Status     string  `json:"status"`
			CreatedAt  string  `json:"created_at"`
			UpdatedAt  string  `json:"updated_at"`
			Identities []struct {
				Provider          string  `json:"provider"`
				Masked            string  `json:"masked"`
				LinkedEmailMasked *string `json:"linked_email_masked"`
			} `json:"identities"`
			Membership membershipJSON `json:"membership"`
			Sessions   struct {
				ActiveCount         int64   `json:"active_count"`
				LastAuthenticatedAt *string `json:"last_authenticated_at"`
			} `json:"sessions"`
		}
		if err := json.Unmarshal(env.Data, &detail); err != nil {
			t.Fatalf("decode data %s: %v", env.Data, err)
		}
		if detail.ID != 123 || detail.Nickname != "小明" || detail.Status != "active" {
			t.Fatalf("unexpected detail: %+v", detail)
		}
		if detail.RealName == nil || *detail.RealName != "王小明" || detail.AvatarURL != nil || string(data["avatar_url"]) != "null" {
			t.Fatalf("real_name = %v avatar_url = %s, want 王小明 and null", detail.RealName, data["avatar_url"])
		}
		if detail.CreatedAt != "2026-11-02T08:12:33Z" || detail.UpdatedAt != "2026-11-03T01:00:00Z" {
			t.Fatalf("created_at = %q updated_at = %q, want UTC RFC 3339 2026-11-02T08:12:33Z and 2026-11-03T01:00:00Z", detail.CreatedAt, detail.UpdatedAt)
		}

		identities := decodeArray(t, data["identities"])
		if len(identities) != 2 || len(detail.Identities) != 2 {
			t.Fatalf("identities = %s, want 2 entries", data["identities"])
		}
		assertObjectKeys(t, identities[0], identityKeys...)
		apple := detail.Identities[0]
		if apple.Provider != domain.ProviderApple || apple.Masked != "****ab12" {
			t.Fatalf("unexpected apple identity: %+v", apple)
		}
		if apple.LinkedEmailMasked == nil || *apple.LinkedEmailMasked != "a***@x.com" {
			t.Fatalf("apple linked_email_masked = %v, want a***@x.com", apple.LinkedEmailMasked)
		}
		phone := assertObjectKeys(t, identities[1], identityKeys...)
		if detail.Identities[1].Provider != domain.ProviderPhone || detail.Identities[1].Masked != "138****5678" || string(phone["linked_email_masked"]) != "null" {
			t.Fatalf("unexpected phone identity: %+v raw = %s", detail.Identities[1], identities[1])
		}

		assertObjectKeys(t, data["membership"], membershipKeys...)
		if detail.Membership.State != "revoked" || detail.Membership.Source != "grant" || detail.Membership.Reason != "活动赠送" {
			t.Fatalf("unexpected membership: %+v", detail.Membership)
		}
		if detail.Membership.GrantedAt != "2026-12-01T03:00:00Z" || detail.Membership.ExpiresAt != nil {
			t.Fatalf("granted_at = %q expires_at = %v, want UTC RFC 3339 2026-12-01T03:00:00Z and null", detail.Membership.GrantedAt, detail.Membership.ExpiresAt)
		}
		if detail.Membership.RevokedAt == nil || *detail.Membership.RevokedAt != "2026-12-10T01:00:00Z" {
			t.Fatalf("revoked_at = %v, want UTC RFC 3339 2026-12-10T01:00:00Z", detail.Membership.RevokedAt)
		}

		assertObjectKeys(t, data["sessions"], sessionKeys...)
		if detail.Sessions.ActiveCount != 2 {
			t.Fatalf("sessions.active_count = %d, want 2", detail.Sessions.ActiveCount)
		}
		if detail.Sessions.LastAuthenticatedAt == nil || *detail.Sessions.LastAuthenticatedAt != "2026-12-18T12:00:00Z" {
			t.Fatalf("last_authenticated_at = %v, want UTC RFC 3339 2026-12-18T12:00:00Z", detail.Sessions.LastAuthenticatedAt)
		}

		// 读模型里的 openid、手机号都没有被序列化；真实姓名按契约输出。
		assertNoKeys(t, rec.Body.Bytes(), "open_id", "phone_number")
		assertNoRawValues(t, rec.Body.Bytes(), secretOpenID, secretPhone)
	})

	t.Run("empty detail", func(t *testing.T) {
		useCase := &fakeAdminUsers{detail: domain.AdminUserDetail{User: domain.User{
			ID:          7,
			OpenID:      secretOpenID,
			Nickname:    "小李",
			RealName:    ptr(""),
			PhoneNumber: ptr(secretPhone),
			AvatarURL:   ptr(""),
			Status:      domain.StatusActive,
			CreatedAt:   time.Date(2026, 1, 2, 3, 4, 5, 0, time.UTC),
			UpdatedAt:   time.Date(2026, 1, 2, 3, 4, 5, 0, time.UTC),
		}}}
		router := newAdminRouter(useCase, allowAllConfig())

		rec := serveAdmin(router, adminDetailPath)
		env := decodeAdmin(t, rec, http.StatusOK)
		assertEnvelopeCode(t, env, 0)

		data := assertObjectKeys(t, env.Data, detailKeys...)
		if string(data["identities"]) != "[]" || string(data["membership"]) != "null" {
			t.Fatalf("identities = %s membership = %s, want [] and null", data["identities"], data["membership"])
		}
		// 真实姓名、头像为空字符串时也输出 null。
		if string(data["real_name"]) != "null" || string(data["avatar_url"]) != "null" {
			t.Fatalf("real_name = %s avatar_url = %s, want null and null", data["real_name"], data["avatar_url"])
		}
		sessions := assertObjectKeys(t, data["sessions"], sessionKeys...)
		if string(sessions["active_count"]) != "0" || string(sessions["last_authenticated_at"]) != "null" {
			t.Fatalf("sessions = %s, want active_count 0 and null last_authenticated_at", data["sessions"])
		}
		assertNoKeys(t, rec.Body.Bytes(), "open_id", "phone_number")
		assertNoRawValues(t, rec.Body.Bytes(), secretOpenID, secretPhone)
	})
}

func TestAdminUserRoutesFailClosedWithoutAuth(t *testing.T) {
	useCase := &fakeAdminUsers{}
	router := newAdminRouter(useCase, AdminRouteConfig{})

	for _, path := range adminUserRoutes {
		rec := serveAdmin(router, path)
		env := decodeAdmin(t, rec, http.StatusServiceUnavailable)
		assertEnvelopeCode(t, env, http.StatusServiceUnavailable)
		if env.Message != "admin api is not configured" {
			t.Fatalf("%s: envelope message = %q, want admin api is not configured", path, env.Message)
		}
	}
	if useCase.calls != 0 {
		t.Fatalf("use case calls = %d, want 0 without auth middleware", useCase.calls)
	}
}

func TestAdminUserRoutesUseAuthMiddleware(t *testing.T) {
	useCase := &fakeAdminUsers{}
	authCalls := 0
	cfg := AdminRouteConfig{AuthMiddleware: func(c *gin.Context) {
		authCalls++
		c.AbortWithStatusJSON(http.StatusUnauthorized, gin.H{"code": http.StatusUnauthorized, "message": "unauthorized", "data": nil})
	}}
	router := newAdminRouter(useCase, cfg)

	for _, path := range adminUserRoutes {
		rec := serveAdmin(router, path)
		env := decodeAdmin(t, rec, http.StatusUnauthorized)
		assertEnvelopeCode(t, env, http.StatusUnauthorized)
		if env.Message != "unauthorized" {
			t.Fatalf("%s: envelope message = %q, want unauthorized", path, env.Message)
		}
	}
	if authCalls != len(adminUserRoutes) || useCase.calls != 0 {
		t.Fatalf("auth middleware calls = %d use case calls = %d, want %d and 0", authCalls, useCase.calls, len(adminUserRoutes))
	}
}
