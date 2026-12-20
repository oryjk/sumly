package application

import (
	"context"
	"errors"
	"testing"

	"gitee.com/oryjk/sumly/sumly_go/internal/knowledge/domain"
	"gitee.com/oryjk/sumly/sumly_go/internal/knowledge/ports"
)

type fakeReader struct {
	catalogs map[domain.Language]domain.Catalog
	err      error
	calls    []domain.Language
}

func (f *fakeReader) Catalog(_ context.Context, lang domain.Language) (domain.Catalog, error) {
	f.calls = append(f.calls, lang)
	if f.err != nil {
		return domain.Catalog{}, f.err
	}
	c, ok := f.catalogs[lang]
	if !ok {
		return domain.Catalog{}, ports.ErrCatalogNotFound
	}
	return c, nil
}

func TestArticlesNormalizesLanguage(t *testing.T) {
	reader := &fakeReader{catalogs: map[domain.Language]domain.Catalog{
		domain.LanguageZhHans: {Lang: domain.LanguageZhHans}, domain.LanguageEn: {Lang: domain.LanguageEn},
	}}
	q := NewQuery(reader)
	for raw, want := range map[string]domain.Language{"zh-Hant": domain.LanguageZhHans, "zh": domain.LanguageZhHans, "ja": domain.LanguageEn, "": domain.LanguageEn} {
		got, err := q.Articles(context.Background(), raw)
		if err != nil || got.Lang != want {
			t.Errorf("%q: got %q err %v", raw, got.Lang, err)
		}
	}
}

func TestArticlesFallsBackToEnglishWhenLanguageMissing(t *testing.T) {
	reader := &fakeReader{catalogs: map[domain.Language]domain.Catalog{domain.LanguageEn: {Lang: domain.LanguageEn}}}
	got, err := NewQuery(reader).Articles(context.Background(), "zh-CN")
	if err != nil || got.Lang != domain.LanguageEn || len(reader.calls) != 2 {
		t.Fatalf("got %q err %v calls %v", got.Lang, err, reader.calls)
	}
}

func TestArticlesPropagatesReaderErrors(t *testing.T) {
	boom := errors.New("boom")
	reader := &fakeReader{err: boom}
	if _, err := NewQuery(reader).Articles(context.Background(), "zh"); !errors.Is(err, boom) || len(reader.calls) != 1 {
		t.Fatalf("err %v calls %v", err, reader.calls)
	}
	reader = &fakeReader{catalogs: map[domain.Language]domain.Catalog{}}
	if _, err := NewQuery(reader).Articles(context.Background(), "en"); !errors.Is(err, ports.ErrCatalogNotFound) || len(reader.calls) != 1 {
		t.Fatalf("missing default must not loop: err %v calls %v", err, reader.calls)
	}
}
