package bootstrap

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	analyticshttp "gitee.com/oryjk/sumly/sumly_go/internal/analytics/adapters/http"
	analyticsapp "gitee.com/oryjk/sumly/sumly_go/internal/analytics/application"
	analyticsdomain "gitee.com/oryjk/sumly/sumly_go/internal/analytics/domain"
	appconfighttp "gitee.com/oryjk/sumly/sumly_go/internal/appconfig/adapters/http"
	appconfigapp "gitee.com/oryjk/sumly/sumly_go/internal/appconfig/application"
	appconfigdomain "gitee.com/oryjk/sumly/sumly_go/internal/appconfig/domain"
	authhttp "gitee.com/oryjk/sumly/sumly_go/internal/auth/adapters/http"
	"gitee.com/oryjk/sumly/sumly_go/internal/auth/adapters/jwt"
	authapplication "gitee.com/oryjk/sumly/sumly_go/internal/auth/application"
	feedbackhttp "gitee.com/oryjk/sumly/sumly_go/internal/feedback/adapters/http"
	feedbackapp "gitee.com/oryjk/sumly/sumly_go/internal/feedback/application"
	feedbackdomain "gitee.com/oryjk/sumly/sumly_go/internal/feedback/domain"
	feedbackports "gitee.com/oryjk/sumly/sumly_go/internal/feedback/ports"
	holdingshttp "gitee.com/oryjk/sumly/sumly_go/internal/holdings/adapters/http"
	holdingsdomain "gitee.com/oryjk/sumly/sumly_go/internal/holdings/domain"
	macrohttp "gitee.com/oryjk/sumly/sumly_go/internal/macro/adapters/http"
	macrodomain "gitee.com/oryjk/sumly/sumly_go/internal/macro/domain"
	membershiphttp "gitee.com/oryjk/sumly/sumly_go/internal/membership/adapters/http"
	membershipapplication "gitee.com/oryjk/sumly/sumly_go/internal/membership/application"
	membershipdomain "gitee.com/oryjk/sumly/sumly_go/internal/membership/domain"
	membershipports "gitee.com/oryjk/sumly/sumly_go/internal/membership/ports"
	minireviewhttp "gitee.com/oryjk/sumly/sumly_go/internal/minireview/adapters/http"
	minireviewapplication "gitee.com/oryjk/sumly/sumly_go/internal/minireview/application"
	minireviewdomain "gitee.com/oryjk/sumly/sumly_go/internal/minireview/domain"
	sharedauth "gitee.com/oryjk/sumly/sumly_go/internal/shared/auth"
	sharederror "gitee.com/oryjk/sumly/sumly_go/internal/shared/domain"
	userhttp "gitee.com/oryjk/sumly/sumly_go/internal/user/adapters/http"
	userapplication "gitee.com/oryjk/sumly/sumly_go/internal/user/application"
	userdomain "gitee.com/oryjk/sumly/sumly_go/internal/user/domain"
	userports "gitee.com/oryjk/sumly/sumly_go/internal/user/ports"
	"github.com/gin-gonic/gin"
)

const routerTestSecret = "01234567890123456789012345678901"

func TestHealthRoute(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router := NewRouter(Dependencies{})
	request := httptest.NewRequest(http.MethodGet, "/health", nil)
	response := httptest.NewRecorder()

	router.ServeHTTP(response, request)

	if response.Code != http.StatusOK {
		t.Fatalf("expected status %d, got %d", http.StatusOK, response.Code)
	}
	const expected = `{"code":0,"message":"ok","data":{"status":"ok"}}`
	if response.Body.String() != expected {
		t.Fatalf("expected body %s, got %s", expected, response.Body.String())
	}
}

func TestWechatLoginRouteIsPublicAndVersioned(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router := NewRouter(Dependencies{UserAuth: authhttp.NewHandler(routerWechatLogin{}, nil)})

	unauthorized := httptest.NewRecorder()
	router.ServeHTTP(unauthorized, httptest.NewRequest(http.MethodPost, "/api/v1/app/auth/wechat/login", nil))
	if unauthorized.Code != http.StatusUnprocessableEntity {
		t.Fatalf("expected validation status %d, got %d", http.StatusUnprocessableEntity, unauthorized.Code)
	}

	unversioned := httptest.NewRecorder()
	router.ServeHTTP(unversioned, httptest.NewRequest(http.MethodPost, "/api/app/auth/wechat/login", nil))
	if unversioned.Code != http.StatusNotFound {
		t.Fatalf("unversioned route status=%d", unversioned.Code)
	}
}

func TestAppUserRoutesAreProtected(t *testing.T) {
	gin.SetMode(gin.TestMode)
	tokens, err := jwt.NewService(routerTestSecret, time.Hour)
	if err != nil {
		t.Fatalf("create JWT service: %v", err)
	}
	middleware := authhttp.NewMiddleware(tokens)
	router := NewRouter(Dependencies{
		AuthMiddleware: &middleware,
		AppUsers:       userhttp.NewAppHandler(routerAppUsers{}),
	})

	unauthorized := httptest.NewRecorder()
	router.ServeHTTP(unauthorized, httptest.NewRequest(http.MethodGet, "/api/v1/app/users/me", nil))
	if unauthorized.Code != http.StatusUnauthorized {
		t.Fatalf("unauthorized status=%d body=%s", unauthorized.Code, unauthorized.Body.String())
	}

	token, err := tokens.IssueUser(context.Background(), 42)
	if err != nil {
		t.Fatalf("issue token: %v", err)
	}
	request := httptest.NewRequest(http.MethodGet, "/api/v1/app/users/me", nil)
	request.Header.Set("Authorization", "Bearer "+token)
	response := httptest.NewRecorder()
	router.ServeHTTP(response, request)
	if response.Code != http.StatusOK {
		t.Fatalf("authorized status=%d body=%s", response.Code, response.Body.String())
	}
}

func TestAppUserRoutesRejectFrozenUsers(t *testing.T) {
	gin.SetMode(gin.TestMode)
	tokens, err := jwt.NewService(routerTestSecret, time.Hour)
	if err != nil {
		t.Fatalf("create JWT service: %v", err)
	}
	middleware := authhttp.NewMiddleware(tokens)
	router := NewRouter(Dependencies{
		AuthMiddleware: &middleware,
		ActiveUsers:    routerActiveUsers{err: sharederror.ErrUnauthorized},
		AppUsers:       userhttp.NewAppHandler(routerAppUsers{}),
	})
	token, err := tokens.IssueUser(context.Background(), 42)
	if err != nil {
		t.Fatalf("issue token: %v", err)
	}

	request := httptest.NewRequest(http.MethodGet, "/api/v1/app/users/me", nil)
	request.Header.Set("Authorization", "Bearer "+token)
	response := httptest.NewRecorder()
	router.ServeHTTP(response, request)
	if response.Code != http.StatusUnauthorized {
		t.Fatalf("frozen user status=%d body=%s", response.Code, response.Body.String())
	}
}

func TestLocalH5PreflightIsAllowed(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router := NewRouter(Dependencies{})
	request := httptest.NewRequest(http.MethodOptions, "/api/v1/app/auth/wechat/login", nil)
	request.Header.Set("Origin", "http://localhost:5173")
	request.Header.Set("Access-Control-Request-Method", http.MethodPost)
	request.Header.Set("Access-Control-Request-Headers", "authorization,content-type")
	response := httptest.NewRecorder()

	router.ServeHTTP(response, request)

	if response.Code != http.StatusNoContent {
		t.Fatalf("expected preflight status %d, got %d", http.StatusNoContent, response.Code)
	}
	if response.Header().Get("Access-Control-Allow-Origin") != "http://localhost:5173" {
		t.Fatalf("unexpected allow origin %q", response.Header().Get("Access-Control-Allow-Origin"))
	}
}

func TestSwaggerRoutesServeEmbeddedOpenAPI(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router := NewRouter(Dependencies{})

	redirect := httptest.NewRecorder()
	router.ServeHTTP(redirect, httptest.NewRequest(http.MethodGet, "/api/docs", nil))
	if redirect.Code < 300 || redirect.Code >= 400 || redirect.Header().Get("Location") != "/api/docs/" {
		t.Fatalf("docs redirect status=%d location=%q", redirect.Code, redirect.Header().Get("Location"))
	}

	for _, test := range []struct {
		path        string
		contentType string
		contains    string
	}{
		{path: "/api/docs/", contentType: "text/html", contains: "Swagger UI"},
		{path: "/api/docs/openapi.yaml", contentType: "application/yaml", contains: "openapi: 3.0.3"},
		{path: "/api/docs/swagger-ui.css", contentType: "text/css"},
	} {
		response := httptest.NewRecorder()
		router.ServeHTTP(response, httptest.NewRequest(http.MethodGet, test.path, nil))
		if response.Code != http.StatusOK || !strings.Contains(response.Header().Get("Content-Type"), test.contentType) {
			t.Fatalf("GET %s status=%d content-type=%q", test.path, response.Code, response.Header().Get("Content-Type"))
		}
		if test.contains != "" && !strings.Contains(response.Body.String(), test.contains) {
			t.Fatalf("GET %s body does not contain %q", test.path, test.contains)
		}
	}
}

type routerWechatLogin struct{}

func (routerWechatLogin) Execute(context.Context, string) (authapplication.WechatLoginResult, error) {
	return authapplication.WechatLoginResult{}, nil
}

type routerAppUsers struct{}

func (routerAppUsers) GetMe(context.Context, sharedauth.Actor) (userdomain.User, error) {
	return userdomain.User{}, nil
}

func (routerAppUsers) UpdateMe(context.Context, sharedauth.Actor, userapplication.UpdateMeCommand) (userdomain.User, error) {
	return userdomain.User{}, nil
}

type routerActiveUsers struct {
	err error
}

func (r routerActiveUsers) EnsureActive(context.Context, int64) error {
	return r.err
}

func TestDevLoginRouteRegisteredOnlyWhenEnabled(t *testing.T) {
	gin.SetMode(gin.TestMode)
	enabled := NewRouter(Dependencies{UserAuth: authhttp.NewHandler(routerWechatLogin{}, routerDevLogin{})})
	enabledResp := httptest.NewRecorder()
	enabled.ServeHTTP(enabledResp, httptest.NewRequest(http.MethodPost, "/api/v1/app/auth/dev/login", nil))
	if enabledResp.Code != http.StatusUnprocessableEntity {
		t.Fatalf("expected dev login route to exist with validation status %d, got %d", http.StatusUnprocessableEntity, enabledResp.Code)
	}

	disabled := NewRouter(Dependencies{UserAuth: authhttp.NewHandler(routerWechatLogin{}, nil)})
	disabledResp := httptest.NewRecorder()
	disabled.ServeHTTP(disabledResp, httptest.NewRequest(http.MethodPost, "/api/v1/app/auth/dev/login", nil))
	if disabledResp.Code != http.StatusNotFound {
		t.Fatalf("expected dev login route to be absent (404), got %d", disabledResp.Code)
	}
}

type routerDevLogin struct{}

func (routerDevLogin) Execute(context.Context, string) (authapplication.DevLoginResult, error) {
	return authapplication.DevLoginResult{}, nil
}

func TestHoldingsRoutesRequireJWTAndActiveUser(t *testing.T) {
	gin.SetMode(gin.TestMode)
	tokens, err := jwt.NewService(routerTestSecret, time.Hour)
	if err != nil {
		t.Fatal(err)
	}
	middleware := authhttp.NewMiddleware(tokens)
	token, err := tokens.IssueUser(context.Background(), 42)
	if err != nil {
		t.Fatal(err)
	}
	for _, frozen := range []bool{false, true} {
		checker := routerActiveUsers{}
		if frozen {
			checker.err = sharederror.ErrUnauthorized
		}
		router := NewRouter(Dependencies{AuthMiddleware: &middleware, ActiveUsers: checker, Holdings: holdingshttp.NewHandler(routerHoldings{})})
		for _, method := range []string{http.MethodGet, http.MethodPut} {
			for _, authorized := range []bool{false, true} {
				req := httptest.NewRequest(method, "/api/v1/app/holdings", strings.NewReader(`{"expectedRevision":0,"document":{"schemaVersion":1,"books":["默认账本"],"records":[]}}`))
				if authorized {
					req.Header.Set("Authorization", "Bearer "+token)
				}
				out := httptest.NewRecorder()
				router.ServeHTTP(out, req)
				want := 200
				if !authorized || frozen {
					want = 401
				}
				if out.Code != want {
					t.Fatalf("%s authorized=%v frozen=%v status=%d", method, authorized, frozen, out.Code)
				}
			}
		}
	}
}

type routerHoldings struct{}

func (routerHoldings) Get(_ context.Context, a sharedauth.Actor) (holdingsdomain.Snapshot, error) {
	if a.ID != 42 {
		return holdingsdomain.Snapshot{}, sharederror.ErrUnauthorized
	}
	return holdingsdomain.Snapshot{Document: holdingsdomain.EmptyDocument()}, nil
}
func (routerHoldings) Put(ctx context.Context, a sharedauth.Actor, _ int64, _ holdingsdomain.Document) (holdingsdomain.Snapshot, error) {
	return routerHoldings{}.Get(ctx, a)
}

func TestMacroRoutesArePublicAndVersioned(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router := NewRouter(Dependencies{Macro: macrohttp.NewHandler(routerMacroQuery{})})
	for _, path := range []string{
		"/api/v1/app/macro/temperature",
		"/api/v1/app/macro/temperature/history",
		"/api/v1/app/macro/treasury",
		"/api/v1/app/macro/indicators",
		"/api/v1/app/macro/indicators/DFII10",
		"/api/v1/app/macro/cot/gold",
		"/api/v1/app/macro/sync/status",
	} {
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, path, nil))
		if rec.Code != http.StatusOK {
			t.Fatalf("GET %s status=%d body=%s", path, rec.Code, rec.Body.String())
		}
	}
}

type routerMacroQuery struct{}

func (routerMacroQuery) GetTemperature(context.Context) (macrodomain.TemperatureSnapshot, error) {
	return macrodomain.EmptyTemperatureSnapshot(), nil
}
func (routerMacroQuery) GetTemperatureHistory(context.Context, string) (macrodomain.Range, []macrodomain.TemperatureDailyPoint, error) {
	return macrodomain.Range3Y, []macrodomain.TemperatureDailyPoint{}, nil
}
func (routerMacroQuery) GetTreasuryDashboard(context.Context, string) (macrodomain.TreasuryDashboard, error) {
	return macrodomain.TreasuryDashboard{}, nil
}
func (routerMacroQuery) ListIndicators(context.Context, string, string) ([]macrodomain.SectionWithIndicators, error) {
	return []macrodomain.SectionWithIndicators{}, nil
}
func (routerMacroQuery) GetIndicatorDetail(context.Context, string, string) (macrodomain.IndicatorDetail, error) {
	return macrodomain.IndicatorDetail{Range: macrodomain.Range5Y, SyncStatus: "pending"}, nil
}
func (routerMacroQuery) GetGoldCot(context.Context, string) (macrodomain.CotDashboard, error) {
	return macrodomain.CotDashboard{SeriesID: macrodomain.SeriesGoldCOT, Range: macrodomain.Range3Y}, nil
}
func (routerMacroQuery) GetSyncStatus(context.Context) (macrodomain.SyncStatusOverview, error) {
	return macrodomain.SyncStatusOverview{}, nil
}
func (routerMacroQuery) GetStrategyBrief(_ context.Context, officialAccountName string) (macrodomain.StrategyBrief, error) {
	return macrodomain.BuildStrategyBrief(macrodomain.StrategyBriefInput{
		Snapshot:            macrodomain.EmptyTemperatureSnapshot(),
		OfficialAccountName: officialAccountName,
	}), nil
}

func TestMacroInternalStrategyBriefRouteAuth(t *testing.T) {
	gin.SetMode(gin.TestMode)

	// Unconfigured token -> 404 even if caller sends a header
	unconfigured := NewRouter(Dependencies{Macro: macrohttp.NewHandler(routerMacroQuery{})})
	req := httptest.NewRequest(http.MethodGet, "/api/v1/internal/macro/strategy-brief", nil)
	req.Header.Set("X-Macro-Internal-Token", "anything")
	rec := httptest.NewRecorder()
	unconfigured.ServeHTTP(rec, req)
	if rec.Code != http.StatusNotFound {
		t.Fatalf("expected 404 when internal token is unconfigured, got %d body=%s", rec.Code, rec.Body.String())
	}

	// Configured token -> rejects missing/wrong token with 401, accepts exact token with 200
	configured := NewRouter(Dependencies{
		Macro: macrohttp.NewHandlerWithOptions(routerMacroQuery{}, macrohttp.HandlerOptions{
			OfficialAccountName: "测试宏观号",
			InternalToken:       "macro-secret-123",
		}),
	})

	for _, tc := range []struct {
		name   string
		header string
		value  string
		want   int
	}{
		{name: "missing auth", want: http.StatusUnauthorized},
		{name: "wrong custom header", header: "X-Macro-Internal-Token", value: "wrong", want: http.StatusUnauthorized},
		{name: "wrong bearer", header: "Authorization", value: "Bearer wrong", want: http.StatusUnauthorized},
		{name: "valid custom header", header: "X-Macro-Internal-Token", value: "macro-secret-123", want: http.StatusOK},
		{name: "valid bearer", header: "Authorization", value: "Bearer macro-secret-123", want: http.StatusOK},
	} {
		t.Run(tc.name, func(t *testing.T) {
			r := httptest.NewRequest(http.MethodGet, "/api/v1/internal/macro/strategy-brief", nil)
			if tc.header != "" {
				r.Header.Set(tc.header, tc.value)
			}
			w := httptest.NewRecorder()
			configured.ServeHTTP(w, r)
			if w.Code != tc.want {
				t.Fatalf("status=%d want=%d body=%s", w.Code, tc.want, w.Body.String())
			}
		})
	}
}

type routerAppConfigUseCase struct{}

func (routerAppConfigUseCase) GetPublicConfig(context.Context) (appconfigdomain.PublicAppConfig, error) {
	return appconfigdomain.PublicAppConfig{
		MembershipPaywall: appconfigdomain.DefaultMembershipPaywallConfig(),
		UpdatedAt:         time.Date(2026, 11, 22, 10, 35, 0, 0, time.UTC),
	}, nil
}
func (routerAppConfigUseCase) ListConfigs(context.Context) ([]appconfigdomain.ConfigEntry, error) {
	return []appconfigdomain.ConfigEntry{}, nil
}
func (routerAppConfigUseCase) UpdateConfig(_ context.Context, cmd appconfigapp.UpdateConfigCommand) (appconfigdomain.ConfigEntry, error) {
	return appconfigdomain.ConfigEntry{Key: cmd.Key, ValueJSON: cmd.ValueJSON, UpdatedAt: time.Now().UTC()}, nil
}
func (routerAppConfigUseCase) ListAuditLogs(context.Context, int) ([]appconfigdomain.AuditLog, error) {
	return []appconfigdomain.AuditLog{}, nil
}

func TestAppConfigPublicAdminCORSAndStaticRoutes(t *testing.T) {
	gin.SetMode(gin.TestMode)
	staticDir := t.TempDir()
	if err := os.WriteFile(filepath.Join(staticDir, "index.html"), []byte("<html>ADMIN_INDEX</html>"), 0o644); err != nil {
		t.Fatal(err)
	}

	router := NewRouter(Dependencies{
		AppConfig: appconfighttp.NewHandler(routerAppConfigUseCase{}, appconfighttp.HandlerOptions{
			AdminToken: "admin-router-token",
		}),
		AdminStaticDir: staticDir,
	})

	// Public endpoint works without auth and sets no-store
	pubRec := httptest.NewRecorder()
	router.ServeHTTP(pubRec, httptest.NewRequest(http.MethodGet, "/api/v1/app/config", nil))
	if pubRec.Code != http.StatusOK || pubRec.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("GET /api/v1/app/config status=%d cache=%q body=%s", pubRec.Code, pubRec.Header().Get("Cache-Control"), pubRec.Body.String())
	}

	// Admin CORS preflight from https://oryjk.cn is NOT swallowed by localDevelopmentCORS
	optReq := httptest.NewRequest(http.MethodOptions, "/api/v1/admin/configs/membership_paywall", nil)
	optReq.Header.Set("Origin", "https://oryjk.cn")
	optReq.Header.Set("Access-Control-Request-Method", http.MethodPut)
	optReq.Header.Set("Access-Control-Request-Headers", "Authorization,X-Admin-Token,Content-Type")
	optRec := httptest.NewRecorder()
	router.ServeHTTP(optRec, optReq)
	if optRec.Code != http.StatusNoContent || optRec.Header().Get("Access-Control-Allow-Origin") != "https://oryjk.cn" {
		t.Fatalf("admin preflight status=%d allow-origin=%q", optRec.Code, optRec.Header().Get("Access-Control-Allow-Origin"))
	}

	// Admin verify rejects wrong token and accepts valid token
	badRec := httptest.NewRecorder()
	router.ServeHTTP(badRec, httptest.NewRequest(http.MethodGet, "/api/v1/admin/auth/verify", nil))
	if badRec.Code != http.StatusUnauthorized {
		t.Fatalf("unauth verify status=%d want 401", badRec.Code)
	}

	okReq := httptest.NewRequest(http.MethodGet, "/api/v1/admin/auth/verify", nil)
	okReq.Header.Set("Authorization", "Bearer admin-router-token")
	okRec := httptest.NewRecorder()
	router.ServeHTTP(okRec, okReq)
	if okRec.Code != http.StatusOK || !strings.Contains(okRec.Body.String(), `"valid":true`) || !strings.Contains(okRec.Body.String(), `"username":"token-admin"`) || !strings.Contains(okRec.Body.String(), `"must_change_password":false`) {
		t.Fatalf("auth verify status=%d body=%s", okRec.Code, okRec.Body.String())
	}

	// Static SPA mounted on /admin
	spaRec := httptest.NewRecorder()
	router.ServeHTTP(spaRec, httptest.NewRequest(http.MethodGet, "/admin", nil))
	if spaRec.Code != http.StatusOK || !strings.Contains(spaRec.Body.String(), "ADMIN_INDEX") {
		t.Fatalf("GET /admin status=%d body=%s", spaRec.Code, spaRec.Body.String())
	}
}

type routerFeedbackUseCase struct {
	lastUserID    *int64
	lastUpdatedBy string
}

func (r *routerFeedbackUseCase) UploadAttachment(context.Context, []byte) (feedbackdomain.UploadedAttachment, error) {
	return feedbackdomain.UploadedAttachment{}, feedbackdomain.ErrStorageNotConfigured
}
func (r *routerFeedbackUseCase) GetAttachment(context.Context, string, string) (feedbackports.ObjectStream, error) {
	return feedbackports.ObjectStream{}, sharederror.ErrNotFound
}
func (r *routerFeedbackUseCase) SubmitFeedback(_ context.Context, cmd feedbackapp.SubmitFeedbackCommand) (feedbackdomain.Feedback, error) {
	r.lastUserID = cmd.UserID
	return feedbackdomain.Feedback{
		ID:         1,
		UserID:     cmd.UserID,
		DeviceHash: cmd.DeviceHash,
		Category:   feedbackdomain.Category(cmd.Category),
		Content:    cmd.Content,
		Status:     feedbackdomain.StatusNew,
		AdminNote:  "HIDDEN_ADMIN_NOTE",
		CreatedAt:  time.Date(2026, 11, 23, 12, 0, 0, 0, time.UTC),
		UpdatedAt:  time.Date(2026, 11, 23, 12, 0, 0, 0, time.UTC),
	}, nil
}
func (r *routerFeedbackUseCase) ListMine(_ context.Context, userID *int64, _ string, _ int) ([]feedbackdomain.Feedback, error) {
	r.lastUserID = userID
	return []feedbackdomain.Feedback{}, nil
}
func (r *routerFeedbackUseCase) ListAdmin(context.Context, feedbackapp.AdminListQuery) (feedbackports.AdminListResult, error) {
	return feedbackports.AdminListResult{
		Items:  []feedbackdomain.Feedback{},
		Total:  0,
		Counts: feedbackdomain.StatusCounts{},
	}, nil
}
func (r *routerFeedbackUseCase) UpdateAdmin(_ context.Context, id int64, cmd feedbackapp.AdminUpdateCommand) (feedbackdomain.Feedback, error) {
	r.lastUpdatedBy = cmd.UpdatedBy
	return feedbackdomain.Feedback{
		ID:        id,
		Status:    feedbackdomain.StatusResolved,
		UpdatedBy: cmd.UpdatedBy,
		CreatedAt: time.Date(2026, 11, 23, 12, 0, 0, 0, time.UTC),
		UpdatedAt: time.Date(2026, 11, 23, 12, 0, 0, 0, time.UTC),
	}, nil
}

type routerAdminAuth struct {
	mustChangeByToken map[string]appconfigdomain.AdminIdentity
}

func (r routerAdminAuth) Login(context.Context, string, string) (appconfigdomain.AdminLoginResult, error) {
	return appconfigdomain.AdminLoginResult{}, sharederror.ErrUnauthorized
}
func (r routerAdminAuth) Authenticate(_ context.Context, rawToken string) (appconfigdomain.AdminIdentity, error) {
	if id, ok := r.mustChangeByToken[rawToken]; ok {
		return id, nil
	}
	return appconfigdomain.AdminIdentity{}, sharederror.ErrUnauthorized
}
func (r routerAdminAuth) Logout(context.Context, appconfigdomain.AdminIdentity) error { return nil }
func (r routerAdminAuth) ChangePassword(context.Context, appconfigdomain.AdminIdentity, string, string) (appconfigdomain.ChangePasswordResult, error) {
	return appconfigdomain.ChangePasswordResult{}, nil
}

func TestFeedbackRoutesWiringAuthAndPasswordGate(t *testing.T) {
	gin.SetMode(gin.TestMode)
	tokens, err := jwt.NewService(routerTestSecret, time.Hour)
	if err != nil {
		t.Fatal(err)
	}
	authMW := authhttp.NewMiddleware(tokens)
	userJWT, err := tokens.IssueUser(context.Background(), 77)
	if err != nil {
		t.Fatal(err)
	}

	fbUC := &routerFeedbackUseCase{}
	adminAuth := routerAdminAuth{
		mustChangeByToken: map[string]appconfigdomain.AdminIdentity{
			"initial-admin-token": {UserID: 1, Username: "admin", MustChangePassword: true},
			"ready-admin-token":   {UserID: 2, Username: "ops-admin", MustChangePassword: false},
		},
	}

	router := NewRouter(Dependencies{
		AuthMiddleware: &authMW,
		AppConfig: appconfighttp.NewHandler(routerAppConfigUseCase{}, appconfighttp.HandlerOptions{
			AdminAuth: adminAuth,
		}),
		Feedback: feedbackhttp.NewHandler(fbUC, feedbackhttp.HandlerOptions{
			Tokens: &authMW,
		}),
	})

	// App POST feedback as authenticated user extracts user_id=77
	req := httptest.NewRequest(http.MethodPost, "/api/v1/app/feedback", strings.NewReader(`{"device_hash":"device_router_01","category":"bug","content":"测试路由提交反馈内容"}`))
	req.Header.Set("Authorization", "Bearer "+userJWT)
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK || fbUC.lastUserID == nil || *fbUC.lastUserID != 77 {
		t.Fatalf("auth feedback submit status=%d user=%v body=%s", rec.Code, fbUC.lastUserID, rec.Body.String())
	}
	if strings.Contains(rec.Body.String(), "HIDDEN_ADMIN_NOTE") {
		t.Fatalf("app feedback response leaked admin_note: %s", rec.Body.String())
	}

	// Admin CORS preflight on /api/v1/admin/feedbacks/1
	optReq := httptest.NewRequest(http.MethodOptions, "/api/v1/admin/feedbacks/1", nil)
	optReq.Header.Set("Origin", "https://oryjk.cn")
	optReq.Header.Set("Access-Control-Request-Method", http.MethodPatch)
	optRec := httptest.NewRecorder()
	router.ServeHTTP(optRec, optReq)
	if optRec.Code != http.StatusNoContent || optRec.Header().Get("Access-Control-Allow-Origin") != "https://oryjk.cn" {
		t.Fatalf("admin feedback preflight status=%d origin=%q", optRec.Code, optRec.Header().Get("Access-Control-Allow-Origin"))
	}

	// Admin unauthenticated -> 401
	unauthRec := httptest.NewRecorder()
	router.ServeHTTP(unauthRec, httptest.NewRequest(http.MethodGet, "/api/v1/admin/feedbacks", nil))
	if unauthRec.Code != http.StatusUnauthorized {
		t.Fatalf("unauth admin feedbacks status=%d want 401", unauthRec.Code)
	}

	// Admin with MustChangePassword=true can GET but is blocked on PATCH with 403 (40301)
	initListReq := httptest.NewRequest(http.MethodGet, "/api/v1/admin/feedbacks", nil)
	initListReq.Header.Set("Authorization", "Bearer initial-admin-token")
	initListRec := httptest.NewRecorder()
	router.ServeHTTP(initListRec, initListReq)
	if initListRec.Code != http.StatusOK {
		t.Fatalf("initial admin GET feedbacks status=%d body=%s", initListRec.Code, initListRec.Body.String())
	}

	initPatchReq := httptest.NewRequest(http.MethodPatch, "/api/v1/admin/feedbacks/1", strings.NewReader(`{"status":"resolved"}`))
	initPatchReq.Header.Set("Authorization", "Bearer initial-admin-token")
	initPatchRec := httptest.NewRecorder()
	router.ServeHTTP(initPatchRec, initPatchReq)
	if initPatchRec.Code != http.StatusForbidden || !strings.Contains(initPatchRec.Body.String(), "40301") {
		t.Fatalf("initial admin PATCH feedbacks status=%d body=%s", initPatchRec.Code, initPatchRec.Body.String())
	}

	// Ready admin can PATCH and updated_by is populated from admin identity
	readyPatchReq := httptest.NewRequest(http.MethodPatch, "/api/v1/admin/feedbacks/1", strings.NewReader(`{"status":"resolved"}`))
	readyPatchReq.Header.Set("Authorization", "Bearer ready-admin-token")
	readyPatchRec := httptest.NewRecorder()
	router.ServeHTTP(readyPatchRec, readyPatchReq)
	if readyPatchRec.Code != http.StatusOK || fbUC.lastUpdatedBy != "ops-admin" {
		t.Fatalf("ready admin PATCH status=%d updatedBy=%q body=%s", readyPatchRec.Code, fbUC.lastUpdatedBy, readyPatchRec.Body.String())
	}

	// Without AppConfig, admin feedback route fails closed with 503
	failClosedRouter := NewRouter(Dependencies{
		Feedback: feedbackhttp.NewHandler(fbUC, feedbackhttp.HandlerOptions{}),
	})
	fcRec := httptest.NewRecorder()
	failClosedRouter.ServeHTTP(fcRec, httptest.NewRequest(http.MethodGet, "/api/v1/admin/feedbacks", nil))
	if fcRec.Code != http.StatusServiceUnavailable {
		t.Fatalf("fail-closed admin feedback status=%d want 503", fcRec.Code)
	}
}

type routerAdminUsersUseCase struct {
	calls          int
	lastFilter     userdomain.AdminListFilter
	lastID         int64
	lastActor      userports.AdminActor
	lastProfileCmd userapplication.UpdateAdminProfileCommand
	lastStatusCmd  userapplication.UpdateAdminStatusCommand
}

func (r *routerAdminUsersUseCase) ListAdmin(_ context.Context, filter userdomain.AdminListFilter) (userdomain.AdminListResult, error) {
	r.calls++
	r.lastFilter = filter
	return userdomain.AdminListResult{Items: []userdomain.AdminUserSummary{}, Total: 0, Summary: userdomain.AdminSummary{}}, nil
}

func (r *routerAdminUsersUseCase) GetAdmin(_ context.Context, userID int64) (userdomain.AdminUserDetail, error) {
	r.calls++
	r.lastID = userID
	return userdomain.AdminUserDetail{User: userdomain.User{ID: userID, Nickname: "路由用户", Status: userdomain.StatusActive}}, nil
}

func (r *routerAdminUsersUseCase) UpdateAdminProfile(_ context.Context, userID int64, actor userports.AdminActor, cmd userapplication.UpdateAdminProfileCommand) (userdomain.AdminUserProfileResult, error) {
	r.calls++
	r.lastID = userID
	r.lastActor = actor
	r.lastProfileCmd = cmd
	return userdomain.AdminUserProfileResult{
		UserType:         userdomain.UserType(cmd.UserType),
		UserTypeSource:   userdomain.UserTypeSourceManual,
		AdminNote:        cmd.AdminNote,
		ProfileUpdatedBy: actor.Username,
		ProfileUpdatedAt: time.Date(2026, 12, 19, 3, 0, 0, 0, time.UTC),
	}, nil
}

func (r *routerAdminUsersUseCase) UpdateAdminStatus(_ context.Context, userID int64, actor userports.AdminActor, cmd userapplication.UpdateAdminStatusCommand) (userdomain.AdminUserStatusResult, error) {
	r.calls++
	r.lastID = userID
	r.lastActor = actor
	r.lastStatusCmd = cmd
	return userdomain.AdminUserStatusResult{
		Status:    userdomain.Status(cmd.Status),
		UpdatedAt: time.Date(2026, 12, 19, 3, 0, 0, 0, time.UTC),
	}, nil
}

// routerEnvelopeCode 解析 { code, message, data } 信封里的 code。
func routerEnvelopeCode(t *testing.T, rec *httptest.ResponseRecorder) int {
	t.Helper()
	var env struct {
		Code int `json:"code"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &env); err != nil {
		t.Fatalf("decode response %q: %v", rec.Body.String(), err)
	}
	return env.Code
}

// 用户管理的两条只读接口要求管理员会话，但不经过「已改密」闸门：仍在使用初始密码的管理员也能读。
// 同一个 :id 上的会员写接口仍各自到达自己的用例。
func TestAdminUserRoutesRequireAuthButSkipPasswordGate(t *testing.T) {
	gin.SetMode(gin.TestMode)

	usersUC := &routerAdminUsersUseCase{}
	membershipUC := &routerMembershipUseCase{}
	adminAuth := routerAdminAuth{
		mustChangeByToken: map[string]appconfigdomain.AdminIdentity{
			"initial-admin-token": {UserID: 1, Username: "admin", MustChangePassword: true},
			"ready-admin-token":   {UserID: 2, Username: "ops-admin", MustChangePassword: false},
		},
	}
	router := NewRouter(Dependencies{
		AppConfig: appconfighttp.NewHandler(routerAppConfigUseCase{}, appconfighttp.HandlerOptions{
			AdminAuth: adminAuth,
		}),
		AdminUsers: userhttp.NewAdminHandler(usersUC),
		Membership: membershiphttp.NewHandler(membershipUC),
	})
	const listPath = "/api/v1/admin/users"
	const detailPath = listPath + "/5"
	serve := func(method, path, token, body string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		return rec
	}

	// Admin unauthenticated -> 401 on both read-only routes; nothing reaches the use case
	for _, path := range []string{listPath, detailPath} {
		rec := serve(http.MethodGet, path, "", "")
		if rec.Code != http.StatusUnauthorized || routerEnvelopeCode(t, rec) != http.StatusUnauthorized {
			t.Fatalf("unauth GET %s status=%d want 401 body=%s", path, rec.Code, rec.Body.String())
		}
	}
	if usersUC.calls != 0 {
		t.Fatalf("use case calls = %d, want 0 before authentication", usersUC.calls)
	}

	// Admin with MustChangePassword=true can read: the read-only routes do not require a changed password
	detailRec := serve(http.MethodGet, detailPath, "initial-admin-token", "")
	var detailEnv struct {
		Code int `json:"code"`
		Data struct {
			ID int64 `json:"id"`
		} `json:"data"`
	}
	if err := json.Unmarshal(detailRec.Body.Bytes(), &detailEnv); err != nil {
		t.Fatalf("decode response %q: %v", detailRec.Body.String(), err)
	}
	if detailRec.Code != http.StatusOK || detailEnv.Code != 0 || detailEnv.Data.ID != 5 {
		t.Fatalf("initial admin GET %s status=%d body=%s", detailPath, detailRec.Code, detailRec.Body.String())
	}
	if detailRec.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("initial admin GET %s Cache-Control=%q, want no-store", detailPath, detailRec.Header().Get("Cache-Control"))
	}
	if usersUC.lastID != 5 {
		t.Fatalf("detail use case received id = %d, want 5", usersUC.lastID)
	}

	// Ready admin can list, and the default paging reaches the use case normalized
	listRec := serve(http.MethodGet, listPath, "ready-admin-token", "")
	if listRec.Code != http.StatusOK || routerEnvelopeCode(t, listRec) != 0 {
		t.Fatalf("ready admin GET %s status=%d body=%s", listPath, listRec.Code, listRec.Body.String())
	}
	if usersUC.lastFilter.Limit != userdomain.AdminDefaultListLimit || usersUC.lastFilter.Offset != 0 {
		t.Fatalf("list use case received filter %+v, want default paging", usersUC.lastFilter)
	}

	// The membership write routes share the :id parameter and still reach their own use case
	usersCallsBefore := usersUC.calls
	grantRec := serve(http.MethodPut, detailPath+"/membership-grant", "ready-admin-token", `{"reason":"活动赠送"}`)
	if grantRec.Code != http.StatusOK || membershipUC.calls != 1 || membershipUC.lastUserID != 5 || usersUC.calls != usersCallsBefore {
		t.Fatalf("membership grant status=%d membership calls=%d user=%d user route calls=%d (want 200, 1, 5, %d) body=%s",
			grantRec.Code, membershipUC.calls, membershipUC.lastUserID, usersUC.calls, usersCallsBefore, grantRec.Body.String())
	}

	// Without AppConfig, admin user routes fail closed with 503
	failClosedRouter := NewRouter(Dependencies{AdminUsers: userhttp.NewAdminHandler(usersUC)})
	for _, path := range []string{listPath, detailPath} {
		fcRec := httptest.NewRecorder()
		failClosedRouter.ServeHTTP(fcRec, httptest.NewRequest(http.MethodGet, path, nil))
		if fcRec.Code != http.StatusServiceUnavailable || routerEnvelopeCode(t, fcRec) != http.StatusServiceUnavailable {
			t.Fatalf("fail-closed GET %s status=%d want 503 body=%s", path, fcRec.Code, fcRec.Body.String())
		}
	}
	if usersUC.calls != usersCallsBefore {
		t.Fatalf("use case calls = %d, want %d: a fail-closed route must not reach the use case", usersUC.calls, usersCallsBefore)
	}
}

func TestAdminUserWriteRoutesRequireAuthAndPasswordGate(t *testing.T) {
	gin.SetMode(gin.TestMode)

	usersUC := &routerAdminUsersUseCase{}
	adminAuth := routerAdminAuth{
		mustChangeByToken: map[string]appconfigdomain.AdminIdentity{
			"initial-admin-token": {UserID: 1, Username: "admin", MustChangePassword: true},
			"ready-admin-token":   {UserID: 2, Username: "ops-admin", MustChangePassword: false},
		},
	}
	router := NewRouter(Dependencies{
		AppConfig: appconfighttp.NewHandler(routerAppConfigUseCase{}, appconfighttp.HandlerOptions{
			AdminAuth: adminAuth,
		}),
		AdminUsers: userhttp.NewAdminHandler(usersUC),
	})

	const profilePath = "/api/v1/admin/users/5/profile"
	const statusPath = "/api/v1/admin/users/5/status"
	serve := func(path, token, body string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(http.MethodPut, path, strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		return rec
	}

	// Unauthenticated -> 401
	for _, tc := range []struct{ path, body string }{
		{profilePath, `{"user_type":"internal","admin_note":"运营"}`},
		{statusPath, `{"status":"frozen","reason":"违规"}`},
	} {
		rec := serve(tc.path, "", tc.body)
		if rec.Code != http.StatusUnauthorized {
			t.Fatalf("unauth PUT %s status=%d want 401 body=%s", tc.path, rec.Code, rec.Body.String())
		}
	}

	// MustChangePassword=true -> 403 (code 40301)
	for _, tc := range []struct{ path, body string }{
		{profilePath, `{"user_type":"internal","admin_note":"运营"}`},
		{statusPath, `{"status":"frozen","reason":"违规"}`},
	} {
		rec := serve(tc.path, "initial-admin-token", tc.body)
		if rec.Code != http.StatusForbidden || routerEnvelopeCode(t, rec) != 40301 {
			t.Fatalf("initial admin PUT %s status=%d code=%d want 403/40301 body=%s", tc.path, rec.Code, routerEnvelopeCode(t, rec), rec.Body.String())
		}
	}
	if usersUC.calls != 0 {
		t.Fatalf("usersUC.calls = %d, want 0", usersUC.calls)
	}

	// Ready admin -> 200 with actor populated
	profRec := serve(profilePath, "ready-admin-token", `{"user_type":"internal","admin_note":"运营"}`)
	if profRec.Code != http.StatusOK || usersUC.lastID != 5 || usersUC.lastActor.AdminUserID != 2 || usersUC.lastActor.Username != "ops-admin" {
		t.Fatalf("ready admin PUT profile status=%d id=%d actor=%+v body=%s", profRec.Code, usersUC.lastID, usersUC.lastActor, profRec.Body.String())
	}

	statRec := serve(statusPath, "ready-admin-token", `{"status":"frozen","reason":"风控"}`)
	if statRec.Code != http.StatusOK || usersUC.lastStatusCmd.Status != "frozen" || usersUC.lastStatusCmd.Reason != "风控" {
		t.Fatalf("ready admin PUT status status=%d cmd=%+v body=%s", statRec.Code, usersUC.lastStatusCmd, statRec.Body.String())
	}

	// Without AppConfig -> fail-closed 503
	failClosedRouter := NewRouter(Dependencies{AdminUsers: userhttp.NewAdminHandler(usersUC)})
	for _, path := range []string{profilePath, statusPath} {
		rec := httptest.NewRecorder()
		failClosedRouter.ServeHTTP(rec, httptest.NewRequest(http.MethodPut, path, strings.NewReader(`{}`)))
		if rec.Code != http.StatusServiceUnavailable {
			t.Fatalf("fail-closed PUT %s status=%d want 503", path, rec.Code)
		}
	}
}

type routerClientChannelRecorder struct {
	calls      int
	lastUserID int64
	lastRaw    string
	err        error
}

func (r *routerClientChannelRecorder) Record(_ context.Context, userID int64, rawChannel string) error {
	r.calls++
	r.lastUserID = userID
	r.lastRaw = rawChannel
	return r.err
}

type routerAppUsersUseCase struct{}

func (routerAppUsersUseCase) GetMe(_ context.Context, actor sharedauth.Actor) (userdomain.User, error) {
	return userdomain.User{ID: actor.ID, Nickname: "渠道用户", Status: userdomain.StatusActive}, nil
}

func (routerAppUsersUseCase) UpdateMe(_ context.Context, actor sharedauth.Actor, _ userapplication.UpdateMeCommand) (userdomain.User, error) {
	return userdomain.User{ID: actor.ID, Nickname: "渠道用户", Status: userdomain.StatusActive}, nil
}

func TestUserRoutesRecordClientChannelWithoutBlocking(t *testing.T) {
	gin.SetMode(gin.TestMode)
	tokens, err := jwt.NewService(routerTestSecret, time.Hour)
	if err != nil {
		t.Fatalf("create jwt service: %v", err)
	}
	token, err := tokens.IssueUser(context.Background(), 77)
	if err != nil {
		t.Fatalf("issue user token: %v", err)
	}
	authMW := authhttp.NewMiddleware(tokens)

	recorder := &routerClientChannelRecorder{}
	router := NewRouter(Dependencies{
		AuthMiddleware:        &authMW,
		AppUsers:              userhttp.NewAppHandler(routerAppUsersUseCase{}),
		ClientChannelRecorder: recorder,
	})

	req := httptest.NewRequest(http.MethodGet, "/api/v1/app/users/me", nil)
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("X-App-Channel", "testflight")
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("GET /users/me status=%d want 200 body=%s", rec.Code, rec.Body.String())
	}
	if recorder.calls != 1 || recorder.lastUserID != 77 || recorder.lastRaw != "testflight" {
		t.Fatalf("recorder = (calls=%d user=%d raw=%q), want (1, 77, testflight)", recorder.calls, recorder.lastUserID, recorder.lastRaw)
	}

	// Recorder failure must never block business request
	recorder.err = errors.New("db timeout")
	req2 := httptest.NewRequest(http.MethodGet, "/api/v1/app/users/me", nil)
	req2.Header.Set("Authorization", "Bearer "+token)
	req2.Header.Set("X-App-Channel", "appstore")
	rec2 := httptest.NewRecorder()
	router.ServeHTTP(rec2, req2)
	if rec2.Code != http.StatusOK || recorder.calls != 2 || recorder.lastRaw != "appstore" {
		t.Fatalf("GET /users/me with recorder error status=%d calls=%d raw=%q", rec2.Code, recorder.calls, recorder.lastRaw)
	}
}

type routerMembershipUseCase struct {
	calls      int
	lastUserID int64
	lastActor  membershipports.Actor
}

func (r *routerMembershipUseCase) SetGrant(_ context.Context, userID int64, actor membershipports.Actor, _ membershipapplication.SetGrantCommand) (membershipdomain.Grant, error) {
	r.calls++
	r.lastUserID, r.lastActor = userID, actor
	return membershipdomain.Grant{UserID: userID, GrantedAt: time.Now(), Reason: "活动赠送"}, nil
}

func (r *routerMembershipUseCase) Revoke(_ context.Context, userID int64, actor membershipports.Actor, _ membershipapplication.RevokeCommand) (membershipdomain.Grant, error) {
	r.calls++
	r.lastUserID, r.lastActor = userID, actor
	revokedAt := time.Now()
	return membershipdomain.Grant{UserID: userID, GrantedAt: revokedAt, RevokedAt: &revokedAt}, nil
}

func TestMembershipRoutesWiringAuthAndPasswordGate(t *testing.T) {
	gin.SetMode(gin.TestMode)

	membershipUC := &routerMembershipUseCase{}
	adminAuth := routerAdminAuth{
		mustChangeByToken: map[string]appconfigdomain.AdminIdentity{
			"initial-admin-token": {UserID: 1, Username: "admin", MustChangePassword: true},
			"ready-admin-token":   {UserID: 2, Username: "ops-admin", MustChangePassword: false},
		},
	}

	router := NewRouter(Dependencies{
		AppConfig: appconfighttp.NewHandler(routerAppConfigUseCase{}, appconfighttp.HandlerOptions{
			AdminAuth: adminAuth,
		}),
		Membership: membershiphttp.NewHandler(membershipUC),
	})
	const grantPath = "/api/v1/admin/users/5/membership-grant"
	const grantBody = `{"reason":"活动赠送"}`

	// Admin unauthenticated -> 401
	unauthRec := httptest.NewRecorder()
	router.ServeHTTP(unauthRec, httptest.NewRequest(http.MethodPut, grantPath, strings.NewReader(grantBody)))
	if unauthRec.Code != http.StatusUnauthorized {
		t.Fatalf("unauth membership grant status=%d want 401 body=%s", unauthRec.Code, unauthRec.Body.String())
	}

	// Admin with MustChangePassword=true is blocked on the same PUT with 403 (40301)
	initReq := httptest.NewRequest(http.MethodPut, grantPath, strings.NewReader(grantBody))
	initReq.Header.Set("Authorization", "Bearer initial-admin-token")
	initRec := httptest.NewRecorder()
	router.ServeHTTP(initRec, initReq)
	if initRec.Code != http.StatusForbidden || !strings.Contains(initRec.Body.String(), "40301") {
		t.Fatalf("initial admin grant status=%d body=%s", initRec.Code, initRec.Body.String())
	}
	if membershipUC.calls != 0 {
		t.Fatalf("use case calls = %d, want 0 before the password gate is satisfied", membershipUC.calls)
	}

	// Ready admin can grant; the actor is built from the authenticated admin identity
	readyReq := httptest.NewRequest(http.MethodPut, grantPath, strings.NewReader(grantBody))
	readyReq.Header.Set("Authorization", "Bearer ready-admin-token")
	readyRec := httptest.NewRecorder()
	router.ServeHTTP(readyRec, readyReq)
	if readyRec.Code != http.StatusOK {
		t.Fatalf("ready admin grant status=%d body=%s", readyRec.Code, readyRec.Body.String())
	}
	if membershipUC.lastUserID != 5 || membershipUC.lastActor.AdminUserID != 2 || membershipUC.lastActor.Username != "ops-admin" {
		t.Fatalf("grant use case received userID=%d actor=%+v, want 5 and {2 ops-admin}", membershipUC.lastUserID, membershipUC.lastActor)
	}

	// Ready admin can revoke
	revokeReq := httptest.NewRequest(http.MethodPost, grantPath+"/revoke", strings.NewReader(`{"reason":"误操作"}`))
	revokeReq.Header.Set("Authorization", "Bearer ready-admin-token")
	revokeRec := httptest.NewRecorder()
	router.ServeHTTP(revokeRec, revokeReq)
	if revokeRec.Code != http.StatusOK {
		t.Fatalf("ready admin revoke status=%d body=%s", revokeRec.Code, revokeRec.Body.String())
	}
	if membershipUC.lastUserID != 5 || membershipUC.lastActor.AdminUserID != 2 || membershipUC.lastActor.Username != "ops-admin" {
		t.Fatalf("revoke use case received userID=%d actor=%+v, want 5 and {2 ops-admin}", membershipUC.lastUserID, membershipUC.lastActor)
	}

	// Without AppConfig, admin membership routes fail closed with 503
	failClosedRouter := NewRouter(Dependencies{
		Membership: membershiphttp.NewHandler(membershipUC),
	})
	for _, route := range []struct {
		method string
		path   string
		body   string
	}{
		{http.MethodPut, grantPath, grantBody},
		{http.MethodPost, grantPath + "/revoke", `{"reason":"误操作"}`},
	} {
		fcRec := httptest.NewRecorder()
		failClosedRouter.ServeHTTP(fcRec, httptest.NewRequest(route.method, route.path, strings.NewReader(route.body)))
		if fcRec.Code != http.StatusServiceUnavailable {
			t.Fatalf("fail-closed %s %s status=%d want 503 body=%s", route.method, route.path, fcRec.Code, fcRec.Body.String())
		}
	}
}

type routerAnalyticsUseCase struct {
	lastTracked analyticsapp.TrackEventCommand
	lastDays    int
}

func (r *routerAnalyticsUseCase) TrackEvent(_ context.Context, cmd analyticsapp.TrackEventCommand) error {
	r.lastTracked = cmd
	return nil
}

func (r *routerAnalyticsUseCase) GetSummary(_ context.Context, days int) (analyticsdomain.Summary, error) {
	r.lastDays = days
	return analyticsdomain.Summary{
		Days:           days,
		TotalEvents:    3,
		UniqueInstalls: 2,
		ByEvent: []analyticsdomain.EventSummaryItem{
			{Event: analyticsdomain.EventAppOpen, Count: 3, UniqueInstalls: 2},
		},
	}, nil
}

func TestAnalyticsRoutesWiringAuthAndPasswordGate(t *testing.T) {
	gin.SetMode(gin.TestMode)

	analyticsUC := &routerAnalyticsUseCase{}
	adminAuth := routerAdminAuth{
		mustChangeByToken: map[string]appconfigdomain.AdminIdentity{
			"initial-admin-token": {UserID: 1, Username: "admin", MustChangePassword: true},
			"ready-admin-token":   {UserID: 2, Username: "ops-admin", MustChangePassword: false},
		},
	}

	router := NewRouter(Dependencies{
		AppConfig: appconfighttp.NewHandler(routerAppConfigUseCase{}, appconfighttp.HandlerOptions{
			AdminAuth: adminAuth,
		}),
		Analytics: analyticshttp.NewHandler(analyticsUC),
	})

	// Public POST /api/v1/app/events works without auth
	pubReq := httptest.NewRequest(http.MethodPost, "/api/v1/app/events", strings.NewReader(`{"install_id":"550e8400-e29b-41d4-a716-446655440000","event":"app_open","platform":"ios","app_version":"1.0.7","language":"zh-Hans"}`))
	pubRec := httptest.NewRecorder()
	router.ServeHTTP(pubRec, pubReq)
	if pubRec.Code != http.StatusOK || pubRec.Body.String() != `{"code":0,"message":"ok","data":{"accepted":true}}` {
		t.Fatalf("public analytics POST status=%d body=%s", pubRec.Code, pubRec.Body.String())
	}
	if analyticsUC.lastTracked.Event != "app_open" || analyticsUC.lastTracked.Platform != "ios" {
		t.Fatalf("unexpected tracked command: %+v", analyticsUC.lastTracked)
	}

	// Admin CORS preflight on /api/v1/admin/analytics/summary
	optReq := httptest.NewRequest(http.MethodOptions, "/api/v1/admin/analytics/summary", nil)
	optReq.Header.Set("Origin", "https://oryjk.cn")
	optReq.Header.Set("Access-Control-Request-Method", http.MethodGet)
	optRec := httptest.NewRecorder()
	router.ServeHTTP(optRec, optReq)
	if optRec.Code != http.StatusNoContent || optRec.Header().Get("Access-Control-Allow-Origin") != "https://oryjk.cn" {
		t.Fatalf("admin analytics preflight status=%d origin=%q", optRec.Code, optRec.Header().Get("Access-Control-Allow-Origin"))
	}

	// Admin unauthenticated -> 401
	unauthRec := httptest.NewRecorder()
	router.ServeHTTP(unauthRec, httptest.NewRequest(http.MethodGet, "/api/v1/admin/analytics/summary", nil))
	if unauthRec.Code != http.StatusUnauthorized {
		t.Fatalf("unauth admin analytics status=%d want 401", unauthRec.Code)
	}

	// Admin with MustChangePassword=true -> blocked with 403 (40301)
	initReq := httptest.NewRequest(http.MethodGet, "/api/v1/admin/analytics/summary?days=14", nil)
	initReq.Header.Set("Authorization", "Bearer initial-admin-token")
	initRec := httptest.NewRecorder()
	router.ServeHTTP(initRec, initReq)
	if initRec.Code != http.StatusForbidden || !strings.Contains(initRec.Body.String(), "40301") {
		t.Fatalf("initial admin analytics status=%d body=%s", initRec.Code, initRec.Body.String())
	}

	// Ready admin -> 200 with summary payload
	readyReq := httptest.NewRequest(http.MethodGet, "/api/v1/admin/analytics/summary?days=14", nil)
	readyReq.Header.Set("Authorization", "Bearer ready-admin-token")
	readyRec := httptest.NewRecorder()
	router.ServeHTTP(readyRec, readyReq)
	if readyRec.Code != http.StatusOK || analyticsUC.lastDays != 14 || !strings.Contains(readyRec.Body.String(), `"total_events":3`) {
		t.Fatalf("ready admin analytics status=%d days=%d body=%s", readyRec.Code, analyticsUC.lastDays, readyRec.Body.String())
	}

	// Without AppConfig, admin analytics route fails closed with 503
	failClosedRouter := NewRouter(Dependencies{
		Analytics: analyticshttp.NewHandler(analyticsUC),
	})
	fcRec := httptest.NewRecorder()
	failClosedRouter.ServeHTTP(fcRec, httptest.NewRequest(http.MethodGet, "/api/v1/admin/analytics/summary", nil))
	if fcRec.Code != http.StatusServiceUnavailable {
		t.Fatalf("fail-closed admin analytics status=%d want 503", fcRec.Code)
	}
}

type routerMiniReviewService struct {
	allowedUsers map[int64]struct{}
	lastActor    sharedauth.Actor
}

func (r *routerMiniReviewService) Allocate(_ context.Context, cmd minireviewapplication.AllocateCommand) (minireviewdomain.MiniReviewStatus, error) {
	return minireviewdomain.MiniReviewStatus{
		ProjectCode: cmd.ProjectCode, Version: "0.1.1", VersionCode: 101, IsReviewing: true, StatusText: "正在审核",
	}, nil
}

func (r *routerMiniReviewService) GetReviewStatus(_ context.Context, projectCode, version string) (minireviewdomain.MiniReviewStatus, error) {
	return minireviewdomain.MiniReviewStatus{
		ProjectCode: projectCode, Version: version, VersionCode: 100, IsReviewing: false, StatusText: "未登记版本",
	}, nil
}

func (r *routerMiniReviewService) CanControl(actor sharedauth.Actor) bool {
	r.lastActor = actor
	if !actor.IsUser() {
		return false
	}
	_, ok := r.allowedUsers[actor.ID]
	return ok
}

func (r *routerMiniReviewService) List(_ context.Context, actor sharedauth.Actor, query minireviewapplication.StatusListQuery) (minireviewapplication.StatusListResult, error) {
	r.lastActor = actor
	if !actor.IsAdmin() {
		return minireviewapplication.StatusListResult{}, sharederror.ErrForbidden
	}
	return minireviewapplication.StatusListResult{
		Items:    []minireviewdomain.MiniReviewStatus{},
		Total:    0,
		Page:     query.Page,
		PageSize: query.PageSize,
	}, nil
}

func (r *routerMiniReviewService) SetStatus(_ context.Context, actor sharedauth.Actor, cmd minireviewapplication.SetStatusCommand) (minireviewdomain.MiniReviewStatus, error) {
	r.lastActor = actor
	if !actor.IsAdmin() {
		return minireviewdomain.MiniReviewStatus{}, sharederror.ErrForbidden
	}
	return minireviewdomain.MiniReviewStatus{
		ID: cmd.ID, ProjectCode: "sumly_mini", Version: "0.1.1", VersionCode: 101, IsReviewing: cmd.IsReviewing, StatusText: cmd.StatusText,
	}, nil
}

func (r *routerMiniReviewService) SetStatusByProjectVersion(_ context.Context, actor sharedauth.Actor, cmd minireviewapplication.SetByProjectVersionCommand) (minireviewdomain.MiniReviewStatus, error) {
	r.lastActor = actor
	if !r.CanControl(actor) {
		return minireviewdomain.MiniReviewStatus{}, sharederror.ErrForbidden
	}
	return minireviewdomain.MiniReviewStatus{
		ProjectCode: cmd.ProjectCode, Version: cmd.Version, VersionCode: 101, IsReviewing: cmd.IsReviewing, StatusText: "已过审（小程序端切换）",
	}, nil
}

func TestMiniReviewRoutesWiringAuthAndGates(t *testing.T) {
	gin.SetMode(gin.TestMode)
	tokens, err := jwt.NewService(routerTestSecret, time.Hour)
	if err != nil {
		t.Fatal(err)
	}
	authMW := authhttp.NewMiddleware(tokens)
	allowedUserJWT, err := tokens.IssueUser(context.Background(), 4)
	if err != nil {
		t.Fatal(err)
	}
	otherUserJWT, err := tokens.IssueUser(context.Background(), 9)
	if err != nil {
		t.Fatal(err)
	}

	miniReviewSvc := &routerMiniReviewService{allowedUsers: map[int64]struct{}{4: {}}}
	adminAuth := routerAdminAuth{
		mustChangeByToken: map[string]appconfigdomain.AdminIdentity{
			"initial-admin-token": {UserID: 1, Username: "admin", MustChangePassword: true},
			"ready-admin-token":   {UserID: 2, Username: "ops-admin", MustChangePassword: false},
		},
	}

	router := NewRouter(Dependencies{
		AuthMiddleware: &authMW,
		ActiveUsers:    routerActiveUsers{},
		AppConfig: appconfighttp.NewHandler(routerAppConfigUseCase{}, appconfighttp.HandlerOptions{
			AdminAuth: adminAuth,
		}),
		MiniReview: minireviewhttp.NewHandler(miniReviewSvc, "ci-secret"),
	})

	// 1. Public GET review-status without auth
	pubRec := httptest.NewRecorder()
	router.ServeHTTP(pubRec, httptest.NewRequest(http.MethodGet, "/api/v1/app/mini-review/review-status?project_code=sumly_mini&version=0.1.0", nil))
	if pubRec.Code != http.StatusOK || !strings.Contains(pubRec.Body.String(), `"status_text":"未登记版本"`) {
		t.Fatalf("public review-status status=%d body=%s", pubRec.Code, pubRec.Body.String())
	}

	// 2. Allocate requires X-Api-Key
	badAllocRec := httptest.NewRecorder()
	router.ServeHTTP(badAllocRec, httptest.NewRequest(http.MethodPost, "/api/v1/app/mini-review/allocate", strings.NewReader(`{"project_code":"sumly_mini","current_version":"0.1.0"}`)))
	if badAllocRec.Code != http.StatusForbidden {
		t.Fatalf("allocate without key status=%d want 403", badAllocRec.Code)
	}
	okAllocReq := httptest.NewRequest(http.MethodPost, "/api/v1/app/mini-review/allocate", strings.NewReader(`{"project_code":"sumly_mini","current_version":"0.1.0"}`))
	okAllocReq.Header.Set("Content-Type", "application/json")
	okAllocReq.Header.Set("X-Api-Key", "ci-secret")
	okAllocRec := httptest.NewRecorder()
	router.ServeHTTP(okAllocRec, okAllocReq)
	if okAllocRec.Code != http.StatusOK || !strings.Contains(okAllocRec.Body.String(), `"version":"0.1.1"`) {
		t.Fatalf("allocate with key status=%d body=%s", okAllocRec.Code, okAllocRec.Body.String())
	}

	// 3. User routes require auth & active user
	unauthCanRec := httptest.NewRecorder()
	router.ServeHTTP(unauthCanRec, httptest.NewRequest(http.MethodGet, "/api/v1/app/mini-review/can-control", nil))
	if unauthCanRec.Code != http.StatusUnauthorized {
		t.Fatalf("unauth can-control status=%d want 401", unauthCanRec.Code)
	}

	allowedCanReq := httptest.NewRequest(http.MethodGet, "/api/v1/app/mini-review/can-control", nil)
	allowedCanReq.Header.Set("Authorization", "Bearer "+allowedUserJWT)
	allowedCanRec := httptest.NewRecorder()
	router.ServeHTTP(allowedCanRec, allowedCanReq)
	if allowedCanRec.Code != http.StatusOK || !strings.Contains(allowedCanRec.Body.String(), `"allowed":true`) {
		t.Fatalf("allowlisted can-control status=%d body=%s", allowedCanRec.Code, allowedCanRec.Body.String())
	}

	deniedCanReq := httptest.NewRequest(http.MethodGet, "/api/v1/app/mini-review/can-control", nil)
	deniedCanReq.Header.Set("Authorization", "Bearer "+otherUserJWT)
	deniedCanRec := httptest.NewRecorder()
	router.ServeHTTP(deniedCanRec, deniedCanReq)
	if deniedCanRec.Code != http.StatusOK || !strings.Contains(deniedCanRec.Body.String(), `"allowed":false`) {
		t.Fatalf("non-allowlisted can-control status=%d body=%s", deniedCanRec.Code, deniedCanRec.Body.String())
	}

	putReq := httptest.NewRequest(http.MethodPut, "/api/v1/app/mini-review/review-status", strings.NewReader(`{"project_code":"sumly_mini","version":"0.1.1","is_reviewing":false}`))
	putReq.Header.Set("Content-Type", "application/json")
	putReq.Header.Set("Authorization", "Bearer "+allowedUserJWT)
	putRec := httptest.NewRecorder()
	router.ServeHTTP(putRec, putReq)
	if putRec.Code != http.StatusOK || !strings.Contains(putRec.Body.String(), `"is_reviewing":false`) {
		t.Fatalf("allowlisted PUT review-status status=%d body=%s", putRec.Code, putRec.Body.String())
	}

	// Frozen user is blocked on userRoutes
	frozenRouter := NewRouter(Dependencies{
		AuthMiddleware: &authMW,
		ActiveUsers:    routerActiveUsers{err: sharederror.ErrUnauthorized},
		MiniReview:     minireviewhttp.NewHandler(miniReviewSvc, "ci-secret"),
	})
	frozenReq := httptest.NewRequest(http.MethodGet, "/api/v1/app/mini-review/can-control", nil)
	frozenReq.Header.Set("Authorization", "Bearer "+allowedUserJWT)
	frozenRec := httptest.NewRecorder()
	frozenRouter.ServeHTTP(frozenRec, frozenReq)
	if frozenRec.Code != http.StatusUnauthorized {
		t.Fatalf("frozen user can-control status=%d want 401", frozenRec.Code)
	}

	// 4. Admin routes: GET requires AdminAuth (allows initial password), PATCH also requires password changed gate
	unauthAdminRec := httptest.NewRecorder()
	router.ServeHTTP(unauthAdminRec, httptest.NewRequest(http.MethodGet, "/api/v1/admin/mini-review/statuses", nil))
	if unauthAdminRec.Code != http.StatusUnauthorized {
		t.Fatalf("unauth admin statuses status=%d want 401", unauthAdminRec.Code)
	}

	initListReq := httptest.NewRequest(http.MethodGet, "/api/v1/admin/mini-review/statuses?project_code=sumly_mini", nil)
	initListReq.Header.Set("Authorization", "Bearer initial-admin-token")
	initListRec := httptest.NewRecorder()
	router.ServeHTTP(initListRec, initListReq)
	if initListRec.Code != http.StatusOK {
		t.Fatalf("initial admin GET statuses status=%d body=%s", initListRec.Code, initListRec.Body.String())
	}

	initPatchReq := httptest.NewRequest(http.MethodPatch, "/api/v1/admin/mini-review/statuses/7", strings.NewReader(`{"is_reviewing":false,"status_text":"审核通过"}`))
	initPatchReq.Header.Set("Content-Type", "application/json")
	initPatchReq.Header.Set("Authorization", "Bearer initial-admin-token")
	initPatchRec := httptest.NewRecorder()
	router.ServeHTTP(initPatchRec, initPatchReq)
	if initPatchRec.Code != http.StatusForbidden || !strings.Contains(initPatchRec.Body.String(), "40301") {
		t.Fatalf("initial admin PATCH status=%d body=%s", initPatchRec.Code, initPatchRec.Body.String())
	}

	readyPatchReq := httptest.NewRequest(http.MethodPatch, "/api/v1/admin/mini-review/statuses/7", strings.NewReader(`{"is_reviewing":false,"status_text":"审核通过"}`))
	readyPatchReq.Header.Set("Content-Type", "application/json")
	readyPatchReq.Header.Set("Authorization", "Bearer ready-admin-token")
	readyPatchRec := httptest.NewRecorder()
	router.ServeHTTP(readyPatchRec, readyPatchReq)
	if readyPatchRec.Code != http.StatusOK || !strings.Contains(readyPatchRec.Body.String(), `"status_text":"审核通过"`) {
		t.Fatalf("ready admin PATCH status=%d body=%s", readyPatchRec.Code, readyPatchRec.Body.String())
	}

	// 5. Fail-closed 503 without AppConfig
	failClosedRouter := NewRouter(Dependencies{
		MiniReview: minireviewhttp.NewHandler(miniReviewSvc, "ci-secret"),
	})
	fcRec := httptest.NewRecorder()
	failClosedRouter.ServeHTTP(fcRec, httptest.NewRequest(http.MethodGet, "/api/v1/admin/mini-review/statuses", nil))
	if fcRec.Code != http.StatusServiceUnavailable {
		t.Fatalf("fail-closed admin mini-review status=%d want 503", fcRec.Code)
	}
}
