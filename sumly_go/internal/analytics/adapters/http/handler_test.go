package analyticshttp

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"gitee.com/oryjk/sumly/sumly_go/internal/analytics/application"
	"gitee.com/oryjk/sumly/sumly_go/internal/analytics/domain"
	"gitee.com/oryjk/sumly/sumly_go/internal/analytics/ports"
	sharedhttpapi "gitee.com/oryjk/sumly/sumly_go/internal/shared/adapters/httpapi"
	sharedhttp "gitee.com/oryjk/sumly/sumly_go/internal/shared/http"
	"github.com/gin-gonic/gin"
)

type fakeRepo struct {
	events     []domain.Event
	insertErr  error
	summary    ports.SummaryCounts
	summaryErr error
	lastSince  time.Time
}

func (r *fakeRepo) Insert(_ context.Context, event domain.Event) error {
	if r.insertErr != nil {
		return r.insertErr
	}
	r.events = append(r.events, event)
	return nil
}

func (r *fakeRepo) SummarizeSince(_ context.Context, since time.Time) (ports.SummaryCounts, error) {
	r.lastSince = since
	if r.summaryErr != nil {
		return ports.SummaryCounts{}, r.summaryErr
	}
	return r.summary, nil
}

func TestHandlerTrackEvent(t *testing.T) {
	gin.SetMode(gin.TestMode)
	repo := &fakeRepo{}
	svc := application.NewService(repo, application.ServiceOptions{})
	h := NewHandler(svc)

	router := gin.New()
	h.RegisterPublicRoutes(router.Group("/api/v1/app"))

	// 1. Valid request with props
	payload := `{"install_id":"550E8400-E29B-41D4-A716-446655440000","event":"app_open","platform":"ios","app_version":"1.0.7","language":"zh-Hans","props":{"entry":"cold_start"}}`
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/v1/app/events", strings.NewReader(payload)))
	if rec.Code != http.StatusOK {
		t.Fatalf("status=%d body=%s", rec.Code, rec.Body.String())
	}
	const wantOK = `{"code":0,"message":"ok","data":{"accepted":true}}`
	if rec.Body.String() != wantOK {
		t.Fatalf("body=%s want=%s", rec.Body.String(), wantOK)
	}
	if len(repo.events) != 1 || repo.events[0].InstallID != "550e8400-e29b-41d4-a716-446655440000" {
		t.Fatalf("unexpected persisted events: %+v", repo.events)
	}

	// 2. Valid minimal request without optional fields
	minimal := `{"install_id":"550e8400-e29b-41d4-a716-446655440001","event":"share_card_tapped","platform":"mini"}`
	rec = httptest.NewRecorder()
	router.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/v1/app/events", strings.NewReader(minimal)))
	if rec.Code != http.StatusOK {
		t.Fatalf("minimal status=%d body=%s", rec.Code, rec.Body.String())
	}

	// 2b. Valid paywall funnel events
	for _, evName := range []string{
		"paywall_impression",
		"paywall_plan_select",
		"paywall_purchase_start",
		"paywall_purchase_success",
		"paywall_dismiss",
	} {
		pwPayload := `{"install_id":"550e8400-e29b-41d4-a716-446655440002","event":"` + evName + `","platform":"ios","app_version":"1.0.9","props":{"source":"onboarding","plan":"annual"}}`
		rec = httptest.NewRecorder()
		router.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/v1/app/events", strings.NewReader(pwPayload)))
		if rec.Code != http.StatusOK {
			t.Fatalf("paywall event %s status=%d body=%s", evName, rec.Code, rec.Body.String())
		}
	}

	// 3. Body exceeding 4 KiB -> 413
	oversized := `{"install_id":"550e8400-e29b-41d4-a716-446655440001","event":"app_open","platform":"ios","props":{"a":"` + strings.Repeat("x", maxEventRequestBodyBytes) + `"}}`
	rec = httptest.NewRecorder()
	router.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/v1/app/events", strings.NewReader(oversized)))
	if rec.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("oversized status=%d want 413 body=%s", rec.Code, rec.Body.String())
	}

	// 4. Validation failures -> 422
	badPayloads := []struct {
		name string
		body string
	}{
		{name: "empty", body: ""},
		{name: "malformed json", body: "{not json"},
		{name: "non-string prop value", body: `{"install_id":"550e8400-e29b-41d4-a716-446655440001","event":"app_open","platform":"ios","props":{"amount":100}}`},
		{name: "unknown event", body: `{"install_id":"550e8400-e29b-41d4-a716-446655440001","event":"custom_event","platform":"ios"}`},
		{name: "unknown platform", body: `{"install_id":"550e8400-e29b-41d4-a716-446655440001","event":"app_open","platform":"desktop"}`},
		{name: "invalid uuid", body: `{"install_id":"not-a-uuid","event":"app_open","platform":"ios"}`},
		{name: "invalid prop key", body: `{"install_id":"550e8400-e29b-41d4-a716-446655440001","event":"app_open","platform":"ios","props":{"Bad-Key":"1"}}`},
	}
	for _, tc := range badPayloads {
		t.Run(tc.name, func(t *testing.T) {
			w := httptest.NewRecorder()
			router.ServeHTTP(w, httptest.NewRequest(http.MethodPost, "/api/v1/app/events", strings.NewReader(tc.body)))
			if w.Code != http.StatusUnprocessableEntity {
				t.Fatalf("status=%d want 422 body=%s", w.Code, w.Body.String())
			}
		})
	}

	// 5. Internal repo failure -> 500 without leaking raw db error
	repo.insertErr = errors.New("secret postgres error detail")
	rec = httptest.NewRecorder()
	router.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/v1/app/events", strings.NewReader(minimal)))
	if rec.Code != http.StatusInternalServerError || strings.Contains(rec.Body.String(), "secret postgres") {
		t.Fatalf("internal error status=%d body=%s", rec.Code, rec.Body.String())
	}
}

func TestHandlerGetSummaryAndAdminAuth(t *testing.T) {
	gin.SetMode(gin.TestMode)
	fixedNow := time.Date(2026, 12, 4, 12, 0, 0, 0, time.UTC)
	repo := &fakeRepo{
		summary: ports.SummaryCounts{
			TotalEvents:    12,
			UniqueInstalls: 5,
			ByEvent: []domain.EventSummaryItem{
				{Event: domain.EventAppOpen, Count: 8, UniqueInstalls: 5},
				{Event: domain.EventAlertEnabled, Count: 4, UniqueInstalls: 2},
			},
		},
	}
	svc := application.NewService(repo, application.ServiceOptions{
		Now: func() time.Time { return fixedNow },
	})
	h := NewHandler(svc)

	// Fail-closed when AuthMiddleware is nil
	unconfigured := gin.New()
	h.RegisterAdminRoutes(unconfigured.Group("/api/v1/admin"), AdminRouteConfig{})
	rec := httptest.NewRecorder()
	unconfigured.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/v1/admin/analytics/summary", nil))
	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("fail-closed status=%d want 503 body=%s", rec.Code, rec.Body.String())
	}

	// Fail-closed when RequirePasswordChanged is nil
	noPwGate := gin.New()
	h.RegisterAdminRoutes(noPwGate.Group("/api/v1/admin"), AdminRouteConfig{
		AuthMiddleware:         func(c *gin.Context) { c.Next() },
		RequirePasswordChanged: nil,
	})
	rec = httptest.NewRecorder()
	noPwGate.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/v1/admin/analytics/summary", nil))
	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("fail-closed without password gate status=%d want 503 body=%s", rec.Code, rec.Body.String())
	}

	// Protected with auth + password-change gate
	authMW := func(c *gin.Context) {
		switch c.GetHeader("Authorization") {
		case "Bearer ready":
			c.Set("must_change", false)
			c.Next()
		case "Bearer initial":
			c.Set("must_change", true)
			c.Next()
		default:
			c.AbortWithStatusJSON(http.StatusUnauthorized, sharedhttp.Response[any]{
				Code:    http.StatusUnauthorized,
				Message: "unauthorized",
			})
		}
	}
	pwGate := func(c *gin.Context) {
		if mustChange, _ := c.Get("must_change"); mustChange == true {
			c.AbortWithStatusJSON(http.StatusForbidden, sharedhttp.Response[any]{
				Code:    40301,
				Message: "must change password",
			})
			return
		}
		c.Next()
	}

	router := gin.New()
	h.RegisterAdminRoutes(router.Group("/api/v1/admin"), AdminRouteConfig{
		AuthMiddleware:         authMW,
		RequirePasswordChanged: pwGate,
	})

	// Unauthenticated -> 401
	rec = httptest.NewRecorder()
	router.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/v1/admin/analytics/summary", nil))
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("unauth status=%d want 401", rec.Code)
	}

	// MustChangePassword -> 403
	req := httptest.NewRequest(http.MethodGet, "/api/v1/admin/analytics/summary", nil)
	req.Header.Set("Authorization", "Bearer initial")
	rec = httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusForbidden || !strings.Contains(rec.Body.String(), "40301") {
		t.Fatalf("password gate status=%d body=%s", rec.Code, rec.Body.String())
	}

	// Ready admin with default days=7
	req = httptest.NewRequest(http.MethodGet, "/api/v1/admin/analytics/summary", nil)
	req.Header.Set("Authorization", "Bearer ready")
	rec = httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || rec.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("summary status=%d cache=%q body=%s", rec.Code, rec.Header().Get("Cache-Control"), rec.Body.String())
	}
	var resp struct {
		Code    int             `json:"code"`
		Message string          `json:"message"`
		Data    summaryResponse `json:"data"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
		t.Fatalf("unmarshal response: %v", err)
	}
	if resp.Code != 0 || resp.Message != "ok" || resp.Data.Days != 7 || resp.Data.TotalEvents != 12 || resp.Data.UniqueInstalls != 5 || len(resp.Data.ByEvent) != 2 {
		t.Fatalf("unexpected summary response: %+v", resp)
	}
	if resp.Data.ByEvent[0].Event != "app_open" || resp.Data.ByEvent[0].Count != 8 || resp.Data.ByEvent[0].UniqueInstalls != 5 {
		t.Fatalf("unexpected first by_event item: %+v", resp.Data.ByEvent[0])
	}

	// Days clamped: 0 -> 1, 999 -> 90
	for _, tc := range []struct {
		query string
		want  int
	}{
		{"?days=0", 1},
		{"?days=-5", 1},
		{"?days=30", 30},
		{"?days=999", 90},
	} {
		req = httptest.NewRequest(http.MethodGet, "/api/v1/admin/analytics/summary"+tc.query, nil)
		req.Header.Set("Authorization", "Bearer ready")
		rec = httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("%s status=%d body=%s", tc.query, rec.Code, rec.Body.String())
		}
		var out struct {
			Data summaryResponse `json:"data"`
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &out); err != nil {
			t.Fatal(err)
		}
		if out.Data.Days != tc.want {
			t.Fatalf("%s days=%d want=%d", tc.query, out.Data.Days, tc.want)
		}
	}

	// Non-integer days -> 422
	req = httptest.NewRequest(http.MethodGet, "/api/v1/admin/analytics/summary?days=abc", nil)
	req.Header.Set("Authorization", "Bearer ready")
	rec = httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusUnprocessableEntity {
		t.Fatalf("bad days status=%d want 422 body=%s", rec.Code, rec.Body.String())
	}

	// Empty by_event encodes as [] rather than null
	repo.summary = ports.SummaryCounts{}
	req = httptest.NewRequest(http.MethodGet, "/api/v1/admin/analytics/summary?days=7", nil)
	req.Header.Set("Authorization", "Bearer ready")
	rec = httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"by_event":[]`) {
		t.Fatalf("empty summary status=%d body=%s", rec.Code, rec.Body.String())
	}
}

func TestHandlerTrackEventRateLimit(t *testing.T) {
	gin.SetMode(gin.TestMode)
	repo := &fakeRepo{}
	svc := application.NewService(repo, application.ServiceOptions{})
	now := time.Date(2026, 12, 19, 10, 0, 0, 0, time.UTC)
	h := NewHandlerWithOptions(svc, HandlerOptions{
		EventRateLimiter: sharedhttpapi.NewRateLimiter(sharedhttpapi.RateLimitOptions{
			Limit:  2,
			Window: time.Minute,
			Now:    func() time.Time { return now },
		}),
	})

	router := gin.New()
	h.RegisterPublicRoutes(router.Group("/api/v1/app"))

	const body = `{"install_id":"550e8400-e29b-41d4-a716-446655440001","event":"app_open","platform":"ios"}`
	for i := 0; i < 2; i++ {
		req := httptest.NewRequest(http.MethodPost, "/api/v1/app/events", strings.NewReader(body))
		req.RemoteAddr = "198.51.100.22:9999"
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		if rec.Code != http.StatusOK {
			t.Fatalf("req %d status=%d want 200 body=%s", i+1, rec.Code, rec.Body.String())
		}
	}

	req := httptest.NewRequest(http.MethodPost, "/api/v1/app/events", strings.NewReader(body))
	req.RemoteAddr = "198.51.100.22:9999"
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusTooManyRequests {
		t.Fatalf("3rd req status=%d want 429 body=%s", rec.Code, rec.Body.String())
	}
	if rec.Header().Get("Retry-After") == "" {
		t.Fatal("expected Retry-After header on 429")
	}
	if !strings.Contains(rec.Body.String(), `"code":429`) || !strings.Contains(rec.Body.String(), `"too many requests"`) {
		t.Fatalf("unexpected 429 body: %s", rec.Body.String())
	}
}
