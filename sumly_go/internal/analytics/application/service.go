package application

import (
	"context"
	"errors"
	"time"

	"gitee.com/oryjk/sumly/sumly_go/internal/analytics/domain"
	"gitee.com/oryjk/sumly/sumly_go/internal/analytics/ports"
	sharederror "gitee.com/oryjk/sumly/sumly_go/internal/shared/domain"
)

type TrackEventCommand struct {
	InstallID  string
	Event      string
	Platform   string
	AppVersion string
	Language   string
	Props      map[string]string
}

type ServiceOptions struct {
	Now func() time.Time
}

type Service struct {
	repo ports.Repository
	now  func() time.Time
}

func NewService(repo ports.Repository, opts ServiceOptions) *Service {
	nowFn := opts.Now
	if nowFn == nil {
		nowFn = time.Now
	}
	return &Service{
		repo: repo,
		now:  nowFn,
	}
}

func (s *Service) TrackEvent(ctx context.Context, cmd TrackEventCommand) error {
	event, err := domain.NewEvent(
		cmd.InstallID,
		cmd.Event,
		cmd.Platform,
		cmd.AppVersion,
		cmd.Language,
		cmd.Props,
	)
	if err != nil {
		return err
	}
	if err := s.repo.Insert(ctx, event); err != nil {
		var businessErr *sharederror.Error
		if errors.As(err, &businessErr) {
			return err
		}
		return sharederror.Wrap(sharederror.KindInternal, "insert product event", err)
	}
	return nil
}

func (s *Service) GetSummary(ctx context.Context, days int) (domain.Summary, error) {
	if days == 0 {
		days = domain.DefaultSummaryDays
	}
	days = domain.ClampSummaryDays(days)
	since := s.now().UTC().Add(-time.Duration(days) * 24 * time.Hour)

	counts, err := s.repo.SummarizeSince(ctx, since)
	if err != nil {
		var businessErr *sharederror.Error
		if errors.As(err, &businessErr) {
			return domain.Summary{}, err
		}
		return domain.Summary{}, sharederror.Wrap(sharederror.KindInternal, "summarize product events", err)
	}

	byEvent := counts.ByEvent
	if byEvent == nil {
		byEvent = []domain.EventSummaryItem{}
	}
	return domain.Summary{
		Days:           days,
		TotalEvents:    counts.TotalEvents,
		UniqueInstalls: counts.UniqueInstalls,
		ByEvent:        byEvent,
	}, nil
}
