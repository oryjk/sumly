package minireviewhttp

import (
	"bytes"
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	authhttp "gitee.com/oryjk/sumly/sumly_go/internal/auth/adapters/http"
	"gitee.com/oryjk/sumly/sumly_go/internal/minireview/application"
	"gitee.com/oryjk/sumly/sumly_go/internal/minireview/domain"
	sharedauth "gitee.com/oryjk/sumly/sumly_go/internal/shared/auth"
	"github.com/gin-gonic/gin"
)

func TestReviewStatusEndpointReturnsRegisteredStatus(t *testing.T) {
	gin.SetMode(gin.TestMode)
	handler := NewHandler(&fakeService{
		status: domain.MiniReviewStatus{ProjectCode: "sumly_mini", Version: "0.1.1", VersionCode: 101, IsReviewing: true, StatusText: "正在审核"},
	}, "")
	router := gin.New()
	handler.RegisterPublicRoutes(router.Group(""))

	response := httptest.NewRecorder()
	router.ServeHTTP(response, httptest.NewRequest(http.MethodGet, "/mini-review/review-status?project_code=sumly_mini&version=0.1.1", nil))

	if response.Code != http.StatusOK {
		t.Fatalf("unexpected response %d: %s", response.Code, response.Body.String())
	}
	if response.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("expected Cache-Control: no-store, got %q", response.Header().Get("Cache-Control"))
	}
	for _, expected := range []string{`"is_reviewing":true`, `"status_text":"正在审核"`, `"version":"0.1.1"`, `"version_code":101`} {
		if !bytes.Contains(response.Body.Bytes(), []byte(expected)) {
			t.Fatalf("expected %s in response: %s", expected, response.Body.String())
		}
	}
}

func TestAllocateRequiresMatchingApiKey(t *testing.T) {
	gin.SetMode(gin.TestMode)
	tests := []struct {
		name       string
		configured string
		presented  string
		wantStatus int
	}{
		{name: "matching key passes", configured: "secret", presented: "secret", wantStatus: http.StatusOK},
		{name: "wrong key is rejected", configured: "secret", presented: "other", wantStatus: http.StatusForbidden},
		{name: "missing key is rejected", configured: "secret", presented: "", wantStatus: http.StatusForbidden},
		{name: "unconfigured endpoint is closed", configured: "", presented: "secret", wantStatus: http.StatusForbidden},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			handler := NewHandler(&fakeService{}, tt.configured)
			router := gin.New()
			handler.RegisterAllocateRoutes(router.Group(""))
			request := httptest.NewRequest(http.MethodPost, "/mini-review/allocate", bytes.NewBufferString(`{"project_code":"sumly_mini","current_version":"0.1.0"}`))
			request.Header.Set("Content-Type", "application/json")
			if tt.presented != "" {
				request.Header.Set("X-Api-Key", tt.presented)
			}
			response := httptest.NewRecorder()

			router.ServeHTTP(response, request)

			if response.Code != tt.wantStatus {
				t.Fatalf("unexpected response %d: %s", response.Code, response.Body.String())
			}
		})
	}
}

func TestAllocatePassesCommandThrough(t *testing.T) {
	gin.SetMode(gin.TestMode)
	service := &fakeService{
		status: domain.MiniReviewStatus{ProjectCode: "sumly_mini", Version: "0.1.1", VersionCode: 101, IsReviewing: true},
	}
	handler := NewHandler(service, "secret")
	router := gin.New()
	handler.RegisterAllocateRoutes(router.Group(""))
	request := httptest.NewRequest(http.MethodPost, "/mini-review/allocate", bytes.NewBufferString(`{"project_code":"sumly_mini","current_version":"0.1.0","version":"0.1.1"}`))
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("X-Api-Key", "secret")
	response := httptest.NewRecorder()

	router.ServeHTTP(response, request)

	if response.Code != http.StatusOK {
		t.Fatalf("unexpected response %d: %s", response.Code, response.Body.String())
	}
	if service.allocateCommand != (application.AllocateCommand{
		ProjectCode: "sumly_mini", CurrentVersion: "0.1.0", ExplicitVersion: "0.1.1",
	}) {
		t.Fatalf("unexpected command: %+v", service.allocateCommand)
	}
}

func newAdminRouter(service Service) *gin.Engine {
	router := gin.New()
	admin := router.Group("/api/v1/admin")
	serviceHandler := NewHandler(service, "")
	serviceHandler.RegisterAdminRoutes(admin, AdminRouteConfig{
		AuthMiddleware:         authhttp.NewMiddleware(fakeTokens{}).RequireAdmin(),
		RequirePasswordChanged: func(c *gin.Context) { c.Next() },
		AdminFromContext:       authhttp.ActorFromContext,
	})
	return router
}

func TestAdminRoutesFailClosedWithoutMiddleware(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router := gin.New()
	handler := NewHandler(&fakeService{}, "")
	handler.RegisterAdminRoutes(router.Group("/api/v1/admin"), AdminRouteConfig{})

	listResp := httptest.NewRecorder()
	router.ServeHTTP(listResp, httptest.NewRequest(http.MethodGet, "/api/v1/admin/mini-review/statuses", nil))
	if listResp.Code != http.StatusServiceUnavailable {
		t.Fatalf("expected 503 for unconfigured admin list, got %d: %s", listResp.Code, listResp.Body.String())
	}

	patchResp := httptest.NewRecorder()
	router.ServeHTTP(patchResp, httptest.NewRequest(http.MethodPatch, "/api/v1/admin/mini-review/statuses/7", bytes.NewBufferString(`{"is_reviewing":false,"status_text":"审核通过"}`)))
	if patchResp.Code != http.StatusServiceUnavailable {
		t.Fatalf("expected 503 for unconfigured admin patch, got %d: %s", patchResp.Code, patchResp.Body.String())
	}
}

func TestAdminListReturnsPaginatedItems(t *testing.T) {
	gin.SetMode(gin.TestMode)
	now := time.Date(2026, 8, 18, 10, 0, 0, 0, time.UTC)
	service := &fakeService{
		listResult: application.StatusListResult{
			Items: []domain.MiniReviewStatus{
				{ID: 7, ProjectCode: "sumly_mini", Version: "0.1.1", VersionCode: 101, IsReviewing: true, StatusText: "正在审核", CreatedAt: now, UpdatedAt: now},
			},
			Total:    1,
			Page:     2,
			PageSize: 10,
		},
	}
	router := newAdminRouter(service)
	request := httptest.NewRequest(http.MethodGet, "/api/v1/admin/mini-review/statuses?project_code=sumly_mini&page=2&page_size=10", nil)
	request.Header.Set("Authorization", "Bearer admin-token")
	response := httptest.NewRecorder()

	router.ServeHTTP(response, request)

	if response.Code != http.StatusOK {
		t.Fatalf("unexpected response %d: %s", response.Code, response.Body.String())
	}
	if service.listQuery != (application.StatusListQuery{ProjectCode: "sumly_mini", Page: 2, PageSize: 10}) {
		t.Fatalf("unexpected list query: %+v", service.listQuery)
	}
	for _, expected := range []string{`"id":7`, `"total":1`, `"page":2`, `"page_size":10`, `"created_at"`, `"updated_at"`} {
		if !bytes.Contains(response.Body.Bytes(), []byte(expected)) {
			t.Fatalf("expected %s in response: %s", expected, response.Body.String())
		}
	}
}

func TestAdminSetStatusRequiresAdminActor(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router := newAdminRouter(&fakeService{})
	request := httptest.NewRequest(http.MethodPatch, "/api/v1/admin/mini-review/statuses/7", bytes.NewBufferString(`{"is_reviewing":false,"status_text":"审核通过"}`))
	request.Header.Set("Content-Type", "application/json")
	response := httptest.NewRecorder()

	router.ServeHTTP(response, request)

	if response.Code != http.StatusUnauthorized {
		t.Fatalf("expected unauthorized without token, got %d: %s", response.Code, response.Body.String())
	}
}

func TestAdminSetStatusUpdatesRecord(t *testing.T) {
	gin.SetMode(gin.TestMode)
	service := &fakeService{
		status: domain.MiniReviewStatus{ID: 7, ProjectCode: "sumly_mini", Version: "0.1.1", VersionCode: 101, IsReviewing: false, StatusText: "审核通过"},
	}
	router := newAdminRouter(service)
	request := httptest.NewRequest(http.MethodPatch, "/api/v1/admin/mini-review/statuses/7", bytes.NewBufferString(`{"is_reviewing":false,"status_text":"审核通过"}`))
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("Authorization", "Bearer admin-token")
	response := httptest.NewRecorder()

	router.ServeHTTP(response, request)

	if response.Code != http.StatusOK {
		t.Fatalf("unexpected response %d: %s", response.Code, response.Body.String())
	}
	if service.setStatusCommand != (application.SetStatusCommand{ID: 7, IsReviewing: false, StatusText: "审核通过"}) {
		t.Fatalf("unexpected command: %+v", service.setStatusCommand)
	}
}

type fakeTokens struct{}

func (fakeTokens) IssueUser(context.Context, int64) (string, error)        { return "", nil }
func (fakeTokens) IssueAdmin(context.Context, int64, bool) (string, error) { return "", nil }
func (fakeTokens) Parse(context.Context, string) (sharedauth.Actor, error) {
	return sharedauth.Actor{Kind: sharedauth.ActorAdmin, ID: 7, IsSuperAdmin: true}, nil
}

type userTokens struct{}

func (userTokens) IssueUser(context.Context, int64) (string, error)        { return "", nil }
func (userTokens) IssueAdmin(context.Context, int64, bool) (string, error) { return "", nil }
func (userTokens) Parse(context.Context, string) (sharedauth.Actor, error) {
	return sharedauth.Actor{Kind: sharedauth.ActorUser, ID: 4}, nil
}

func newUserRouter(service Service) *gin.Engine {
	router := gin.New()
	user := router.Group("/api/v1/app", authhttp.NewMiddleware(userTokens{}).RequireUser())
	serviceHandler := NewHandler(service, "")
	serviceHandler.RegisterUserRoutes(user)
	return router
}

func TestUserCanControlRequiresAuthAndReturnsAllowed(t *testing.T) {
	gin.SetMode(gin.TestMode)
	service := &fakeService{canControl: true}
	router := newUserRouter(service)

	unauth := httptest.NewRecorder()
	router.ServeHTTP(unauth, httptest.NewRequest(http.MethodGet, "/api/v1/app/mini-review/can-control", nil))
	if unauth.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 without token, got %d: %s", unauth.Code, unauth.Body.String())
	}

	req := httptest.NewRequest(http.MethodGet, "/api/v1/app/mini-review/can-control", nil)
	req.Header.Set("Authorization", "Bearer user-token")
	resp := httptest.NewRecorder()
	router.ServeHTTP(resp, req)

	if resp.Code != http.StatusOK {
		t.Fatalf("unexpected response %d: %s", resp.Code, resp.Body.String())
	}
	if !bytes.Contains(resp.Body.Bytes(), []byte(`"allowed":true`)) {
		t.Fatalf("expected allowed=true in response: %s", resp.Body.String())
	}
	if service.canControlActor != (sharedauth.Actor{Kind: sharedauth.ActorUser, ID: 4}) {
		t.Fatalf("unexpected actor: %+v", service.canControlActor)
	}
}

func TestUserSetReviewStatusRequiresUserActor(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router := newUserRouter(&fakeService{})
	request := httptest.NewRequest(http.MethodPut, "/api/v1/app/mini-review/review-status", bytes.NewBufferString(`{"project_code":"sumly_mini","version":"0.1.1","is_reviewing":false}`))
	request.Header.Set("Content-Type", "application/json")
	response := httptest.NewRecorder()

	router.ServeHTTP(response, request)

	if response.Code != http.StatusUnauthorized {
		t.Fatalf("expected unauthorized without token, got %d: %s", response.Code, response.Body.String())
	}
}

func TestUserSetReviewStatusPassesCommandThrough(t *testing.T) {
	gin.SetMode(gin.TestMode)
	service := &fakeService{
		status: domain.MiniReviewStatus{ProjectCode: "sumly_mini", Version: "0.1.1", VersionCode: 101, IsReviewing: false, StatusText: "已过审（小程序端切换）"},
	}
	router := newUserRouter(service)
	request := httptest.NewRequest(http.MethodPut, "/api/v1/app/mini-review/review-status", bytes.NewBufferString(`{"project_code":"sumly_mini","version":"0.1.1","is_reviewing":false}`))
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("Authorization", "Bearer user-token")
	response := httptest.NewRecorder()

	router.ServeHTTP(response, request)

	if response.Code != http.StatusOK {
		t.Fatalf("unexpected response %d: %s", response.Code, response.Body.String())
	}
	if service.setByProjectVersionCommand != (application.SetByProjectVersionCommand{
		ProjectCode: "sumly_mini", Version: "0.1.1", IsReviewing: false,
	}) {
		t.Fatalf("unexpected command: %+v", service.setByProjectVersionCommand)
	}
}

type fakeService struct {
	status                     domain.MiniReviewStatus
	canControl                 bool
	canControlActor            sharedauth.Actor
	listResult                 application.StatusListResult
	listQuery                  application.StatusListQuery
	allocateCommand            application.AllocateCommand
	setStatusCommand           application.SetStatusCommand
	setByProjectVersionCommand application.SetByProjectVersionCommand
}

func (f *fakeService) Allocate(_ context.Context, command application.AllocateCommand) (domain.MiniReviewStatus, error) {
	f.allocateCommand = command
	return f.status, nil
}

func (f *fakeService) GetReviewStatus(context.Context, string, string) (domain.MiniReviewStatus, error) {
	return f.status, nil
}

func (f *fakeService) CanControl(actor sharedauth.Actor) bool {
	f.canControlActor = actor
	return f.canControl
}

func (f *fakeService) List(_ context.Context, _ sharedauth.Actor, query application.StatusListQuery) (application.StatusListResult, error) {
	f.listQuery = query
	return f.listResult, nil
}

func (f *fakeService) SetStatus(_ context.Context, _ sharedauth.Actor, command application.SetStatusCommand) (domain.MiniReviewStatus, error) {
	f.setStatusCommand = command
	return f.status, nil
}

func (f *fakeService) SetStatusByProjectVersion(_ context.Context, _ sharedauth.Actor, command application.SetByProjectVersionCommand) (domain.MiniReviewStatus, error) {
	f.setByProjectVersionCommand = command
	return f.status, nil
}
