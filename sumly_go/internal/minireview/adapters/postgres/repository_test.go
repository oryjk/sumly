package postgres

import (
	"context"
	"testing"
	"time"

	"gitee.com/oryjk/sumly/sumly_go/internal/minireview/domain"
	"gitee.com/oryjk/sumly/sumly_go/internal/minireview/ports"
	"gitee.com/oryjk/sumly/sumly_go/internal/testsupport"
)

func TestRepositoryAllocatesAndReusesReviewStatus(t *testing.T) {
	pool := testsupport.OpenTestPostgres(t)
	ctx := context.Background()
	repository := NewRepository(pool)
	now := time.Date(2026, 8, 18, 10, 0, 0, 0, time.UTC)

	if latest, err := repository.FindLatest(ctx, "sumly_mini"); err != nil || latest != nil {
		t.Fatalf("expected empty project, got %+v err=%v", latest, err)
	}

	first, err := repository.Create(ctx, domain.NewReviewingStatus("sumly_mini", version(t, "0.1.1"), now))
	if err != nil {
		t.Fatalf("create first status: %v", err)
	}

	if _, err := repository.Create(ctx, domain.NewReviewingStatus("sumly_mini", version(t, "0.1.1"), now)); err != ports.ErrVersionConflict {
		t.Fatalf("duplicate create must map to conflict, got %v", err)
	}

	latest, err := repository.FindLatest(ctx, "sumly_mini")
	if err != nil || latest == nil || latest.Version != "0.1.1" {
		t.Fatalf("unexpected latest: %+v err=%v", latest, err)
	}

	latest.IsReviewing = false
	latest.StatusText = "审核通过"
	updated, err := repository.UpdateStatus(ctx, *latest)
	if err != nil || updated.IsReviewing || first.ID != updated.ID {
		t.Fatalf("unexpected update: %+v err=%v", updated, err)
	}

	found, err := repository.FindByProjectAndVersion(ctx, "sumly_mini", "0.1.1")
	if err != nil || found == nil || found.StatusText != "审核通过" {
		t.Fatalf("unexpected find by version: %+v err=%v", found, err)
	}

	byID, err := repository.FindByID(ctx, updated.ID)
	if err != nil || byID == nil || byID.Version != "0.1.1" {
		t.Fatalf("unexpected find by id: %+v err=%v", byID, err)
	}
}

func TestRepositoryListFiltersByProjectCode(t *testing.T) {
	pool := testsupport.OpenTestPostgres(t)
	ctx := context.Background()
	repository := NewRepository(pool)
	now := time.Date(2026, 8, 18, 10, 0, 0, 0, time.UTC)

	for _, item := range []struct{ project, version string }{
		{"sumly_mini", "0.1.1"},
		{"sumly_other", "1.0.3"},
	} {
		if _, err := repository.Create(ctx, domain.NewReviewingStatus(item.project, version(t, item.version), now)); err != nil {
			t.Fatalf("create %s %s: %v", item.project, item.version, err)
		}
	}

	items, total, err := repository.List(ctx, ports.StatusFilter{ProjectCode: "sumly_mini", Limit: 10, Offset: 0})
	if err != nil || total != 1 || len(items) != 1 || items[0].ProjectCode != "sumly_mini" {
		t.Fatalf("unexpected filtered list: total=%d items=%+v err=%v", total, items, err)
	}

	all, total, err := repository.List(ctx, ports.StatusFilter{Limit: 10, Offset: 0})
	if err != nil || total != 2 || len(all) != 2 {
		t.Fatalf("unexpected unfiltered list: total=%d items=%d err=%v", total, len(all), err)
	}
}

func version(t *testing.T, raw string) domain.Version {
	t.Helper()
	parsed, err := domain.ParseVersion(raw)
	if err != nil {
		t.Fatalf("parse %s: %v", raw, err)
	}
	return parsed
}
