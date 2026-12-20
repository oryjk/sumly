// Package application 编排黄金课堂的只读查询。
package application

import (
	"context"
	"errors"

	"gitee.com/oryjk/sumly/sumly_go/internal/knowledge/domain"
	"gitee.com/oryjk/sumly/sumly_go/internal/knowledge/ports"
)

// Query 是黄金课堂目录的只读用例。
type Query struct {
	reader ports.CatalogReader
}

func NewQuery(reader ports.CatalogReader) *Query {
	return &Query{reader: reader}
}

// Articles 归一请求语言（中文 → zh-Hans，其余 → en）后读取目录；目标语言缺失时回退 en。
func (q *Query) Articles(ctx context.Context, rawLang string) (domain.Catalog, error) {
	lang := domain.NormalizeLanguage(rawLang)
	catalog, err := q.reader.Catalog(ctx, lang)
	if errors.Is(err, ports.ErrCatalogNotFound) && lang != domain.DefaultLanguage {
		return q.reader.Catalog(ctx, domain.DefaultLanguage)
	}
	return catalog, err
}
