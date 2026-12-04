package ports

import (
	"context"
	"time"

	"gitee.com/oryjk/sumly/sumly_go/internal/analytics/domain"
)

type SummaryCounts struct {
	TotalEvents    int64
	UniqueInstalls int64
	ByEvent        []domain.EventSummaryItem
}

type Repository interface {
	Insert(ctx context.Context, event domain.Event) error
	SummarizeSince(ctx context.Context, since time.Time) (SummaryCounts, error)
}
