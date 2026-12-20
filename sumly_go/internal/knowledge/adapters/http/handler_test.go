package knowledgehttp

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"gitee.com/oryjk/sumly/sumly_go/internal/knowledge/adapters/seed"
	"gitee.com/oryjk/sumly/sumly_go/internal/knowledge/application"
	"gitee.com/oryjk/sumly/sumly_go/internal/knowledge/domain"
	"github.com/gin-gonic/gin"
)

func newRouter(t *testing.T) *gin.Engine {
	t.Helper()
	gin.SetMode(gin.TestMode)
	catalog, err := seed.Load()
	if err != nil {
		t.Fatal(err)
	}
	router := gin.New()
	NewHandler(application.NewQuery(catalog)).RegisterPublicRoutes(router.Group("/api/v1/app"))
	return router
}

func get(router http.Handler, query string, header map[string]string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(http.MethodGet, "/api/v1/app/knowledge/articles"+query, nil)
	for k, v := range header {
		req.Header.Set(k, v)
	}
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	return rec
}

type envelope struct {
	Code    int    `json:"code"`
	Message string `json:"message"`
	Data    struct {
		Lang      string                       `json:"lang"`
		Version   string                       `json:"version"`
		UpdatedAt string                       `json:"updated_at"`
		Articles  []map[string]json.RawMessage `json:"articles"`
	} `json:"data"`
}

func TestArticlesNormalizesLanguageAndFallsBack(t *testing.T) {
	router := newRouter(t)
	for query, want := range map[string]string{
		"": "en", "?lang=": "en", "?lang=zh-Hans": "zh-Hans", "?lang=zh": "zh-Hans", "?lang=zh-Hant": "zh-Hans",
		"?lang=zh_CN": "zh-Hans", "?lang=en": "en", "?lang=en-US": "en", "?lang=es": "en", "?lang=fr": "en",
		"?lang=pt-BR": "en", "?lang=ja": "en", "?lang=xx": "en",
	} {
		rec := get(router, query, nil)
		if rec.Code != http.StatusOK {
			t.Fatalf("%s: %d %s", query, rec.Code, rec.Body.String())
		}
		var env envelope
		if err := json.Unmarshal(rec.Body.Bytes(), &env); err != nil {
			t.Fatal(err)
		}
		if env.Code != 0 || env.Message != "ok" || env.Data.Lang != want || env.Data.Version == "" || env.Data.UpdatedAt != "2026-12-20T05:00:00Z" || len(env.Data.Articles) != 13 {
			t.Fatalf("%s: lang=%q want %q, %d articles", query, env.Data.Lang, want, len(env.Data.Articles))
		}
	}
}

func TestArticlesContractShape(t *testing.T) {
	rec := get(newRouter(t), "?lang=zh-Hans", nil)
	if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, "application/json") {
		t.Fatalf("content-type %q", ct)
	}
	var env envelope
	if err := json.Unmarshal(rec.Body.Bytes(), &env); err != nil {
		t.Fatal(err)
	}
	fields := []string{"id", "category", "system_image", "title", "subtitle", "keywords", "what_title", "what_it_is_md",
		"example_title", "example_badge", "default_example_md", "points_title", "points", "bands_title", "bands_intro_md", "bands"}
	ids := domain.ArticleIDs()
	for i, a := range env.Data.Articles {
		if len(a) != len(fields) {
			t.Errorf("%s: %d fields", ids[i], len(a))
		}
		for _, f := range fields {
			if _, ok := a[f]; !ok {
				t.Errorf("%s: missing %s", ids[i], f)
			}
		}
		if string(a["id"]) != `"`+ids[i]+`"` {
			t.Errorf("article #%d id %s", i, a["id"])
		}
	}
	byID := map[string]map[string]json.RawMessage{}
	for i, a := range env.Data.Articles {
		byID[ids[i]] = a
	}
	// 无档位的词条：可选字段为 null、数组为 []，绝不为 null 数组。
	units := byID["gold-units"]
	if string(units["bands_intro_md"]) != "null" || string(units["bands_title"]) != "null" || string(units["bands"]) != "[]" {
		t.Fatalf("gold-units optional fields: %s %s %s", units["bands_intro_md"], units["bands_title"], units["bands"])
	}
	if string(byID["tech-rsi"]["points_title"]) != "null" || string(byID["tech-rsi"]["points"]) != "[]" {
		t.Fatal("tech-rsi points must be null/[]")
	}
	var points []map[string]string
	if err := json.Unmarshal(byID["market-regime"]["points"], &points); err != nil || len(points) != 3 || points[0]["id"] != "adx" || points[0]["accent"] != "gold" || points[0]["detail_md"] == "" {
		t.Fatalf("market-regime points: %v %v", points, err)
	}
	var bands []map[string]string
	if err := json.Unmarshal(byID["market-regime"]["bands"], &bands); err != nil || len(bands) != 4 || bands[3]["id"] != "trending_down" || bands[3]["tone"] != "cool" || bands[3]["range"] == "" {
		t.Fatalf("market-regime bands: %v %v", bands, err)
	}
	// Markdown 原样输出：不做 HTML 转义，引用块的 `>` 与列表保持可读。
	body := rec.Body.String()
	if strings.Contains(body, `\u003e`) || !strings.Contains(body, `\n\n> `) || !strings.Contains(body, `\n- **`) {
		t.Fatal("markdown must be emitted verbatim")
	}
}

func TestArticlesCachingHeadersAndConditionalGet(t *testing.T) {
	router := newRouter(t)
	first := get(router, "?lang=en", nil)
	etag := first.Header().Get("ETag")
	if first.Header().Get("Cache-Control") != "public, max-age=300" || !strings.HasPrefix(etag, `"`) || len(etag) != 34 {
		t.Fatalf("headers: %v", first.Header())
	}
	if again := get(router, "?lang=en-GB", nil); again.Header().Get("ETag") != etag || again.Body.String() != first.Body.String() {
		t.Fatal("same normalized language must yield identical body and ETag")
	}
	if zh := get(router, "?lang=zh", nil); zh.Header().Get("ETag") == etag {
		t.Fatal("different language must yield different ETag")
	}
	for _, inm := range []string{etag, "W/" + etag, `"other", ` + etag, "*"} {
		rec := get(router, "?lang=en", map[string]string{"If-None-Match": inm})
		if rec.Code != http.StatusNotModified || rec.Body.Len() != 0 || rec.Header().Get("ETag") != etag || rec.Header().Get("Cache-Control") == "" {
			t.Fatalf("If-None-Match %q: %d body=%q", inm, rec.Code, rec.Body.String())
		}
	}
	if rec := get(router, "?lang=en", map[string]string{"If-None-Match": `"stale"`}); rec.Code != http.StatusOK || rec.Body.Len() == 0 {
		t.Fatalf("stale ETag must return 200: %d", rec.Code)
	}
	if rec := get(router, "?lang=zh-Hans", map[string]string{"If-None-Match": etag}); rec.Code != http.StatusOK {
		t.Fatal("ETag from another language must not match")
	}
}

type failingReader struct{}

func (failingReader) Catalog(context.Context, domain.Language) (domain.Catalog, error) {
	return domain.Catalog{}, errors.New("storage down")
}

func TestArticlesReaderFailureReturns500WithoutCaching(t *testing.T) {
	gin.SetMode(gin.TestMode)
	router := gin.New()
	NewHandler(application.NewQuery(failingReader{})).RegisterPublicRoutes(router.Group("/api/v1/app"))
	rec := get(router, "", nil)
	if rec.Code != http.StatusInternalServerError || rec.Header().Get("ETag") != "" || rec.Header().Get("Cache-Control") != "" {
		t.Fatalf("%d %v", rec.Code, rec.Header())
	}
}
