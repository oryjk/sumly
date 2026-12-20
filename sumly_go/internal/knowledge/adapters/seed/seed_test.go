package seed

import (
	"context"
	"errors"
	"strings"
	"testing"
	"unicode"

	"gitee.com/oryjk/sumly/sumly_go/internal/knowledge/domain"
	"gitee.com/oryjk/sumly/sumly_go/internal/knowledge/ports"
)

func loadLang(t *testing.T, lang domain.Language) domain.Catalog {
	t.Helper()
	raw, err := assets.ReadFile("data/" + string(lang) + ".json")
	if err != nil {
		t.Fatalf("missing asset: %v", err)
	}
	catalog, err := Parse(lang, raw)
	if err != nil {
		t.Fatal(err)
	}
	return catalog
}

// TestSeedCatalog 按语言拆分子测试，可单独运行：go test ./internal/knowledge/adapters/seed -run 'TestSeedCatalog/en'
func TestSeedCatalog(t *testing.T) {
	reference := loadLang(t, domain.LanguageZhHans)
	for _, lang := range domain.SupportedLanguages() {
		t.Run(string(lang), func(t *testing.T) {
			catalog := loadLang(t, lang)
			if catalog.Version != reference.Version {
				t.Errorf("version %q differs from zh-Hans %q", catalog.Version, reference.Version)
			}
			for i, a := range catalog.Articles {
				assertSameShape(t, reference.Articles[i], a)
				for _, md := range markdownFields(a) {
					assertReadableMarkdown(t, lang, a.ID, md)
				}
				if lang == domain.LanguageEn {
					for _, text := range domain.ArticleTexts(a) {
						if containsHan(text) {
							t.Errorf("%s: untranslated Chinese text %q", a.ID, text)
						}
					}
				}
			}
		})
	}
}

func assertSameShape(t *testing.T, ref, got domain.Article) {
	t.Helper()
	if got.ID != ref.ID || got.Category != ref.Category || got.SystemImage != ref.SystemImage {
		t.Errorf("%s: id/category/system_image must match zh-Hans", got.ID)
	}
	if (got.ExampleBadge == "") != (ref.ExampleBadge == "") || (got.BandsIntroMD == "") != (ref.BandsIntroMD == "") ||
		(got.PointsTitle == "") != (ref.PointsTitle == "") || (got.BandsTitle == "") != (ref.BandsTitle == "") {
		t.Errorf("%s: optional field presence must match zh-Hans", got.ID)
	}
	if len(got.Points) != len(ref.Points) || len(got.Bands) != len(ref.Bands) {
		t.Fatalf("%s: points/bands count must match zh-Hans", got.ID)
	}
	for i := range got.Points {
		if got.Points[i].ID != ref.Points[i].ID || got.Points[i].Accent != ref.Points[i].Accent {
			t.Errorf("%s: point #%d id/accent must match zh-Hans", got.ID, i)
		}
	}
	for i := range got.Bands {
		if got.Bands[i].ID != ref.Bands[i].ID || got.Bands[i].Tone != ref.Bands[i].Tone {
			t.Errorf("%s: band #%d id/tone must match zh-Hans", got.ID, i)
		}
	}
}

func markdownFields(a domain.Article) []string {
	out := []string{a.WhatItIsMD, a.DefaultExampleMD}
	if a.BandsIntroMD != "" {
		out = append(out, a.BandsIntroMD)
	}
	for _, p := range a.Points {
		out = append(out, p.DetailMD)
	}
	for _, b := range a.Bands {
		out = append(out, b.NoteMD)
	}
	return out
}

// assertReadableMarkdown 落实排版要求：普通段落最多 3 句、列表用 Markdown 标记而非「•」，
// 不使用单换行硬折行（段落之间用空行分隔）。
func assertReadableMarkdown(t *testing.T, lang domain.Language, id, md string) {
	t.Helper()
	if strings.TrimSpace(md) != md {
		t.Errorf("%s: markdown has leading/trailing whitespace: %q", id, md)
	}
	for _, block := range strings.Split(md, "\n\n") {
		lines := strings.Split(block, "\n")
		for _, line := range lines {
			if strings.HasPrefix(strings.TrimSpace(line), "•") {
				t.Errorf("%s: use '-' Markdown list instead of '•': %q", id, line)
			}
		}
		if isListBlock(lines) {
			continue
		}
		if len(lines) > 1 {
			t.Errorf("%s: paragraph must not contain hard line breaks: %q", id, block)
		}
		if n := sentenceCount(block); n > 3 {
			t.Errorf("%s (%s): paragraph has %d sentences (max 3): %q", id, lang, n, block)
		}
	}
}

func isListBlock(lines []string) bool {
	for _, line := range lines {
		if !isListItem(line) {
			return false
		}
	}
	return true
}

func isListItem(line string) bool {
	if strings.HasPrefix(line, "- ") {
		return true
	}
	digits := 0
	for digits < len(line) && line[digits] >= '0' && line[digits] <= '9' {
		digits++
	}
	return digits > 0 && strings.HasPrefix(line[digits:], ". ")
}

func sentenceCount(text string) int {
	text = strings.TrimPrefix(text, "> ")
	n := 0
	runes := []rune(text)
	for i, r := range runes {
		switch r {
		case '。', '！', '？':
			n++
		case '.', '!', '?':
			if i == len(runes)-1 || runes[i+1] == ' ' {
				n++
			}
		}
	}
	if n == 0 {
		return 1
	}
	return n
}

func containsHan(s string) bool {
	for _, r := range s {
		if unicode.Is(unicode.Han, r) {
			return true
		}
	}
	return false
}

func TestLoadServesAllLanguagesAndRejectsUnknown(t *testing.T) {
	c, err := Load()
	if err != nil {
		t.Fatal(err)
	}
	for _, lang := range domain.SupportedLanguages() {
		got, err := c.Catalog(context.Background(), lang)
		if err != nil || got.Lang != lang || len(got.Articles) != 13 {
			t.Fatalf("%s: %v %d", lang, err, len(got.Articles))
		}
	}
	if _, err := c.Catalog(context.Background(), "de"); !errors.Is(err, ports.ErrCatalogNotFound) {
		t.Fatalf("unknown language: %v", err)
	}
}

func TestParseRejectsInvalidAssets(t *testing.T) {
	valid, err := assets.ReadFile("data/zh-Hans.json")
	if err != nil {
		t.Fatal(err)
	}
	for name, raw := range map[string]string{
		"not json":      "{",
		"unknown field": strings.Replace(string(valid), `"version"`, `"extra": 1, "version"`, 1),
		"bad accent":    strings.Replace(string(valid), `"accent": "up"`, `"accent": "purple"`, 1),
		"bad tone":      strings.Replace(string(valid), `"tone": "hot"`, `"tone": "lava"`, 1),
		"bad category":  strings.Replace(string(valid), `"category": "market"`, `"category": "crypto"`, 1),
		"forbidden":     strings.Replace(string(valid), "看懂 CFTC 黄金持仓", "看懂 CFTC 稳赚", 1),
		"circled":       strings.Replace(string(valid), "看懂 CFTC 黄金持仓", "① 看懂 CFTC", 1),
		"reordered":     strings.Replace(string(valid), `"id": "cftc-cot"`, `"id": "gold-units-x"`, 1),
		"empty":         "{}",
	} {
		if _, err := Parse(domain.LanguageZhHans, []byte(raw)); err == nil {
			t.Errorf("%s: expected error", name)
		}
	}
}
