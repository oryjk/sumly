// Package domain 定义黄金课堂（科普词条）的纯业务模型、语言归一与内容合规校验。
package domain

import (
	"fmt"
	"strings"
	"time"
	"unicode"
)

// Language 是黄金课堂内容支持的语言标识（与 iOS AppLanguage.rawValue 对齐）。
// 当前只维护简体中文与英文两套内容。
type Language string

const (
	LanguageZhHans Language = "zh-Hans"
	LanguageEn     Language = "en"
	// DefaultLanguage 是非中文、未知或缺省语言的回退目标。
	DefaultLanguage = LanguageEn
)

// SupportedLanguages 按固定顺序列出全部支持语言。
func SupportedLanguages() []Language {
	return []Language{LanguageZhHans, LanguageEn}
}

// NormalizeLanguage 把任意中文标签（`zh` / `zh-Hans` / `zh-Hant` / `zh_CN` 等）归一为 zh-Hans，
// 其余任意语言（含 es / fr / pt / ja）、空值或未知值统一回退 en。
func NormalizeLanguage(raw string) Language {
	tag := strings.ToLower(strings.TrimSpace(strings.ReplaceAll(raw, "_", "-")))
	if primary, _, _ := strings.Cut(tag, "-"); primary == "zh" {
		return LanguageZhHans
	}
	return DefaultLanguage
}

// Category 是文章分类，取值与 iOS GoldKnowledgeCategory 一致。
type Category string

const (
	CategoryMarket      Category = "market"
	CategoryTechnical   Category = "technical"
	CategoryMacro       Category = "macro"
	CategoryPositioning Category = "positioning"
	CategoryHoldings    Category = "holdings"
)

// Accent 是要点强调色令牌。
type Accent string

const (
	AccentGold      Accent = "gold"
	AccentUp        Accent = "up"
	AccentDown      Accent = "down"
	AccentSecondary Accent = "secondary"
	AccentTertiary  Accent = "tertiary"
)

// Tone 是档位冷热色令牌。
type Tone string

const (
	ToneCool    Tone = "cool"
	ToneNeutral Tone = "neutral"
	ToneWarm    Tone = "warm"
	ToneHot     Tone = "hot"
)

// ArticleIDs 是 13 篇文章的固定顺序，与 iOS GoldKnowledgeCatalog.ArticleID 对齐。
func ArticleIDs() []string {
	return []string{
		"cftc-cot", "shanghai-premium", "gold-units",
		"tech-ma", "tech-boll", "tech-macd", "tech-rsi", "tech-kdj", "market-regime",
		"real-yield-10y", "us-debt-fiscal", "gold-temperature", "true-breakeven",
	}
}

// Point 是文章中的单个要点；DetailMD 为 Markdown 正文。
type Point struct {
	ID       string
	Accent   Accent
	Title    string
	DetailMD string
}

// Band 是区间/档位说明；NoteMD 为 Markdown 正文。
type Band struct {
	ID     string
	Range  string
	Title  string
	NoteMD string
	Tone   Tone
}

// Article 是一篇黄金课堂词条。带 MD 后缀的字段为 Markdown；ExampleBadge、PointsTitle、
// BandsTitle、BandsIntroMD 为空字符串表示缺省。
type Article struct {
	ID               string
	Category         Category
	SystemImage      string
	Title            string
	Subtitle         string
	Keywords         []string
	WhatTitle        string
	WhatItIsMD       string
	ExampleTitle     string
	ExampleBadge     string
	DefaultExampleMD string
	PointsTitle      string
	Points           []Point
	BandsTitle       string
	BandsIntroMD     string
	Bands            []Band
}

// Catalog 是某一语言下的完整词条目录。
type Catalog struct {
	Lang      Language
	Version   string
	UpdatedAt time.Time
	Articles  []Article
}

// ForbiddenPhrases 是任何语言内容都不得出现的引导性/承诺性用语。
func ForbiddenPhrases() []string {
	return []string{"建议买入", "建议卖出", "立即抄底", "赶紧逃顶", "稳赚", "必涨", "必跌"}
}

// ValidateCatalog 校验目录完整性：13 篇顺序固定、必填字段非空、枚举合法、
// 要点/档位 ID 唯一、正文无禁词与圆圈数字。
func ValidateCatalog(c Catalog) error {
	if c.Lang != LanguageZhHans && c.Lang != LanguageEn {
		return fmt.Errorf("unsupported language %q", c.Lang)
	}
	if strings.TrimSpace(c.Version) == "" || c.UpdatedAt.IsZero() {
		return fmt.Errorf("%s: version and updated_at are required", c.Lang)
	}
	ids := ArticleIDs()
	if len(c.Articles) != len(ids) {
		return fmt.Errorf("%s: want %d articles, got %d", c.Lang, len(ids), len(c.Articles))
	}
	for i, a := range c.Articles {
		if a.ID != ids[i] {
			return fmt.Errorf("%s: article #%d id %q, want %q", c.Lang, i, a.ID, ids[i])
		}
		if err := validateArticle(a); err != nil {
			return fmt.Errorf("%s/%s: %w", c.Lang, a.ID, err)
		}
	}
	return nil
}

func validateArticle(a Article) error {
	switch a.Category {
	case CategoryMarket, CategoryTechnical, CategoryMacro, CategoryPositioning, CategoryHoldings:
	default:
		return fmt.Errorf("invalid category %q", a.Category)
	}
	required := map[string]string{
		"system_image": a.SystemImage, "title": a.Title, "subtitle": a.Subtitle, "what_title": a.WhatTitle,
		"what_it_is_md": a.WhatItIsMD, "example_title": a.ExampleTitle, "default_example_md": a.DefaultExampleMD,
	}
	for name, v := range required {
		if strings.TrimSpace(v) == "" {
			return fmt.Errorf("%s is required", name)
		}
	}
	if len(a.Keywords) == 0 {
		return fmt.Errorf("keywords are required")
	}
	for _, k := range a.Keywords {
		if strings.TrimSpace(k) == "" {
			return fmt.Errorf("blank keyword")
		}
	}
	if (len(a.Points) > 0) != (strings.TrimSpace(a.PointsTitle) != "") {
		return fmt.Errorf("points_title and points must be both present or both absent")
	}
	if len(a.Bands) > 0 && strings.TrimSpace(a.BandsTitle) == "" {
		return fmt.Errorf("bands_title is required when bands exist")
	}
	seen := map[string]bool{}
	for _, p := range a.Points {
		switch p.Accent {
		case AccentGold, AccentUp, AccentDown, AccentSecondary, AccentTertiary:
		default:
			return fmt.Errorf("point %q: invalid accent %q", p.ID, p.Accent)
		}
		if p.ID == "" || seen[p.ID] || strings.TrimSpace(p.Title) == "" || strings.TrimSpace(p.DetailMD) == "" {
			return fmt.Errorf("point %q: id must be unique and title/detail_md non-empty", p.ID)
		}
		seen[p.ID] = true
	}
	seen = map[string]bool{}
	for _, b := range a.Bands {
		switch b.Tone {
		case ToneCool, ToneNeutral, ToneWarm, ToneHot:
		default:
			return fmt.Errorf("band %q: invalid tone %q", b.ID, b.Tone)
		}
		if b.ID == "" || seen[b.ID] || strings.TrimSpace(b.Range) == "" || strings.TrimSpace(b.Title) == "" || strings.TrimSpace(b.NoteMD) == "" {
			return fmt.Errorf("band %q: id must be unique and range/title/note_md non-empty", b.ID)
		}
		seen[b.ID] = true
	}
	for _, text := range ArticleTexts(a) {
		if phrase, ok := ContainsForbiddenPhrase(text); ok {
			return fmt.Errorf("forbidden phrase %q", phrase)
		}
		if r, ok := ContainsCircledNumber(text); ok {
			return fmt.Errorf("circled number %q: use Markdown lists instead", r)
		}
	}
	return nil
}

// ArticleTexts 返回文章全部面向用户的文本，供合规扫描与搜索使用。
func ArticleTexts(a Article) []string {
	out := []string{a.Title, a.Subtitle, a.WhatTitle, a.WhatItIsMD, a.ExampleTitle, a.ExampleBadge,
		a.DefaultExampleMD, a.PointsTitle, a.BandsTitle, a.BandsIntroMD}
	out = append(out, a.Keywords...)
	for _, p := range a.Points {
		out = append(out, p.Title, p.DetailMD)
	}
	for _, b := range a.Bands {
		out = append(out, b.Range, b.Title, b.NoteMD)
	}
	return out
}

// ContainsForbiddenPhrase 报告文本中出现的第一个禁词。
func ContainsForbiddenPhrase(text string) (string, bool) {
	for _, phrase := range ForbiddenPhrases() {
		if strings.Contains(text, phrase) {
			return phrase, true
		}
	}
	return "", false
}

// ContainsCircledNumber 报告文本中出现的第一个圆圈/括号序号符号（①②、❶、⑴、㉑ 等）。
func ContainsCircledNumber(text string) (rune, bool) {
	for _, r := range text {
		if isCircledNumber(r) {
			return r, true
		}
	}
	return 0, false
}

func isCircledNumber(r rune) bool {
	switch {
	case r >= 0x2460 && r <= 0x24FF: // Enclosed Alphanumerics：①–⑳、⑴、⒈、Ⓐ、⓪ 等
		return true
	case r >= 0x2776 && r <= 0x2793: // Dingbat 负形/无衬线圆圈数字 ❶–➓
		return true
	case r >= 0x3251 && r <= 0x325F, r >= 0x32B1 && r <= 0x32BF: // ㉑–㉟、㊱–㊿
		return true
	case r == 0x3280 || (r > 0x3280 && r <= 0x3289): // ㊀–㊉
		return true
	}
	return unicode.Is(unicode.No, r) && r >= 0x1F100 && r <= 0x1F10C // 🄀–🄌
}
