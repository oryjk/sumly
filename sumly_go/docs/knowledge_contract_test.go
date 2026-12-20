package apidocs_test

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	apidocs "gitee.com/oryjk/sumly/sumly_go/docs"
	knowledgehttp "gitee.com/oryjk/sumly/sumly_go/internal/knowledge/adapters/http"
	knowledgeseed "gitee.com/oryjk/sumly/sumly_go/internal/knowledge/adapters/seed"
	knowledgeapp "gitee.com/oryjk/sumly/sumly_go/internal/knowledge/application"
	"github.com/getkin/kin-openapi/openapi3"
	"github.com/gin-gonic/gin"
)

// 用真实 handler 输出校验 OpenAPI 中的 KnowledgeCatalog schema，防止文档与实现漂移。
func TestKnowledgeArticlesResponseMatchesOpenAPISchema(t *testing.T) {
	gin.SetMode(gin.TestMode)
	document, err := openapi3.NewLoader().LoadFromData(apidocs.OpenAPI)
	if err != nil {
		t.Fatal(err)
	}
	schema := document.Components.Schemas["KnowledgeCatalog"]
	if schema == nil || schema.Value == nil {
		t.Fatal("KnowledgeCatalog schema missing")
	}
	catalog, err := knowledgeseed.Load()
	if err != nil {
		t.Fatal(err)
	}
	router := gin.New()
	knowledgehttp.NewHandler(knowledgeapp.NewQuery(catalog)).RegisterPublicRoutes(router.Group("/api/v1/app"))
	for _, lang := range []string{"zh-Hans", "en"} {
		rec := httptest.NewRecorder()
		router.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/v1/app/knowledge/articles?lang="+lang, nil))
		var env struct {
			Data any `json:"data"`
		}
		if rec.Code != http.StatusOK || json.Unmarshal(rec.Body.Bytes(), &env) != nil {
			t.Fatalf("%s: %d", lang, rec.Code)
		}
		if err := schema.Value.VisitJSON(env.Data); err != nil {
			t.Fatalf("%s: response violates schema: %v", lang, err)
		}
	}
}
