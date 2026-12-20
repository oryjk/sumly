// Package ports 定义黄金课堂模块需要的外部能力。
package ports

import (
	"context"
	"errors"

	"gitee.com/oryjk/sumly/sumly_go/internal/knowledge/domain"
)

// ErrCatalogNotFound 表示读取端没有该语言的目录。
var ErrCatalogNotFound = errors.New("knowledge catalog not found")

// CatalogReader 读取指定语言的完整词条目录。当前由内嵌种子实现，
// 预留后续接入数据库或管理台动态编辑；实现必须只读、并发安全；语言缺失时返回 ErrCatalogNotFound。
type CatalogReader interface {
	Catalog(ctx context.Context, lang domain.Language) (domain.Catalog, error)
}
