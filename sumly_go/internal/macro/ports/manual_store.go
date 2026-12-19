package ports

import (
	"context"
	"time"

	"gitee.com/oryjk/sumly/sumly_go/internal/macro/domain"
)

// AdminActor identifies the administrator executing a manual macro operation.
type AdminActor struct {
	AdminUserID int64
	Username    string
}

// MacroManualStore performs transactional manual observation mutations together with admin operation audit logs.
// It is intentionally kept separate from MacroReadStore and MacroWriteStore.
type MacroManualStore interface {
	UpsertManualObservation(ctx context.Context, meta domain.SeriesMeta, obs domain.Observation, actor AdminActor, action, targetType, note string) error
	DeleteManualObservation(ctx context.Context, seriesID string, obsDate time.Time, actor AdminActor, action, targetType, note string) error
}
