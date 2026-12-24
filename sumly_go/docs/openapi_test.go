package apidocs_test

import (
	"context"
	"net/http"
	"regexp"
	"sort"
	"strings"
	"testing"

	apidocs "gitee.com/oryjk/sumly/sumly_go/docs"
	analyticshttp "gitee.com/oryjk/sumly/sumly_go/internal/analytics/adapters/http"
	appconfighttp "gitee.com/oryjk/sumly/sumly_go/internal/appconfig/adapters/http"
	authhttp "gitee.com/oryjk/sumly/sumly_go/internal/auth/adapters/http"
	authapp "gitee.com/oryjk/sumly/sumly_go/internal/auth/application"
	"gitee.com/oryjk/sumly/sumly_go/internal/bootstrap"
	feedbackhttp "gitee.com/oryjk/sumly/sumly_go/internal/feedback/adapters/http"
	holdingshttp "gitee.com/oryjk/sumly/sumly_go/internal/holdings/adapters/http"
	knowledgehttp "gitee.com/oryjk/sumly/sumly_go/internal/knowledge/adapters/http"
	macrohttp "gitee.com/oryjk/sumly/sumly_go/internal/macro/adapters/http"
	markethttp "gitee.com/oryjk/sumly/sumly_go/internal/market/adapters/http"
	membershiphttp "gitee.com/oryjk/sumly/sumly_go/internal/membership/adapters/http"
	minireviewhttp "gitee.com/oryjk/sumly/sumly_go/internal/minireview/adapters/http"
	notificationhttp "gitee.com/oryjk/sumly/sumly_go/internal/notifications/adapters/http"
	notificationapp "gitee.com/oryjk/sumly/sumly_go/internal/notifications/application"
	userhttp "gitee.com/oryjk/sumly/sumly_go/internal/user/adapters/http"
	"github.com/getkin/kin-openapi/openapi3"
	"github.com/gin-gonic/gin"
)

var ginParamPattern = regexp.MustCompile(`:([^/]+)`)

func ginPathToOpenAPI(path string) string {
	return ginParamPattern.ReplaceAllString(path, `{$1}`)
}

func isIgnoredDocRoute(method, path string) bool {
	if method == http.MethodOptions || method == http.MethodHead {
		return true
	}
	switch {
	case path == "/api/docs" || strings.HasPrefix(path, "/api/docs/"):
		return true
	case path == "/api/openapi.yaml" || path == "/api/v1/openapi.yaml":
		return true
	case path == "/api/v1/app/auth/dev/login":
		// 仅本地联调且生产环境明确禁启的测试端点
		return true
	default:
		return false
	}
}

func TestEmbeddedOpenAPISpecIsValidAndCoversAllRouterRoutes(t *testing.T) {
	gin.SetMode(gin.TestMode)

	loader := openapi3.NewLoader()
	document, err := loader.LoadFromData(apidocs.OpenAPI)
	if err != nil {
		t.Fatalf("load embedded OpenAPI spec: %v", err)
	}
	if err := document.Validate(context.Background()); err != nil {
		t.Fatalf("validate OpenAPI spec: %v", err)
	}

	nativeHandler := authhttp.NewNativeHandler(authapp.Accounts{}, authapp.Sessions{}, &authapp.WechatSessions{})
	nativeHandler.EnableChanlunBridge(nil)

	router := bootstrap.NewRouter(bootstrap.Dependencies{
		Holdings:          holdingshttp.NewHandler(nil),
		NativeAuth:        nativeHandler,
		GoldInstruments:   markethttp.NewInstrumentsHandler(nil),
		Knowledge:         knowledgehttp.NewHandler(nil),
		MarketAdminStatus: markethttp.NewAdminStatusHandler(nil),
		AuthMiddleware:    &authhttp.Middleware{},
		UserAuth:          authhttp.NewHandler(nil, nil),
		AppUsers:          userhttp.NewAppHandler(nil),
		GoldMarket:        markethttp.NewHandler(nil),
		GoldSync:          markethttp.NewSyncHandler(nil),
		GoldHistory:       markethttp.NewHistoryHandler(nil),
		Notifications:     notificationhttp.NewHandler(notificationapp.HoldingAlerts{}),
		Macro:             macrohttp.NewHandler(nil),
		MacroAdmin:        macrohttp.NewAdminHandler(nil),
		AppConfig:         appconfighttp.NewHandler(nil, appconfighttp.HandlerOptions{}),
		Feedback:          feedbackhttp.NewHandler(nil, feedbackhttp.HandlerOptions{}),
		Analytics:         analyticshttp.NewHandler(nil),
		Membership:        membershiphttp.NewHandler(nil),
		MiniReview:        minireviewhttp.NewHandler(nil, ""),
		AdminUsers:        userhttp.NewAdminHandler(nil),
	})

	var missing []string
	seen := make(map[string]struct{})
	for _, route := range router.Routes() {
		if isIgnoredDocRoute(route.Method, route.Path) {
			continue
		}
		oaPath := ginPathToOpenAPI(route.Path)
		key := route.Method + " " + oaPath
		if _, dup := seen[key]; dup {
			continue
		}
		seen[key] = struct{}{}

		item := document.Paths.Find(oaPath)
		if item == nil {
			missing = append(missing, key+" (missing path)")
			continue
		}
		if item.GetOperation(route.Method) == nil {
			missing = append(missing, key+" (missing method)")
		}
	}

	if len(missing) > 0 {
		sort.Strings(missing)
		t.Fatalf("OpenAPI spec is missing %d registered router routes:\n  %s", len(missing), strings.Join(missing, "\n  "))
	}
}
