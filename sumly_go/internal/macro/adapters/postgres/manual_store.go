package postgres

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	macrosqlc "gitee.com/oryjk/sumly/sumly_go/internal/macro/adapters/postgres/sqlc"
	"gitee.com/oryjk/sumly/sumly_go/internal/macro/domain"
	"gitee.com/oryjk/sumly/sumly_go/internal/macro/ports"
	sharederror "gitee.com/oryjk/sumly/sumly_go/internal/shared/domain"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
)

// ManualStore owns transactional manual observation mutations and admin_operation_logs writes.
// It is intentionally separate from Reader and Writer to preserve strict CQRS separation.
type ManualStore struct {
	pool    *pgxpool.Pool
	queries *macrosqlc.Queries
}

var _ ports.MacroManualStore = (*ManualStore)(nil)

func NewManualStore(pool *pgxpool.Pool) *ManualStore {
	return &ManualStore{pool: pool, queries: macrosqlc.New(pool)}
}

type manualObservationAuditJSON struct {
	SeriesID    string  `json:"series_id"`
	ObsDate     string  `json:"obs_date"`
	PeriodEnd   *string `json:"period_end"`
	ReleaseDate *string `json:"release_date"`
	Value       float64 `json:"value"`
}

func (s *ManualStore) UpsertManualObservation(
	ctx context.Context,
	meta domain.SeriesMeta,
	obs domain.Observation,
	actor ports.AdminActor,
	action, targetType, note string,
) error {
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.ReadCommitted})
	if err != nil {
		return fmt.Errorf("begin macro manual upsert tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	q := s.queries.WithTx(tx)

	if err := q.EnsureMacroSeriesIfMissing(ctx, macrosqlc.EnsureMacroSeriesIfMissingParams{
		SeriesID:     meta.SeriesID,
		NameZh:       meta.NameZh,
		Section:      meta.Section,
		Unit:         meta.Unit,
		Frequency:    meta.Frequency,
		Source:       meta.Source,
		GoldRelation: meta.GoldRelation,
		PlainNote:    meta.PlainNote,
		DisplayOrder: int32(meta.DisplayOrder),
	}); err != nil {
		return fmt.Errorf("ensure macro series %s: %w", meta.SeriesID, err)
	}

	pgObsDate := timeToPGDate(obs.Date)
	var beforeJSON []byte
	existing, err := q.GetMacroObservationForUpdate(ctx, macrosqlc.GetMacroObservationForUpdateParams{
		SeriesID: meta.SeriesID,
		ObsDate:  pgObsDate,
	})
	if err == nil {
		beforeJSON, err = encodeManualObservationAudit(meta.SeriesID, existing.ObsDate, existing.PeriodEnd, existing.ReleaseDate, existing.Value)
		if err != nil {
			return fmt.Errorf("encode macro before audit: %w", err)
		}
	} else if !errors.Is(err, pgx.ErrNoRows) {
		return fmt.Errorf("lock macro observation %s/%s: %w", meta.SeriesID, domain.FormatDate(obs.Date), err)
	}

	pgPeriodEnd := timeToPGDate(obs.PeriodEnd)
	pgReleaseDate := timeToPGDate(obs.ReleaseDate)
	if err := q.UpsertMacroObservationSingle(ctx, macrosqlc.UpsertMacroObservationSingleParams{
		SeriesID:    meta.SeriesID,
		ObsDate:     pgObsDate,
		PeriodEnd:   pgPeriodEnd,
		ReleaseDate: pgReleaseDate,
		Value:       obs.Value,
	}); err != nil {
		return fmt.Errorf("upsert manual macro observation %s/%s: %w", meta.SeriesID, domain.FormatDate(obs.Date), err)
	}

	afterJSON, err := encodeManualObservationAudit(meta.SeriesID, pgObsDate, pgPeriodEnd, pgReleaseDate, obs.Value)
	if err != nil {
		return fmt.Errorf("encode macro after audit: %w", err)
	}

	if err := q.InsertMacroAdminOperationLog(ctx, macrosqlc.InsertMacroAdminOperationLogParams{
		AdminUserID:   adminUserIDToPG(actor.AdminUserID),
		AdminUsername: actor.Username,
		Action:        action,
		TargetType:    targetType,
		TargetID:      0,
		BeforeJson:    beforeJSON,
		AfterJson:     afterJSON,
		Note:          note,
	}); err != nil {
		return fmt.Errorf("insert macro admin operation log: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit macro manual upsert tx: %w", err)
	}
	return nil
}

func (s *ManualStore) DeleteManualObservation(
	ctx context.Context,
	seriesID string,
	obsDate time.Time,
	actor ports.AdminActor,
	action, targetType, note string,
) error {
	tx, err := s.pool.BeginTx(ctx, pgx.TxOptions{IsoLevel: pgx.ReadCommitted})
	if err != nil {
		return fmt.Errorf("begin macro manual delete tx: %w", err)
	}
	defer func() { _ = tx.Rollback(ctx) }()

	q := s.queries.WithTx(tx)
	pgObsDate := timeToPGDate(obsDate)

	existing, err := q.GetMacroObservationForUpdate(ctx, macrosqlc.GetMacroObservationForUpdateParams{
		SeriesID: seriesID,
		ObsDate:  pgObsDate,
	})
	if errors.Is(err, pgx.ErrNoRows) {
		return sharederror.New(sharederror.KindNotFound, fmt.Sprintf("observation %s/%s not found", seriesID, domain.FormatDate(obsDate)))
	}
	if err != nil {
		return fmt.Errorf("lock macro observation %s/%s: %w", seriesID, domain.FormatDate(obsDate), err)
	}

	beforeJSON, err := encodeManualObservationAudit(seriesID, existing.ObsDate, existing.PeriodEnd, existing.ReleaseDate, existing.Value)
	if err != nil {
		return fmt.Errorf("encode macro delete before audit: %w", err)
	}

	affected, err := q.DeleteMacroObservation(ctx, macrosqlc.DeleteMacroObservationParams{
		SeriesID: seriesID,
		ObsDate:  pgObsDate,
	})
	if err != nil {
		return fmt.Errorf("delete manual macro observation %s/%s: %w", seriesID, domain.FormatDate(obsDate), err)
	}
	if affected == 0 {
		return sharederror.New(sharederror.KindNotFound, fmt.Sprintf("observation %s/%s not found", seriesID, domain.FormatDate(obsDate)))
	}

	if err := q.InsertMacroAdminOperationLog(ctx, macrosqlc.InsertMacroAdminOperationLogParams{
		AdminUserID:   adminUserIDToPG(actor.AdminUserID),
		AdminUsername: actor.Username,
		Action:        action,
		TargetType:    targetType,
		TargetID:      0,
		BeforeJson:    beforeJSON,
		AfterJson:     nil,
		Note:          note,
	}); err != nil {
		return fmt.Errorf("insert macro delete admin operation log: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit macro manual delete tx: %w", err)
	}
	return nil
}

func adminUserIDToPG(id int64) pgtype.Int8 {
	if id <= 0 {
		return pgtype.Int8{}
	}
	return pgtype.Int8{Int64: id, Valid: true}
}

func encodeManualObservationAudit(seriesID string, obsDate, periodEnd, releaseDate pgtype.Date, value float64) ([]byte, error) {
	payload := manualObservationAuditJSON{
		SeriesID: seriesID,
		ObsDate:  domain.FormatDate(pgDateToTime(obsDate)),
		Value:    value,
	}
	if periodEnd.Valid {
		s := domain.FormatDate(pgDateToTime(periodEnd))
		payload.PeriodEnd = &s
	}
	if releaseDate.Valid {
		s := domain.FormatDate(pgDateToTime(releaseDate))
		payload.ReleaseDate = &s
	}
	return json.Marshal(payload)
}
