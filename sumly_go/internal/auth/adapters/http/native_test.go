package authhttp

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"gitee.com/oryjk/sumly/sumly_go/internal/auth/application"
	"gitee.com/oryjk/sumly/sumly_go/internal/auth/domain"
	"github.com/gin-gonic/gin"
)

func TestNativeContractDisabledAndBounded(t *testing.T) {
	gin.SetMode(gin.TestMode)
	r := gin.New()
	h := NewNativeHandler(application.Accounts{}, application.Sessions{}, nil)
	h.RegisterRoutes(r.Group("/api/v1/app"))
	for _, tc := range []struct {
		method, path, body string
		status             int
	}{
		{"GET", "/capabilities", "", 200}, {"POST", "/phone/code", `{"phone_number":"13800138000"}`, 503},
		{"POST", "/email/register", `{"email":"a@example.com","password":"abcdefghijkl","code":"123456"}`, 503},
		{"POST", "/apple/challenge", `{}`, 503}, {"GET", "/me", "", 401}, {"DELETE", "/account", `{"confirmation":"DELETE"}`, 401},
		{"POST", "/apple/reauthenticate/challenge", `{}`, 401},
		{"POST", "/apple/reauthenticate", `{"challenge_id":"test","identity_token":"fake","authorization_code":"fake"}`, 401},
		{"POST", "/google/challenge", `{}`, 503},
		{"POST", "/google/challenge", `null`, 422},
		{"POST", "/google/challenge", `{}{}`, 422},
		{"POST", "/google/login", `{"challenge_id":"test","identity_token":"fake"}`, 503},
		{"POST", "/google/login", `{"email":"a@example.com"}`, 422},
		{"POST", "/google/link", `{"challenge_id":"test","identity_token":"fake"}`, 401},
		{"POST", "/google/reauthenticate/challenge", `{}`, 401},
		{"POST", "/google/reauthenticate", `{"challenge_id":"test","identity_token":"fake"}`, 401},
		{"POST", "/email/link/code", `{"email":"a@example.com"}`, 401},
		{"POST", "/email/link", `{"email":"a@example.com","password":"abcdefghijkl","code":"123456"}`, 401},
		{"POST", "/phone/login", strings.Repeat("x", 40000), 422},
	} {
		w := httptest.NewRecorder()
		req := httptest.NewRequest(tc.method, "/api/v1/app/auth"+tc.path, strings.NewReader(tc.body))
		req.Header.Set("Content-Type", "application/json")
		r.ServeHTTP(w, req)
		if w.Code != tc.status {
			t.Fatalf("%s %s: %d %s", tc.method, tc.path, w.Code, w.Body.String())
		}
		if tc.path == "/capabilities" && w.Body.String() != `{"code":0,"message":"ok","data":{"apple":false,"wechat":false,"phone":false,"email":false}}` {
			t.Fatal(w.Body.String())
		}
	}
	_ = http.MethodPost
}

func TestNativeLinkProofFailureKeepsBearerAuthenticated(t *testing.T) {
	gin.SetMode(gin.TestMode)
	w := httptest.NewRecorder()
	c, _ := gin.CreateTestContext(w)
	nativeError(c, domain.ErrLinkProof)
	if w.Code != http.StatusUnprocessableEntity {
		t.Fatalf("link proof error produced %d, want 422", w.Code)
	}
}

func TestNativeReauthenticationMismatchResponse(t *testing.T) {
	gin.SetMode(gin.TestMode)
	for _, err := range []error{domain.ErrAccountMismatch, domain.ErrAppleAccountMismatch} {
		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		nativeError(c, err)
		if w.Code != http.StatusConflict || !strings.Contains(w.Body.String(), err.Error()) {
			t.Fatalf("unexpected mismatch response: %d %s", w.Code, w.Body.String())
		}
	}
}

func TestNativeClientChannelRecorderCallback(t *testing.T) {
	gin.SetMode(gin.TestMode)
	var calls int
	var gotUserID int64
	var gotChannel string
	var returnErr error

	h := NewNativeHandler(application.Accounts{}, application.Sessions{}, nil)
	h.SetClientChannelRecorder(func(_ context.Context, userID int64, rawChannel string) error {
		calls++
		gotUserID = userID
		gotChannel = rawChannel
		return returnErr
	})

	invoke := func(header string, data any) {
		w := httptest.NewRecorder()
		c, _ := gin.CreateTestContext(w)
		req := httptest.NewRequest(http.MethodPost, "/api/v1/app/auth/email/login", nil)
		if header != "" {
			req.Header.Set("X-App-Channel", header)
		}
		c.Request = req
		h.recordClientChannelFromResponse(context.Background(), c, data)
	}

	// LoginResult triggers callback
	invoke("appstore", domain.LoginResult{User: domain.User{ID: 101}})
	if calls != 1 || gotUserID != 101 || gotChannel != "appstore" {
		t.Fatalf("after LoginResult: calls=%d user=%d channel=%q", calls, gotUserID, gotChannel)
	}

	// domain.User (/me) triggers callback even if callback errors (must not panic or block)
	returnErr = errors.New("db down")
	invoke("  debug ", domain.User{ID: 202})
	if calls != 2 || gotUserID != 202 || gotChannel != "debug" {
		t.Fatalf("after User: calls=%d user=%d channel=%q", calls, gotUserID, gotChannel)
	}

	// Missing header or non-user response does not call callback
	invoke("", domain.User{ID: 202})
	invoke("testflight", domain.Challenge{ID: "ch"})
	if calls != 2 {
		t.Fatalf("calls = %d, want 2", calls)
	}
}
