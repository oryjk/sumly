package bootstrap

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"regexp"
	"strings"
	"testing"

	appconfighttp "gitee.com/oryjk/sumly/sumly_go/internal/appconfig/adapters/http"
	appconfigdomain "gitee.com/oryjk/sumly/sumly_go/internal/appconfig/domain"
	userhttp "gitee.com/oryjk/sumly/sumly_go/internal/user/adapters/http"
	userdomain "gitee.com/oryjk/sumly/sumly_go/internal/user/domain"
	"github.com/gin-gonic/gin"
)

// captureAccessLog 把 gin.DefaultWriter 换成缓冲区并返回它。Logger 中间件在构造时就绑定输出，
// 所以必须在 NewRouter 之前调用；包内测试串行执行，本测试不用 t.Parallel，结束时恢复原 writer。
func captureAccessLog(t *testing.T) *bytes.Buffer {
	t.Helper()
	var buf bytes.Buffer
	original := gin.DefaultWriter
	gin.DefaultWriter = &buf
	t.Cleanup(func() { gin.DefaultWriter = original })
	return &buf
}

// accessLogVolatileFields 匹配 gin 访问日志里每次请求都不同的两个字段：时间戳与耗时。
var accessLogVolatileFields = regexp.MustCompile(`^\[GIN\] \d{4}/\d{2}/\d{2} - \d{2}:\d{2}:\d{2} \| (\d{3}) \| +\S+ \|`)

// TestAccessLogOmitsQueryString 访问日志只记路径、不记查询串：管理端用完整手机号、邮箱、openid
// 搜索时，这些标识出现在查询串里，不得进入日志。该规则对所有路由生效。
func TestAccessLogOmitsQueryString(t *testing.T) {
	gin.SetMode(gin.TestMode)
	logs := captureAccessLog(t)

	usersUC := &routerAdminUsersUseCase{}
	router := NewRouter(Dependencies{
		AppConfig: appconfighttp.NewHandler(routerAppConfigUseCase{}, appconfighttp.HandlerOptions{
			AdminAuth: routerAdminAuth{
				mustChangeByToken: map[string]appconfigdomain.AdminIdentity{
					"ready-admin-token": {UserID: 2, Username: "ops-admin", MustChangePassword: false},
				},
			},
		}),
		AdminUsers: userhttp.NewAdminHandler(usersUC),
	})
	// serve 发出请求，并返回这次请求新增的访问日志内容。
	serve := func(method, target, token string) (*httptest.ResponseRecorder, string) {
		written := logs.Len()
		req := httptest.NewRequest(method, target, nil)
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, req)
		return rec, logs.String()[written:]
	}

	// Admin searches by full phone number: the query string reaches the use case, the log keeps only the path
	const phone = "13800000001"
	search := "/api/v1/admin/users?q=" + phone + "&member=granted&limit=5"
	rec, line := serve(http.MethodGet, search, "ready-admin-token")
	if rec.Code != http.StatusOK {
		t.Fatalf("GET %s status=%d body=%s", search, rec.Code, rec.Body.String())
	}
	if usersUC.lastFilter.Query != phone || usersUC.lastFilter.Member != userdomain.AdminMemberGranted || usersUC.lastFilter.Limit != 5 {
		t.Fatalf("list use case received filter %+v, want query=%s member=granted limit=5", usersUC.lastFilter, phone)
	}
	if !strings.Contains(line, "/api/v1/admin/users") {
		t.Fatalf("access log must contain the request path, got %q", line)
	}
	for _, leaked := range []string{phone, "?", "member=granted"} {
		if strings.Contains(line, leaked) {
			t.Fatalf("access log leaked %q: %q", leaked, line)
		}
	}

	// A rejected request (401) keeps only the path as well
	rec, line = serve(http.MethodGet, search, "")
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("unauth GET %s status=%d want 401", search, rec.Code)
	}
	if !strings.Contains(line, "/api/v1/admin/users") || strings.Contains(line, phone) || strings.Contains(line, "?") {
		t.Fatalf("access log for an unauthenticated search must record the path only, got %q", line)
	}

	// A route without any auth middleware keeps only the path as well
	rec, line = serve(http.MethodGet, "/health?x=1", "")
	if rec.Code != http.StatusOK {
		t.Fatalf("GET /health?x=1 status=%d body=%s", rec.Code, rec.Body.String())
	}
	if !strings.Contains(line, "/health") || strings.Contains(line, "/health?x=1") || strings.Contains(line, "?") {
		t.Fatalf("access log for /health?x=1 must record /health only, got %q", line)
	}

	// Apart from the query string, the line matches gin's default logger (gin.Logger) field by field
	var ginDefault bytes.Buffer
	reference := gin.New()
	reference.Use(gin.LoggerWithWriter(&ginDefault))
	reference.GET("/health", func(c *gin.Context) { c.Status(http.StatusOK) })
	reference.ServeHTTP(httptest.NewRecorder(), httptest.NewRequest(http.MethodGet, "/health", nil))
	const placeholder = "[GIN] <time> | $1 | <latency> |"
	if got, want := accessLogVolatileFields.ReplaceAllString(line, placeholder), accessLogVolatileFields.ReplaceAllString(ginDefault.String(), placeholder); got != want {
		t.Fatalf("access log format differs from the gin default (query string removed):\n got: %s\nwant: %s", got, want)
	}
}
