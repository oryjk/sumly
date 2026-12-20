// Package seed 以 go:embed 内嵌的多语言 JSON 资产实现黄金课堂只读目录。
package seed

import (
	"bytes"
	"context"
	"embed"
	"encoding/json"
	"fmt"
	"time"

	"gitee.com/oryjk/sumly/sumly_go/internal/knowledge/domain"
	"gitee.com/oryjk/sumly/sumly_go/internal/knowledge/ports"
)

//go:embed data/*.json
var assets embed.FS

type fileDTO struct {
	Version   string       `json:"version"`
	UpdatedAt time.Time    `json:"updated_at"`
	Articles  []articleDTO `json:"articles"`
}

type articleDTO struct {
	ID               string     `json:"id"`
	Category         string     `json:"category"`
	SystemImage      string     `json:"system_image"`
	Title            string     `json:"title"`
	Subtitle         string     `json:"subtitle"`
	Keywords         []string   `json:"keywords"`
	WhatTitle        string     `json:"what_title"`
	WhatItIsMD       string     `json:"what_it_is_md"`
	ExampleTitle     string     `json:"example_title"`
	ExampleBadge     *string    `json:"example_badge"`
	DefaultExampleMD string     `json:"default_example_md"`
	PointsTitle      *string    `json:"points_title"`
	Points           []pointDTO `json:"points"`
	BandsTitle       *string    `json:"bands_title"`
	BandsIntroMD     *string    `json:"bands_intro_md"`
	Bands            []bandDTO  `json:"bands"`
}

type pointDTO struct {
	ID       string `json:"id"`
	Accent   string `json:"accent"`
	Title    string `json:"title"`
	DetailMD string `json:"detail_md"`
}

type bandDTO struct {
	ID     string `json:"id"`
	Range  string `json:"range"`
	Title  string `json:"title"`
	NoteMD string `json:"note_md"`
	Tone   string `json:"tone"`
}

// Catalog 是启动时一次性解析并校验完毕的不可变目录，读取并发安全。
type Catalog struct {
	byLang map[domain.Language]domain.Catalog
}

// Load 解析全部语言资产；任一语言缺失、JSON 非法或内容校验失败都会返回错误（启动即失败）。
func Load() (*Catalog, error) {
	c := &Catalog{byLang: make(map[domain.Language]domain.Catalog)}
	for _, lang := range domain.SupportedLanguages() {
		raw, err := assets.ReadFile("data/" + string(lang) + ".json")
		if err != nil {
			return nil, fmt.Errorf("knowledge seed %s: %w", lang, err)
		}
		catalog, err := Parse(lang, raw)
		if err != nil {
			return nil, err
		}
		c.byLang[lang] = catalog
	}
	return c, nil
}

// Parse 严格解码单个语言资产（拒绝未知字段）并执行领域校验。
func Parse(lang domain.Language, raw []byte) (domain.Catalog, error) {
	decoder := json.NewDecoder(bytes.NewReader(raw))
	decoder.DisallowUnknownFields()
	var file fileDTO
	if err := decoder.Decode(&file); err != nil {
		return domain.Catalog{}, fmt.Errorf("knowledge seed %s: decode: %w", lang, err)
	}
	catalog := domain.Catalog{Lang: lang, Version: file.Version, UpdatedAt: file.UpdatedAt.UTC()}
	for _, a := range file.Articles {
		catalog.Articles = append(catalog.Articles, a.toDomain())
	}
	if err := domain.ValidateCatalog(catalog); err != nil {
		return domain.Catalog{}, fmt.Errorf("knowledge seed: %w", err)
	}
	return catalog, nil
}

func (c *Catalog) Catalog(_ context.Context, lang domain.Language) (domain.Catalog, error) {
	catalog, ok := c.byLang[lang]
	if !ok {
		return domain.Catalog{}, ports.ErrCatalogNotFound
	}
	return catalog, nil
}

func (a articleDTO) toDomain() domain.Article {
	out := domain.Article{
		ID: a.ID, Category: domain.Category(a.Category), SystemImage: a.SystemImage,
		Title: a.Title, Subtitle: a.Subtitle, Keywords: append([]string(nil), a.Keywords...),
		WhatTitle: a.WhatTitle, WhatItIsMD: a.WhatItIsMD, ExampleTitle: a.ExampleTitle,
		ExampleBadge: deref(a.ExampleBadge), DefaultExampleMD: a.DefaultExampleMD,
		PointsTitle: deref(a.PointsTitle), BandsTitle: deref(a.BandsTitle), BandsIntroMD: deref(a.BandsIntroMD),
		Points: make([]domain.Point, 0, len(a.Points)), Bands: make([]domain.Band, 0, len(a.Bands)),
	}
	for _, p := range a.Points {
		out.Points = append(out.Points, domain.Point{ID: p.ID, Accent: domain.Accent(p.Accent), Title: p.Title, DetailMD: p.DetailMD})
	}
	for _, b := range a.Bands {
		out.Bands = append(out.Bands, domain.Band{ID: b.ID, Range: b.Range, Title: b.Title, NoteMD: b.NoteMD, Tone: domain.Tone(b.Tone)})
	}
	return out
}

func deref(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}
