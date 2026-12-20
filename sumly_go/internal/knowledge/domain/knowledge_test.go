package domain

import (
	"strings"
	"testing"
	"time"
)

func TestNormalizeLanguage(t *testing.T) {
	for raw, want := range map[string]Language{
		"zh-Hans": LanguageZhHans, "zh": LanguageZhHans, "ZH-hant": LanguageZhHans, "zh_CN": LanguageZhHans,
		"zh-Hant-TW": LanguageZhHans, " zh-HK ": LanguageZhHans,
		"en": LanguageEn, "en-US": LanguageEn, "en_GB": LanguageEn,
		"es": LanguageEn, "fr-FR": LanguageEn, "pt-BR": LanguageEn, "ja": LanguageEn, "ja-JP": LanguageEn,
		"": LanguageEn, "xx": LanguageEn, "zhx": LanguageEn, "-": LanguageEn,
	} {
		if got := NormalizeLanguage(raw); got != want {
			t.Errorf("NormalizeLanguage(%q) = %q, want %q", raw, got, want)
		}
	}
}

func validCatalog() Catalog {
	c := Catalog{Lang: LanguageEn, Version: "v1", UpdatedAt: time.Date(2026, 12, 20, 5, 0, 0, 0, time.UTC)}
	for _, id := range ArticleIDs() {
		c.Articles = append(c.Articles, Article{
			ID: id, Category: CategoryTechnical, SystemImage: "chart", Title: "T", Subtitle: "S", Keywords: []string{"k"},
			WhatTitle: "W", WhatItIsMD: "**What**", ExampleTitle: "E", DefaultExampleMD: "- a\n- b",
			PointsTitle: "P", Points: []Point{{ID: "p", Accent: AccentGold, Title: "PT", DetailMD: "d"}},
			BandsTitle: "B", Bands: []Band{{ID: "b", Range: "< 20", Title: "BT", NoteMD: "n", Tone: ToneCool}},
		})
	}
	return c
}

func TestValidateCatalog(t *testing.T) {
	if err := ValidateCatalog(validCatalog()); err != nil {
		t.Fatal(err)
	}
	cases := map[string]func(*Catalog){
		"language":       func(c *Catalog) { c.Lang = "ja" },
		"version":        func(c *Catalog) { c.Version = " " },
		"updated_at":     func(c *Catalog) { c.UpdatedAt = time.Time{} },
		"count":          func(c *Catalog) { c.Articles = c.Articles[1:] },
		"order":          func(c *Catalog) { c.Articles[0], c.Articles[1] = c.Articles[1], c.Articles[0] },
		"category":       func(c *Catalog) { c.Articles[2].Category = "crypto" },
		"title":          func(c *Catalog) { c.Articles[3].Title = "" },
		"markdown":       func(c *Catalog) { c.Articles[3].WhatItIsMD = "\n" },
		"keywords":       func(c *Catalog) { c.Articles[4].Keywords = nil },
		"blank keyword":  func(c *Catalog) { c.Articles[4].Keywords = []string{" "} },
		"accent":         func(c *Catalog) { c.Articles[5].Points[0].Accent = "pink" },
		"tone":           func(c *Catalog) { c.Articles[5].Bands[0].Tone = "lava" },
		"dup point":      func(c *Catalog) { c.Articles[6].Points = append(c.Articles[6].Points, c.Articles[6].Points[0]) },
		"dup band":       func(c *Catalog) { c.Articles[6].Bands = append(c.Articles[6].Bands, c.Articles[6].Bands[0]) },
		"points title":   func(c *Catalog) { c.Articles[7].PointsTitle = "" },
		"orphan title":   func(c *Catalog) { c.Articles[7].Points = nil },
		"bands title":    func(c *Catalog) { c.Articles[7].BandsTitle = "" },
		"empty note":     func(c *Catalog) { c.Articles[8].Bands[0].NoteMD = "" },
		"forbidden":      func(c *Catalog) { c.Articles[9].DefaultExampleMD = "金价必涨" },
		"forbidden kw":   func(c *Catalog) { c.Articles[9].Keywords = []string{"稳赚"} },
		"circled":        func(c *Catalog) { c.Articles[10].WhatItIsMD = "① ADX" },
		"circled band":   func(c *Catalog) { c.Articles[10].Bands[0].NoteMD = "❷ ER" },
		"circled detail": func(c *Catalog) { c.Articles[11].Points[0].DetailMD = "⑴ step" },
	}
	for name, mutate := range cases {
		c := validCatalog()
		mutate(&c)
		if err := ValidateCatalog(c); err == nil {
			t.Errorf("%s: expected validation error", name)
		}
	}
}

func TestContainsCircledNumber(t *testing.T) {
	for _, s := range []string{"①", "⑳", "⑴", "⒈", "⓪", "❶", "➓", "㉑", "㊿", "㊀"} {
		if _, ok := ContainsCircledNumber("前缀" + s); !ok {
			t.Errorf("%q should be detected", s)
		}
	}
	for _, s := range []string{"1. 第一步", "- 列表", "ADX ≥ 25 ↑", "0°–100°", "¥720/g", "×÷−"} {
		if r, ok := ContainsCircledNumber(s); ok {
			t.Errorf("%q falsely flagged %q", s, r)
		}
	}
}

func TestArticleTextsCoverAllUserFacingFields(t *testing.T) {
	a := validCatalog().Articles[0]
	a.ExampleBadge, a.BandsIntroMD = "badge", "intro"
	joined := strings.Join(ArticleTexts(a), "|")
	for _, want := range []string{"T", "S", "W", "**What**", "E", "badge", "- a", "P", "B", "intro", "k", "PT", "d", "< 20", "BT", "n"} {
		if !strings.Contains(joined, want) {
			t.Errorf("missing %q", want)
		}
	}
}
