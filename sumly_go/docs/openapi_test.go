package apidocs_test

import (
	"context"
	"testing"

	apidocs "gitee.com/oryjk/sumly/sumly_go/docs"
	"github.com/getkin/kin-openapi/openapi3"
)

func TestEmbeddedOpenAPISpecIsValid(t *testing.T) {
	loader := openapi3.NewLoader()
	document, err := loader.LoadFromData(apidocs.OpenAPI)
	if err != nil {
		t.Fatalf("load embedded OpenAPI spec: %v", err)
	}
	if err := document.Validate(context.Background()); err != nil {
		t.Fatalf("validate OpenAPI spec: %v", err)
	}
	for _, path := range []string{
		"/health",
		"/api/v1/app/holdings",
		"/api/v1/app/market/gold/history",
		"/api/v1/app/market/gold/sync",
		"/api/v1/app/auth/wechat/login",
		"/api/v1/app/auth/apple/challenge",
		"/api/v1/app/auth/apple/login",
		"/api/v1/app/auth/apple/reauthenticate/challenge",
		"/api/v1/app/auth/apple/reauthenticate",
		"/api/v1/app/auth/apple/notifications",
		"/api/v1/app/auth/google/challenge",
		"/api/v1/app/auth/google/login",
		"/api/v1/app/auth/google/link",
		"/api/v1/app/auth/google/reauthenticate/challenge",
		"/api/v1/app/auth/google/reauthenticate",
		"/api/v1/app/auth/phone/code",
		"/api/v1/app/auth/phone/login",
		"/api/v1/app/auth/email/code",
		"/api/v1/app/auth/email/register",
		"/api/v1/app/auth/email/login",
		"/api/v1/app/auth/email/reset-password",
		"/api/v1/app/auth/email/link/code",
		"/api/v1/app/auth/email/link",
		"/api/v1/app/auth/refresh",
		"/api/v1/app/auth/logout",
		"/api/v1/app/auth/me",
		"/api/v1/app/auth/account",
		"/api/v1/app/auth/capabilities",
		"/api/v1/app/users/me",
		"/api/v1/app/macro/temperature",
		"/api/v1/app/macro/temperature/history",
		"/api/v1/app/macro/treasury",
		"/api/v1/app/macro/indicators",
		"/api/v1/app/macro/indicators/{series_id}",
		"/api/v1/app/macro/cot/gold",
		"/api/v1/app/macro/sync/status",
		"/api/v1/internal/macro/strategy-brief",
		"/api/v1/admin/users",
		"/api/v1/admin/users/{id}",
		"/api/v1/admin/users/{id}/membership-grant",
		"/api/v1/admin/users/{id}/membership-grant/revoke",
	} {
		if document.Paths.Find(path) == nil {
			t.Fatalf("OpenAPI spec is missing path %s", path)
		}
	}
}
