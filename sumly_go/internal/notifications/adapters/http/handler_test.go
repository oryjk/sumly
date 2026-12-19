package http

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"gitee.com/oryjk/sumly/sumly_go/internal/notifications/application"
	"gitee.com/oryjk/sumly/sumly_go/internal/notifications/domain"
	"github.com/gin-gonic/gin"
)

func TestHandlerReturns413OnOversizedBodies(t *testing.T) {
	gin.SetMode(gin.TestMode)
	h := NewHandler(application.HoldingAlerts{})
	router := gin.New()
	h.RegisterRoutes(router.Group("/api/v1/app"))

	// Oversized grants body (> 16 KiB) -> 413
	bigGrantBody := `{"js_code":"` + strings.Repeat("a", maxGrantBodyBytes+128) + `","device_id":"11111111-1111-1111-1111-111111111111","template_id":"t"}`
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/v1/app/notifications/holding/grants", strings.NewReader(bigGrantBody)))
	if rec.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("oversized grants status=%d want 413 body=%s", rec.Code, rec.Body.String())
	}

	// Oversized evaluate body (> 4 MiB) -> 413
	bigEvalBody := `{"device_id":"11111111-1111-1111-1111-111111111111","request_id":"` + strings.Repeat("b", domain.MaxBytes+128) + `"}`
	evalReq := httptest.NewRequest(http.MethodPost, "/api/v1/app/notifications/holding/evaluate?workspace=guest", strings.NewReader(bigEvalBody))
	evalReq.Header.Set(GrantHeader, "some-grant-token")
	evalRec := httptest.NewRecorder()
	router.ServeHTTP(evalRec, evalReq)
	if evalRec.Code != http.StatusRequestEntityTooLarge {
		t.Fatalf("oversized evaluate status=%d want 413 body=%s", evalRec.Code, evalRec.Body.String())
	}
}
