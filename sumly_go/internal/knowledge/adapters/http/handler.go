// Package knowledgehttp 提供黄金课堂词条的公开只读 HTTP 接口。
package knowledgehttp

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"strings"
	"time"

	"gitee.com/oryjk/sumly/sumly_go/internal/knowledge/application"
	"gitee.com/oryjk/sumly/sumly_go/internal/knowledge/domain"
	shared "gitee.com/oryjk/sumly/sumly_go/internal/shared/adapters/httpapi"
	sharedhttp "gitee.com/oryjk/sumly/sumly_go/internal/shared/http"
	"github.com/gin-gonic/gin"
)

// CacheControl 允许客户端与 CDN 缓存 5 分钟；过期后凭 ETag 条件请求可得 304。
const CacheControl = "public, max-age=300"

type Handler struct {
	query *application.Query
}

func NewHandler(query *application.Query) *Handler {
	return &Handler{query: query}
}

func (h *Handler) RegisterPublicRoutes(router gin.IRouter) {
	router.GET("/knowledge/articles", h.Articles)
}

type catalogResponse struct {
	Lang      string            `json:"lang"`
	Version   string            `json:"version"`
	UpdatedAt string            `json:"updated_at"`
	Articles  []articleResponse `json:"articles"`
}

type articleResponse struct {
	ID               string          `json:"id"`
	Category         string          `json:"category"`
	SystemImage      string          `json:"system_image"`
	Title            string          `json:"title"`
	Subtitle         string          `json:"subtitle"`
	Keywords         []string        `json:"keywords"`
	WhatTitle        string          `json:"what_title"`
	WhatItIsMD       string          `json:"what_it_is_md"`
	ExampleTitle     string          `json:"example_title"`
	ExampleBadge     *string         `json:"example_badge"`
	DefaultExampleMD string          `json:"default_example_md"`
	PointsTitle      *string         `json:"points_title"`
	Points           []pointResponse `json:"points"`
	BandsTitle       *string         `json:"bands_title"`
	BandsIntroMD     *string         `json:"bands_intro_md"`
	Bands            []bandResponse  `json:"bands"`
}

type pointResponse struct {
	ID       string `json:"id"`
	Accent   string `json:"accent"`
	Title    string `json:"title"`
	DetailMD string `json:"detail_md"`
}

type bandResponse struct {
	ID     string `json:"id"`
	Range  string `json:"range"`
	Title  string `json:"title"`
	NoteMD string `json:"note_md"`
	Tone   string `json:"tone"`
}

// Articles 返回归一后语言（中文 → zh-Hans，其余 → en）的完整目录，支持 ETag / If-None-Match。
func (h *Handler) Articles(c *gin.Context) {
	catalog, err := h.query.Articles(c.Request.Context(), c.Query("lang"))
	if err != nil {
		shared.WriteError(c, err)
		return
	}
	body, err := encode(sharedhttp.Success(newCatalogResponse(catalog)))
	if err != nil {
		shared.WriteError(c, err)
		return
	}
	sum := sha256.Sum256(body)
	etag := `"` + hex.EncodeToString(sum[:16]) + `"`
	c.Header("Cache-Control", CacheControl)
	c.Header("ETag", etag)
	if etagMatches(c.GetHeader("If-None-Match"), etag) {
		c.Status(http.StatusNotModified)
		return
	}
	c.Data(http.StatusOK, "application/json; charset=utf-8", body)
}

// encode 不转义 HTML，保证 Markdown 中的 `>` 引用块等原样可读。
func encode(v any) ([]byte, error) {
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	if err := enc.Encode(v); err != nil {
		return nil, err
	}
	return bytes.TrimRight(buf.Bytes(), "\n"), nil
}

// etagMatches 按 RFC 9110 弱比较处理 If-None-Match（支持列表与 *）。
func etagMatches(header, etag string) bool {
	for _, candidate := range strings.Split(header, ",") {
		candidate = strings.TrimSpace(candidate)
		if candidate == "*" || strings.TrimPrefix(candidate, "W/") == etag {
			return true
		}
	}
	return false
}

func newCatalogResponse(c domain.Catalog) catalogResponse {
	out := catalogResponse{
		Lang:      string(c.Lang),
		Version:   c.Version,
		UpdatedAt: c.UpdatedAt.UTC().Format(time.RFC3339),
		Articles:  make([]articleResponse, 0, len(c.Articles)),
	}
	for _, a := range c.Articles {
		article := articleResponse{
			ID: a.ID, Category: string(a.Category), SystemImage: a.SystemImage,
			Title: a.Title, Subtitle: a.Subtitle, Keywords: append([]string{}, a.Keywords...),
			WhatTitle: a.WhatTitle, WhatItIsMD: a.WhatItIsMD, ExampleTitle: a.ExampleTitle,
			ExampleBadge: optional(a.ExampleBadge), DefaultExampleMD: a.DefaultExampleMD,
			PointsTitle: optional(a.PointsTitle), BandsTitle: optional(a.BandsTitle), BandsIntroMD: optional(a.BandsIntroMD),
			Points: make([]pointResponse, 0, len(a.Points)), Bands: make([]bandResponse, 0, len(a.Bands)),
		}
		for _, p := range a.Points {
			article.Points = append(article.Points, pointResponse{ID: p.ID, Accent: string(p.Accent), Title: p.Title, DetailMD: p.DetailMD})
		}
		for _, b := range a.Bands {
			article.Bands = append(article.Bands, bandResponse{ID: b.ID, Range: b.Range, Title: b.Title, NoteMD: b.NoteMD, Tone: string(b.Tone)})
		}
		out.Articles = append(out.Articles, article)
	}
	return out
}

func optional(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}
