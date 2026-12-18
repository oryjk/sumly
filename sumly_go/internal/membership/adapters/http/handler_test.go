package membershiphttp

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"gitee.com/oryjk/sumly/sumly_go/internal/membership/application"
	"gitee.com/oryjk/sumly/sumly_go/internal/membership/domain"
	"gitee.com/oryjk/sumly/sumly_go/internal/membership/ports"
	sharederror "gitee.com/oryjk/sumly/sumly_go/internal/shared/domain"
	sharedhttp "gitee.com/oryjk/sumly/sumly_go/internal/shared/http"
	"github.com/gin-gonic/gin"
)

const (
	grantPath  = "/api/v1/admin/users/42/membership-grant"
	revokePath = grantPath + "/revoke"
)

var testAdminActor = ports.Actor{AdminUserID: 7, Username: "ops"}

// fakeUseCase 记录最后一次调用。inner 不为 nil 时把调用转交给它（让入参校验走真实的用例），
// 否则直接返回预设的 grant 与 err。
type fakeUseCase struct {
	inner        UseCase
	grant        domain.Grant
	err          error
	calls        int
	lastUserID   int64
	lastActor    ports.Actor
	lastSetGrant application.SetGrantCommand
	lastRevoke   application.RevokeCommand
}

func (f *fakeUseCase) SetGrant(ctx context.Context, userID int64, actor ports.Actor, cmd application.SetGrantCommand) (domain.Grant, error) {
	f.calls++
	f.lastUserID, f.lastActor, f.lastSetGrant = userID, actor, cmd
	if f.inner != nil {
		return f.inner.SetGrant(ctx, userID, actor, cmd)
	}
	return f.grant, f.err
}

func (f *fakeUseCase) Revoke(ctx context.Context, userID int64, actor ports.Actor, cmd application.RevokeCommand) (domain.Grant, error) {
	f.calls++
	f.lastUserID, f.lastActor, f.lastRevoke = userID, actor, cmd
	if f.inner != nil {
		return f.inner.Revoke(ctx, userID, actor, cmd)
	}
	return f.grant, f.err
}

// fakeStore 是内存实现的存储端口：账户没有赠送记录，直接返回 mutate 的结果，不涉及数据库。
type fakeStore struct{}

func (fakeStore) Apply(_ context.Context, _ int64, _ ports.Actor, _ string, _ string, mutate ports.ApplyFunc) (domain.Grant, error) {
	return mutate(nil)
}

// grantTestConfig 返回放行所有请求的鉴权中间件与「已改密」闸门，以及固定的管理员身份。
// 闸门必须显式给出：缺失时写接口 fail-closed 返回 503。
func grantTestConfig() AdminRouteConfig {
	return AdminRouteConfig{
		AuthMiddleware:         func(c *gin.Context) { c.Next() },
		RequirePasswordChanged: func(c *gin.Context) { c.Next() },
		AdminFromContext:       func(*gin.Context) (ports.Actor, bool) { return testAdminActor, true },
	}
}

func newGrantRouter(useCase UseCase, cfg AdminRouteConfig) *gin.Engine {
	router := gin.New()
	NewHandler(useCase).RegisterAdminRoutes(router.Group("/api/v1/admin"), cfg)
	return router
}

// membershipJSON 按共同契约的字段名声明，用来钉住响应结构。
type membershipJSON struct {
	Source    string  `json:"source"`
	State     string  `json:"state"`
	GrantedAt string  `json:"granted_at"`
	ExpiresAt *string `json:"expires_at"`
	RevokedAt *string `json:"revoked_at"`
	Reason    string  `json:"reason"`
}

type grantEnvelope struct {
	Code    int            `json:"code"`
	Message string         `json:"message"`
	Data    membershipJSON `json:"data"`
}

func serveGrant(router *gin.Engine, method, path, body string) *httptest.ResponseRecorder {
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, httptest.NewRequest(method, path, strings.NewReader(body)))
	return rec
}

func decodeGrant(t *testing.T, rec *httptest.ResponseRecorder) grantEnvelope {
	t.Helper()
	assertGrantNoStore(t, rec)
	var env grantEnvelope
	if err := json.Unmarshal(rec.Body.Bytes(), &env); err != nil {
		t.Fatalf("decode response %q: %v", rec.Body.String(), err)
	}
	return env
}

// grantStatusEnvelope 是失败响应的信封；data 按契约是 null。
type grantStatusEnvelope struct {
	Code    int             `json:"code"`
	Message string          `json:"message"`
	Data    json.RawMessage `json:"data"`
}

func decodeGrantStatus(t *testing.T, rec *httptest.ResponseRecorder) grantStatusEnvelope {
	t.Helper()
	assertGrantNoStore(t, rec)
	var env grantStatusEnvelope
	if err := json.Unmarshal(rec.Body.Bytes(), &env); err != nil {
		t.Fatalf("decode response %q: %v", rec.Body.String(), err)
	}
	return env
}

// assertGrantNoStore 断言响应带 Cache-Control: no-store，错误响应也不例外。
func assertGrantNoStore(t *testing.T, rec *httptest.ResponseRecorder) {
	t.Helper()
	if got := rec.Header().Get("Cache-Control"); got != "no-store" {
		t.Fatalf("status %d: Cache-Control = %q, want no-store; body = %s", rec.Code, got, rec.Body.String())
	}
}

func TestSetGrantValidation(t *testing.T) {
	gin.SetMode(gin.TestMode)
	// 入参校验走真实的用例：handler 把原样的入参交给用例，并把它返回的校验错误映射为 422。
	useCase := &fakeUseCase{inner: application.NewService(&fakeStore{})}
	router := newGrantRouter(useCase, grantTestConfig())
	const validBody = `{"expires_at":"2099-01-01T08:00:00+08:00","reason":"活动赠送"}`

	t.Run("id is not a positive integer", func(t *testing.T) {
		callsBefore := useCase.calls
		for _, id := range []string{"abc", "0", "-1"} {
			rec := serveGrant(router, http.MethodPut, "/api/v1/admin/users/"+id+"/membership-grant", validBody)
			if rec.Code != http.StatusBadRequest {
				t.Fatalf("id %q status=%d want 400 body=%s", id, rec.Code, rec.Body.String())
			}
		}
		if useCase.calls != callsBefore {
			t.Fatalf("use case calls = %d, want %d: an invalid id must not reach the use case", useCase.calls, callsBefore)
		}
	})

	t.Run("body is not JSON", func(t *testing.T) {
		callsBefore := useCase.calls
		rec := serveGrant(router, http.MethodPut, grantPath, `{not json`)
		if rec.Code != http.StatusUnprocessableEntity {
			t.Fatalf("status=%d want 422 body=%s", rec.Code, rec.Body.String())
		}
		if useCase.calls != callsBefore {
			t.Fatalf("use case calls = %d, want %d: a malformed body must not reach the use case", useCase.calls, callsBefore)
		}
	})

	t.Run("body is too large", func(t *testing.T) {
		callsBefore := useCase.calls
		rec := serveGrant(router, http.MethodPut, grantPath, `{"reason":"`+strings.Repeat("a", maxJSONRequestBodyBytes)+`"}`)
		if rec.Code != http.StatusUnprocessableEntity || !strings.Contains(rec.Body.String(), "request body too large") {
			t.Fatalf("status=%d want 422 body=%s", rec.Code, rec.Body.String())
		}
		if useCase.calls != callsBefore {
			t.Fatalf("use case calls = %d, want %d: an oversized body must not reach the use case", useCase.calls, callsBefore)
		}
	})

	t.Run("reason is blank", func(t *testing.T) {
		rec := serveGrant(router, http.MethodPut, grantPath, `{"reason":"   "}`)
		if rec.Code != http.StatusUnprocessableEntity {
			t.Fatalf("status=%d want 422 body=%s", rec.Code, rec.Body.String())
		}
	})

	t.Run("expires_at is not a date", func(t *testing.T) {
		callsBefore := useCase.calls
		rec := serveGrant(router, http.MethodPut, grantPath, `{"expires_at":"not-a-date","reason":"活动赠送"}`)
		if rec.Code != http.StatusUnprocessableEntity {
			t.Fatalf("status=%d want 422 body=%s", rec.Code, rec.Body.String())
		}
		if useCase.calls != callsBefore {
			t.Fatalf("use case calls = %d, want %d: an unparseable expires_at must not reach the use case", useCase.calls, callsBefore)
		}
	})

	t.Run("expires_at is in the past", func(t *testing.T) {
		past := time.Now().Add(-time.Hour).Format(time.RFC3339)
		rec := serveGrant(router, http.MethodPut, grantPath, `{"expires_at":"`+past+`","reason":"活动赠送"}`)
		if rec.Code != http.StatusUnprocessableEntity {
			t.Fatalf("status=%d want 422 body=%s", rec.Code, rec.Body.String())
		}
	})

	t.Run("valid request is passed through", func(t *testing.T) {
		rec := serveGrant(router, http.MethodPut, grantPath, validBody)
		if rec.Code != http.StatusOK {
			t.Fatalf("status=%d want 200 body=%s", rec.Code, rec.Body.String())
		}
		env := decodeGrant(t, rec)
		if env.Code != 0 {
			t.Fatalf("envelope code = %d, want 0", env.Code)
		}
		if env.Data.State != "timed" || env.Data.Source != domain.SourceGrant {
			t.Fatalf("state = %q source = %q, want %q and %q", env.Data.State, env.Data.Source, domain.StateTimed, domain.SourceGrant)
		}
		if env.Data.ExpiresAt == nil || *env.Data.ExpiresAt != "2099-01-01T00:00:00Z" {
			t.Fatalf("expires_at = %v, want UTC RFC 3339 2099-01-01T00:00:00Z", env.Data.ExpiresAt)
		}
		if env.Data.Reason != "活动赠送" || env.Data.RevokedAt != nil {
			t.Fatalf("reason = %q revoked_at = %v, want reason 活动赠送 and no revoked_at", env.Data.Reason, env.Data.RevokedAt)
		}
		if useCase.lastUserID != 42 || useCase.lastActor != testAdminActor {
			t.Fatalf("use case received userID = %d actor = %+v, want 42 and %+v", useCase.lastUserID, useCase.lastActor, testAdminActor)
		}
		wantExpiry := time.Date(2099, 1, 1, 0, 0, 0, 0, time.UTC)
		if useCase.lastSetGrant.ExpiresAt == nil || !useCase.lastSetGrant.ExpiresAt.Equal(wantExpiry) {
			t.Fatalf("command ExpiresAt = %v, want %v", useCase.lastSetGrant.ExpiresAt, wantExpiry)
		}
		if useCase.lastSetGrant.Reason != "活动赠送" {
			t.Fatalf("command Reason = %q, want 活动赠送", useCase.lastSetGrant.Reason)
		}
	})
}

func TestSetGrantPermanentWhenExpiryOmitted(t *testing.T) {
	gin.SetMode(gin.TestMode)
	grantedAt := time.Date(2026, 12, 1, 3, 0, 0, 0, time.FixedZone("CST", 8*60*60))
	useCase := &fakeUseCase{grant: domain.Grant{UserID: 42, GrantedAt: grantedAt, Reason: "活动赠送"}}
	router := newGrantRouter(useCase, grantTestConfig())

	for _, body := range []string{
		`{"reason":"活动赠送"}`,
		`{"reason":"活动赠送","expires_at":null}`,
	} {
		rec := serveGrant(router, http.MethodPut, grantPath, body)
		if rec.Code != http.StatusOK {
			t.Fatalf("body %s status=%d want 200 body=%s", body, rec.Code, rec.Body.String())
		}
		env := decodeGrant(t, rec)
		if useCase.lastSetGrant.ExpiresAt != nil {
			t.Fatalf("body %s: command ExpiresAt = %v, want nil (permanent)", body, useCase.lastSetGrant.ExpiresAt)
		}
		if env.Data.ExpiresAt != nil || env.Data.State != "permanent" {
			t.Fatalf("body %s: expires_at = %v state = %q, want null and permanent", body, env.Data.ExpiresAt, env.Data.State)
		}
		if !strings.Contains(rec.Body.String(), `"expires_at":null`) {
			t.Fatalf("body %s: response must carry a null expires_at, got %s", body, rec.Body.String())
		}
		if env.Data.GrantedAt != "2026-11-30T19:00:00Z" {
			t.Fatalf("granted_at = %q, want UTC RFC 3339 2026-11-30T19:00:00Z", env.Data.GrantedAt)
		}
	}
}

func TestRevokeConflict(t *testing.T) {
	gin.SetMode(gin.TestMode)
	useCase := &fakeUseCase{err: domain.ErrNoActiveGrant}
	router := newGrantRouter(useCase, grantTestConfig())

	rec := serveGrant(router, http.MethodPost, revokePath, `{"reason":"误操作"}`)
	if rec.Code != http.StatusConflict {
		t.Fatalf("status=%d want 409 body=%s", rec.Code, rec.Body.String())
	}
	env := decodeGrant(t, rec)
	if env.Code != http.StatusConflict {
		t.Fatalf("envelope code = %d, want 409", env.Code)
	}
	if useCase.lastUserID != 42 || useCase.lastActor != testAdminActor || useCase.lastRevoke.Reason != "误操作" {
		t.Fatalf("use case received userID = %d actor = %+v command = %+v", useCase.lastUserID, useCase.lastActor, useCase.lastRevoke)
	}
}

func TestRevokeNotFound(t *testing.T) {
	gin.SetMode(gin.TestMode)
	useCase := &fakeUseCase{err: sharederror.ErrNotFound}
	router := newGrantRouter(useCase, grantTestConfig())

	rec := serveGrant(router, http.MethodPost, revokePath, `{"reason":"误操作"}`)
	if rec.Code != http.StatusNotFound {
		t.Fatalf("status=%d want 404 body=%s", rec.Code, rec.Body.String())
	}
}

func TestRevokeReturnsRevokedGrant(t *testing.T) {
	gin.SetMode(gin.TestMode)
	zone := time.FixedZone("CST", 8*60*60)
	expiresAt := time.Date(2099, 1, 1, 8, 0, 0, 0, zone)
	revokedAt := time.Date(2026, 12, 10, 9, 0, 0, 0, zone)
	useCase := &fakeUseCase{grant: domain.Grant{
		UserID:    42,
		GrantedAt: time.Date(2026, 12, 1, 3, 0, 0, 0, zone),
		ExpiresAt: &expiresAt,
		RevokedAt: &revokedAt,
		Reason:    "活动赠送",
	}}
	router := newGrantRouter(useCase, grantTestConfig())

	rec := serveGrant(router, http.MethodPost, revokePath, `{"reason":"误操作"}`)
	if rec.Code != http.StatusOK {
		t.Fatalf("status=%d want 200 body=%s", rec.Code, rec.Body.String())
	}
	env := decodeGrant(t, rec)
	if env.Code != 0 || env.Data.State != "revoked" || env.Data.Source != domain.SourceGrant || env.Data.Reason != "活动赠送" {
		t.Fatalf("unexpected response: %+v", env)
	}
	if env.Data.RevokedAt == nil || *env.Data.RevokedAt != "2026-12-10T01:00:00Z" {
		t.Fatalf("revoked_at = %v, want UTC RFC 3339 2026-12-10T01:00:00Z", env.Data.RevokedAt)
	}
	if env.Data.ExpiresAt == nil || *env.Data.ExpiresAt != "2099-01-01T00:00:00Z" {
		t.Fatalf("expires_at = %v, want UTC RFC 3339 2099-01-01T00:00:00Z", env.Data.ExpiresAt)
	}
	if env.Data.GrantedAt != "2026-11-30T19:00:00Z" {
		t.Fatalf("granted_at = %q, want UTC RFC 3339 2026-11-30T19:00:00Z", env.Data.GrantedAt)
	}
}

var grantRoutes = []struct {
	method string
	path   string
	body   string
}{
	{http.MethodPut, grantPath, `{"reason":"活动赠送"}`},
	{http.MethodPost, revokePath, `{"reason":"误操作"}`},
}

func TestGrantRoutesFailClosedWithoutAuth(t *testing.T) {
	gin.SetMode(gin.TestMode)
	useCase := &fakeUseCase{grant: domain.Grant{UserID: 42}}
	router := newGrantRouter(useCase, AdminRouteConfig{})

	for _, route := range grantRoutes {
		rec := serveGrant(router, route.method, route.path, route.body)
		if rec.Code != http.StatusServiceUnavailable {
			t.Fatalf("%s %s status=%d want 503 body=%s", route.method, route.path, rec.Code, rec.Body.String())
		}
	}
	if useCase.calls != 0 {
		t.Fatalf("use case calls = %d, want 0 without auth middleware", useCase.calls)
	}
}

// 没有提供「已改密」闸门时不放行写接口：与鉴权中间件缺失时一样 fail-closed 返回 503，信封也相同。
func TestGrantRoutesFailClosedWithoutPasswordGate(t *testing.T) {
	gin.SetMode(gin.TestMode)
	useCase := &fakeUseCase{grant: domain.Grant{UserID: 42}}
	cfg := grantTestConfig()
	cfg.RequirePasswordChanged = nil
	router := newGrantRouter(useCase, cfg)

	for _, route := range grantRoutes {
		rec := serveGrant(router, route.method, route.path, route.body)
		if rec.Code != http.StatusServiceUnavailable {
			t.Fatalf("%s %s status=%d want 503 body=%s", route.method, route.path, rec.Code, rec.Body.String())
		}
		env := decodeGrantStatus(t, rec)
		if env.Code != http.StatusServiceUnavailable || env.Message != "admin api is not configured" || string(env.Data) != "null" {
			t.Fatalf("%s %s envelope = %+v, want code 503, the not-configured message and null data", route.method, route.path, env)
		}
	}
	if useCase.calls != 0 {
		t.Fatalf("use case calls = %d, want 0 without the password gate", useCase.calls)
	}
}

// 写接口的响应与读接口一致：成功、鉴权失败、被闸门拦下、未配置，每一种都带 Cache-Control: no-store。
func TestGrantRoutesSetNoStoreOnEveryResponse(t *testing.T) {
	gin.SetMode(gin.TestMode)
	pass := func(c *gin.Context) { c.Next() }
	abortWith := func(status int) gin.HandlerFunc {
		return func(c *gin.Context) {
			c.AbortWithStatusJSON(status, sharedhttp.Response[any]{Code: status, Message: "blocked", Data: nil})
		}
	}
	scenarios := []struct {
		name string
		cfg  AdminRouteConfig
		want int
	}{
		{name: "success", cfg: grantTestConfig(), want: http.StatusOK},
		{name: "unauthorized", cfg: AdminRouteConfig{AuthMiddleware: abortWith(http.StatusUnauthorized), RequirePasswordChanged: pass}, want: http.StatusUnauthorized},
		{name: "blocked by the password gate", cfg: AdminRouteConfig{AuthMiddleware: pass, RequirePasswordChanged: abortWith(http.StatusForbidden)}, want: http.StatusForbidden},
		{name: "not configured", cfg: AdminRouteConfig{}, want: http.StatusServiceUnavailable},
	}

	for _, scenario := range scenarios {
		t.Run(scenario.name, func(t *testing.T) {
			useCase := &fakeUseCase{grant: domain.Grant{UserID: 42}}
			router := newGrantRouter(useCase, scenario.cfg)

			for _, route := range grantRoutes {
				rec := serveGrant(router, route.method, route.path, route.body)
				if rec.Code != scenario.want {
					t.Fatalf("%s %s status=%d want %d body=%s", route.method, route.path, rec.Code, scenario.want, rec.Body.String())
				}
				assertGrantNoStore(t, rec)
			}
		})
	}
}

func TestGrantRoutesApplyPasswordGate(t *testing.T) {
	gin.SetMode(gin.TestMode)
	useCase := &fakeUseCase{grant: domain.Grant{UserID: 42}}
	cfg := grantTestConfig()
	cfg.RequirePasswordChanged = func(c *gin.Context) {
		c.AbortWithStatusJSON(http.StatusForbidden, sharedhttp.Response[any]{
			Code:    40301,
			Message: "must change password",
		})
	}
	router := newGrantRouter(useCase, cfg)

	for _, route := range grantRoutes {
		rec := serveGrant(router, route.method, route.path, route.body)
		if rec.Code != http.StatusForbidden {
			t.Fatalf("%s %s status=%d want 403 body=%s", route.method, route.path, rec.Code, rec.Body.String())
		}
	}
	if useCase.calls != 0 {
		t.Fatalf("use case calls = %d, want 0 behind the password gate", useCase.calls)
	}
}

func TestGrantRoutesUseEmptyActorWhenIdentityMissing(t *testing.T) {
	gin.SetMode(gin.TestMode)
	missing := []struct {
		name             string
		adminFromContext func(*gin.Context) (ports.Actor, bool)
	}{
		{name: "AdminFromContext is nil", adminFromContext: nil},
		{name: "AdminFromContext reports no identity", adminFromContext: func(*gin.Context) (ports.Actor, bool) { return ports.Actor{}, false }},
	}

	for _, tc := range missing {
		t.Run(tc.name, func(t *testing.T) {
			useCase := &fakeUseCase{grant: domain.Grant{UserID: 42}}
			cfg := grantTestConfig()
			cfg.AdminFromContext = tc.adminFromContext
			router := newGrantRouter(useCase, cfg)

			rec := serveGrant(router, http.MethodPut, grantPath, `{"reason":"活动赠送"}`)
			if rec.Code != http.StatusOK {
				t.Fatalf("status=%d want 200 body=%s", rec.Code, rec.Body.String())
			}
			if useCase.lastActor != (ports.Actor{}) {
				t.Fatalf("actor = %+v, want empty ports.Actor", useCase.lastActor)
			}
		})
	}
}
