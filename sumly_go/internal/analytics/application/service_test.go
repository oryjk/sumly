package application

import (
	"context"
	"errors"
	"testing"
	"time"

	"gitee.com/oryjk/sumly/sumly_go/internal/analytics/domain"
	"gitee.com/oryjk/sumly/sumly_go/internal/analytics/ports"
	sharederror "gitee.com/oryjk/sumly/sumly_go/internal/shared/domain"
)

type stubRepo struct {
	inserted   []domain.Event
	insertErr  error
	summaryRes ports.SummaryCounts
	summaryErr error
	lastSince  time.Time
}

func (r *stubRepo) Insert(_ context.Context, event domain.Event) error {
	if r.insertErr != nil {
		return r.insertErr
	}
	r.inserted = append(r.inserted, event)
	return nil
}

func (r *stubRepo) SummarizeSince(_ context.Context, since time.Time) (ports.SummaryCounts, error) {
	r.lastSince = since
	if r.summaryErr != nil {
		return ports.SummaryCounts{}, r.summaryErr
	}
	return r.summaryRes, nil
}

func TestServiceTrackEvent(t *testing.T) {
	repo := &stubRepo{}
	svc := NewService(repo, ServiceOptions{})

	err := svc.TrackEvent(context.Background(), TrackEventCommand{
		InstallID:  "550E8400-E29B-41D4-A716-446655440000",
		Event:      "app_open",
		Platform:   "ios",
		AppVersion: "1.0.7",
		Language:   "zh-Hans",
		Props:      map[string]string{"entry": "icon"},
	})
	if err != nil {
		t.Fatalf("TrackEvent failed: %v", err)
	}
	if len(repo.inserted) != 1 {
		t.Fatalf("expected 1 inserted event, got %d", len(repo.inserted))
	}
	got := repo.inserted[0]
	if got.InstallID != "550e8400-e29b-41d4-a716-446655440000" || got.EventName != domain.EventAppOpen || got.Platform != domain.PlatformIOS {
		t.Fatalf("unexpected inserted event: %+v", got)
	}

	// Invalid input must not hit repository
	err = svc.TrackEvent(context.Background(), TrackEventCommand{
		InstallID: "bad-uuid",
		Event:     "app_open",
		Platform:  "ios",
	})
	if !errors.Is(err, sharederror.ErrValidation) {
		t.Fatalf("expected validation error, got %v", err)
	}
	if len(repo.inserted) != 1 {
		t.Fatalf("expected repo not to be called on invalid input")
	}

	// Repo error wrapped as KindInternal
	repo.insertErr = errors.New("connection refused")
	err = svc.TrackEvent(context.Background(), TrackEventCommand{
		InstallID: "550e8400-e29b-41d4-a716-446655440000",
		Event:     "holding_created",
		Platform:  "android",
	})
	if !errors.Is(err, sharederror.ErrInternal) {
		t.Fatalf("expected internal error, got %v", err)
	}
}

func TestServiceGetSummary(t *testing.T) {
	fixedNow := time.Date(2026, 12, 4, 10, 0, 0, 0, time.UTC)
	repo := &stubRepo{
		summaryRes: ports.SummaryCounts{
			TotalEvents:    15,
			UniqueInstalls: 4,
			ByEvent: []domain.EventSummaryItem{
				{Event: domain.EventAppOpen, Count: 10, UniqueInstalls: 4},
				{Event: domain.EventHoldingCreated, Count: 5, UniqueInstalls: 3},
			},
		},
	}
	svc := NewService(repo, ServiceOptions{
		Now: func() time.Time { return fixedNow },
	})

	// 0 defaults to 7 days
	summary, err := svc.GetSummary(context.Background(), 0)
	if err != nil {
		t.Fatalf("GetSummary(0) failed: %v", err)
	}
	if summary.Days != 7 || summary.TotalEvents != 15 || summary.UniqueInstalls != 4 || len(summary.ByEvent) != 2 {
		t.Fatalf("unexpected summary: %+v", summary)
	}
	wantSince := fixedNow.Add(-7 * 24 * time.Hour)
	if !repo.lastSince.Equal(wantSince) {
		t.Fatalf("since = %v, want %v", repo.lastSince, wantSince)
	}

	// Negative clamped to 1 day
	summary, err = svc.GetSummary(context.Background(), -3)
	if err != nil || summary.Days != 1 || !repo.lastSince.Equal(fixedNow.Add(-24*time.Hour)) {
		t.Fatalf("GetSummary(-3) = (%+v, %v) since=%v", summary, err, repo.lastSince)
	}

	// Above 90 clamped to 90 days
	summary, err = svc.GetSummary(context.Background(), 180)
	if err != nil || summary.Days != 90 || !repo.lastSince.Equal(fixedNow.Add(-90*24*time.Hour)) {
		t.Fatalf("GetSummary(180) = (%+v, %v) since=%v", summary, err, repo.lastSince)
	}

	// Nil ByEvent normalized to empty slice
	repo.summaryRes = ports.SummaryCounts{TotalEvents: 0, UniqueInstalls: 0, ByEvent: nil}
	summary, err = svc.GetSummary(context.Background(), 14)
	if err != nil || summary.ByEvent == nil || len(summary.ByEvent) != 0 {
		t.Fatalf("expected non-nil empty ByEvent: %+v err=%v", summary, err)
	}

	// Repo error wrapped as KindInternal
	repo.summaryErr = errors.New("db timeout")
	if _, err := svc.GetSummary(context.Background(), 7); !errors.Is(err, sharederror.ErrInternal) {
		t.Fatalf("expected internal error, got %v", err)
	}
}
