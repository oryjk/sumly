package postgres

import (
	"context"
	"encoding/json"
	"fmt"
	"time"

	"gitee.com/oryjk/sumly/sumly_go/internal/analytics/domain"
	"gitee.com/oryjk/sumly/sumly_go/internal/analytics/ports"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Repository struct {
	pool *pgxpool.Pool
}

func NewRepository(pool *pgxpool.Pool) *Repository {
	return &Repository{pool: pool}
}

func (r *Repository) Insert(ctx context.Context, event domain.Event) error {
	rawProps, err := encodeProps(event.Props)
	if err != nil {
		return fmt.Errorf("encode product event props: %w", err)
	}

	_, err = r.pool.Exec(ctx, `
		INSERT INTO product_events (
			install_id, event_name, platform, app_version, language, props
		)
		VALUES ($1::uuid, $2, $3, $4, $5, $6::jsonb)
	`,
		event.InstallID,
		string(event.EventName),
		string(event.Platform),
		event.AppVersion,
		event.Language,
		rawProps,
	)
	if err != nil {
		return fmt.Errorf("insert product event: %w", err)
	}
	return nil
}

func (r *Repository) SummarizeSince(ctx context.Context, since time.Time) (ports.SummaryCounts, error) {
	var totalEvents, uniqueInstalls int64
	if err := r.pool.QueryRow(ctx, `
		SELECT COUNT(*)::bigint, COUNT(DISTINCT install_id)::bigint
		FROM product_events
		WHERE created_at >= $1
	`, since.UTC()).Scan(&totalEvents, &uniqueInstalls); err != nil {
		return ports.SummaryCounts{}, fmt.Errorf("summarize product event totals: %w", err)
	}

	rows, err := r.pool.Query(ctx, `
		SELECT event_name, COUNT(*)::bigint AS event_count, COUNT(DISTINCT install_id)::bigint AS unique_installs
		FROM product_events
		WHERE created_at >= $1
		GROUP BY event_name
		ORDER BY event_count DESC, event_name ASC
	`, since.UTC())
	if err != nil {
		return ports.SummaryCounts{}, fmt.Errorf("summarize product events by name: %w", err)
	}
	defer rows.Close()

	byEvent := make([]domain.EventSummaryItem, 0)
	for rows.Next() {
		var (
			eventName string
			count     int64
			unique    int64
		)
		if err := rows.Scan(&eventName, &count, &unique); err != nil {
			return ports.SummaryCounts{}, fmt.Errorf("scan product event summary row: %w", err)
		}
		byEvent = append(byEvent, domain.EventSummaryItem{
			Event:          domain.EventName(eventName),
			Count:          count,
			UniqueInstalls: unique,
		})
	}
	if err := rows.Err(); err != nil {
		return ports.SummaryCounts{}, fmt.Errorf("iterate product event summary rows: %w", err)
	}

	return ports.SummaryCounts{
		TotalEvents:    totalEvents,
		UniqueInstalls: uniqueInstalls,
		ByEvent:        byEvent,
	}, nil
}

func encodeProps(props map[string]string) ([]byte, error) {
	if len(props) == 0 {
		return []byte("{}"), nil
	}
	return json.Marshal(props)
}
