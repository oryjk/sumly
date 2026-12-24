package application

import (
	"context"
	"errors"
	"testing"
	"time"

	"gitee.com/oryjk/sumly/sumly_go/internal/minireview/domain"
	"gitee.com/oryjk/sumly/sumly_go/internal/minireview/ports"
	sharedauth "gitee.com/oryjk/sumly/sumly_go/internal/shared/auth"
	sharederror "gitee.com/oryjk/sumly/sumly_go/internal/shared/domain"
)

func fixedClock() ports.Clock {
	return fixedTime{time.Date(2026, 8, 18, 10, 0, 0, 0, time.UTC)}
}

type fixedTime struct{ now time.Time }

func (f fixedTime) Now() time.Time { return f.now }

func newService(repository *fakeRepository) *Service {
	return NewService(repository, repository, repository, fixedClock(), nil)
}

func newServiceWithControl(repository *fakeRepository, allowedUserIDs ...int64) *Service {
	allowed := make(map[int64]struct{}, len(allowedUserIDs))
	for _, id := range allowedUserIDs {
		allowed[id] = struct{}{}
	}
	return NewService(repository, repository, repository, fixedClock(), allowed)
}

func TestAllocateIncrementsApprovedLatest(t *testing.T) {
	repository := &fakeRepository{latest: reviewing("0.1.0", false)}
	service := newService(repository)

	status, err := service.Allocate(context.Background(), AllocateCommand{
		ProjectCode: "sumly_mini", CurrentVersion: "0.1.0",
	})
	if err != nil {
		t.Fatalf("allocate: %v", err)
	}
	if status.Version != "0.1.1" || !status.IsReviewing {
		t.Fatalf("expected new reviewing 0.1.1, got %+v", status)
	}
	if repository.created == nil || repository.created.Version != "0.1.1" {
		t.Fatalf("expected 0.1.1 persisted, got %+v", repository.created)
	}
}

func TestAllocateReusesReviewingLatestWithoutWrite(t *testing.T) {
	repository := &fakeRepository{latest: reviewing("0.1.1", true)}
	service := newService(repository)

	status, err := service.Allocate(context.Background(), AllocateCommand{
		ProjectCode: "sumly_mini", CurrentVersion: "0.1.0",
	})
	if err != nil {
		t.Fatalf("allocate: %v", err)
	}
	if status.Version != "0.1.1" || repository.created != nil || repository.updated != nil {
		t.Fatalf("expected read-only reuse, got %+v created=%v updated=%v", status, repository.created, repository.updated)
	}
}

func TestAllocateSeedsFromManifestWhenHistoryEmpty(t *testing.T) {
	service := newService(&fakeRepository{})

	status, err := service.Allocate(context.Background(), AllocateCommand{
		ProjectCode: "sumly_mini", CurrentVersion: "0.1.0",
	})
	if err != nil {
		t.Fatalf("allocate: %v", err)
	}
	if status.Version != "0.1.1" || !status.IsReviewing {
		t.Fatalf("expected seeded 0.1.1 reviewing, got %+v", status)
	}
}

func TestAllocateExplicitVersionReopensApprovedRecord(t *testing.T) {
	repository := &fakeRepository{byVersion: map[string]*domain.MiniReviewStatus{
		"0.1.0": reviewing("0.1.0", false),
	}}
	service := newService(repository)

	status, err := service.Allocate(context.Background(), AllocateCommand{
		ProjectCode: "sumly_mini", ExplicitVersion: "0.1.0",
	})
	if err != nil {
		t.Fatalf("allocate: %v", err)
	}
	if !status.IsReviewing || status.Version != "0.1.0" {
		t.Fatalf("expected 0.1.0 reopened for review, got %+v", status)
	}
	if repository.created != nil {
		t.Fatalf("explicit existing version must not create a record: %+v", repository.created)
	}
}

func TestAllocateExplicitVersionReusesReviewingRecord(t *testing.T) {
	repository := &fakeRepository{byVersion: map[string]*domain.MiniReviewStatus{
		"0.1.0": reviewing("0.1.0", true),
	}}
	service := newService(repository)

	status, err := service.Allocate(context.Background(), AllocateCommand{
		ProjectCode: "sumly_mini", ExplicitVersion: "0.1.0",
	})
	if err != nil {
		t.Fatalf("allocate: %v", err)
	}
	if !status.IsReviewing || status.Version != "0.1.0" || repository.created != nil || repository.updated != nil {
		t.Fatalf("expected read-only reuse for explicit reviewing version, got %+v created=%v updated=%v", status, repository.created, repository.updated)
	}
}

func TestAllocateConflictFallsBackToRacingRecord(t *testing.T) {
	raced := reviewing("0.1.1", true)
	repository := &fakeRepository{createErr: ports.ErrVersionConflict, byVersion: map[string]*domain.MiniReviewStatus{"0.1.1": raced}}
	service := newService(repository)

	status, err := service.Allocate(context.Background(), AllocateCommand{
		ProjectCode: "sumly_mini", CurrentVersion: "0.1.0",
	})
	if err != nil {
		t.Fatalf("allocate: %v", err)
	}
	if status.Version != "0.1.1" || !status.IsReviewing {
		t.Fatalf("expected to fall back to racing 0.1.1, got %+v", status)
	}
}

func TestGetReviewStatusDefaultsUnknownVersionToNotReviewing(t *testing.T) {
	service := newService(&fakeRepository{})

	status, err := service.GetReviewStatus(context.Background(), "sumly_mini", "0.1.0")
	if err != nil {
		t.Fatalf("get review status: %v", err)
	}
	if status.IsReviewing || status.StatusText != "未登记版本" || status.VersionCode != 100 {
		t.Fatalf("unexpected unregistered status: %+v", status)
	}

	if _, err := service.GetReviewStatus(context.Background(), "sumly_mini", "1.0"); err == nil {
		t.Fatal("malformed version must be rejected")
	}
}

func TestCanControlChecksAllowlistAndActorKind(t *testing.T) {
	service := newServiceWithControl(&fakeRepository{}, 4, 12)

	if !service.CanControl(sharedauth.Actor{Kind: sharedauth.ActorUser, ID: 4}) {
		t.Fatal("expected allowlisted user 4 to be allowed")
	}
	if !service.CanControl(sharedauth.Actor{Kind: sharedauth.ActorUser, ID: 12}) {
		t.Fatal("expected allowlisted user 12 to be allowed")
	}
	if service.CanControl(sharedauth.Actor{Kind: sharedauth.ActorUser, ID: 99}) {
		t.Fatal("expected non-allowlisted user 99 to be denied")
	}
	if service.CanControl(sharedauth.Actor{Kind: sharedauth.ActorUser, ID: 0}) {
		t.Fatal("expected zero user ID to be denied")
	}
	if service.CanControl(sharedauth.Actor{Kind: sharedauth.ActorAdmin, ID: 4}) {
		t.Fatal("expected admin actor to be denied on user control check")
	}

	unconfigured := newService(&fakeRepository{})
	if unconfigured.CanControl(sharedauth.Actor{Kind: sharedauth.ActorUser, ID: 4}) {
		t.Fatal("expected empty allowlist to deny everyone")
	}
}

func TestSetStatusRequiresAdminAndPersists(t *testing.T) {
	repository := &fakeRepository{byID: map[int64]*domain.MiniReviewStatus{7: reviewing("0.1.1", true)}}
	service := newService(repository)

	if _, err := service.SetStatus(context.Background(), sharedauth.Actor{Kind: sharedauth.ActorUser}, SetStatusCommand{ID: 7}); !errors.Is(err, sharederror.ErrForbidden) {
		t.Fatalf("expected forbidden, got %v", err)
	}

	updated, err := service.SetStatus(context.Background(), adminActor(), SetStatusCommand{ID: 7, IsReviewing: false, StatusText: "审核通过"})
	if err != nil {
		t.Fatalf("set status: %v", err)
	}
	if updated.IsReviewing || updated.StatusText != "审核通过" || repository.updated.Version != "0.1.1" {
		t.Fatalf("unexpected update: %+v persisted=%+v", updated, repository.updated)
	}
}

func TestListRejectsUserAndNormalizesPagination(t *testing.T) {
	repository := &fakeRepository{}
	service := newService(repository)
	if _, err := service.List(context.Background(), sharedauth.Actor{Kind: sharedauth.ActorUser}, StatusListQuery{}); !errors.Is(err, sharederror.ErrForbidden) {
		t.Fatalf("expected forbidden, got %v", err)
	}

	result, err := service.List(context.Background(), adminActor(), StatusListQuery{ProjectCode: " sumly_mini ", Page: 0, PageSize: 500})
	if err != nil {
		t.Fatalf("list: %v", err)
	}
	if result.Page != 1 || result.PageSize != maxPageSize || repository.lastFilter.ProjectCode != "sumly_mini" || repository.lastFilter.Limit != maxPageSize || repository.lastFilter.Offset != 0 {
		t.Fatalf("unexpected list result=%+v filter=%+v", result, repository.lastFilter)
	}
}

func TestSetStatusByProjectVersionRejectsUserOutsideAllowlist(t *testing.T) {
	repository := &fakeRepository{byVersion: map[string]*domain.MiniReviewStatus{"0.1.1": reviewing("0.1.1", true)}}
	service := newServiceWithControl(repository, 4)
	command := SetByProjectVersionCommand{ProjectCode: "sumly_mini", Version: "0.1.1", IsReviewing: false}

	if _, err := service.SetStatusByProjectVersion(context.Background(), sharedauth.Actor{Kind: sharedauth.ActorUser, ID: 5}, command); !errors.Is(err, sharederror.ErrForbidden) {
		t.Fatalf("expected forbidden for non-allowlisted user, got %v", err)
	}
	if _, err := service.SetStatusByProjectVersion(context.Background(), adminActor(), command); !errors.Is(err, sharederror.ErrForbidden) {
		t.Fatalf("expected forbidden for admin actor, got %v", err)
	}
	if repository.updated != nil {
		t.Fatalf("rejected call must not persist: %+v", repository.updated)
	}
}

func TestSetStatusByProjectVersionDisabledWithoutAllowlist(t *testing.T) {
	repository := &fakeRepository{byVersion: map[string]*domain.MiniReviewStatus{"0.1.1": reviewing("0.1.1", true)}}
	service := newService(repository)

	if _, err := service.SetStatusByProjectVersion(context.Background(), sharedauth.Actor{Kind: sharedauth.ActorUser, ID: 4}, SetByProjectVersionCommand{ProjectCode: "sumly_mini", Version: "0.1.1", IsReviewing: false}); !errors.Is(err, sharederror.ErrForbidden) {
		t.Fatalf("expected forbidden when allowlist unconfigured, got %v", err)
	}
}

func TestSetStatusByProjectVersionTogglesRegisteredVersion(t *testing.T) {
	repository := &fakeRepository{byVersion: map[string]*domain.MiniReviewStatus{"0.1.1": reviewing("0.1.1", true)}}
	service := newServiceWithControl(repository, 4)

	updated, err := service.SetStatusByProjectVersion(
		context.Background(),
		sharedauth.Actor{Kind: sharedauth.ActorUser, ID: 4},
		SetByProjectVersionCommand{ProjectCode: "sumly_mini", Version: "0.1.1", IsReviewing: false},
	)
	if err != nil {
		t.Fatalf("set by project version: %v", err)
	}
	if updated.IsReviewing || updated.Version != "0.1.1" || repository.updated == nil || repository.updated.IsReviewing {
		t.Fatalf("unexpected update: %+v persisted=%+v", updated, repository.updated)
	}
	if updated.StatusText != "已过审（小程序端切换）" {
		t.Fatalf("expected generated status text, got %q", updated.StatusText)
	}

	reopened, err := service.SetStatusByProjectVersion(
		context.Background(),
		sharedauth.Actor{Kind: sharedauth.ActorUser, ID: 4},
		SetByProjectVersionCommand{ProjectCode: "sumly_mini", Version: "0.1.1", IsReviewing: true},
	)
	if err != nil {
		t.Fatalf("reopen by project version: %v", err)
	}
	if !reopened.IsReviewing || reopened.StatusText != "审核中（小程序端切换）" {
		t.Fatalf("unexpected reopen: %+v", reopened)
	}
}

func TestSetStatusByProjectVersionRejectsUnregisteredVersion(t *testing.T) {
	service := newServiceWithControl(&fakeRepository{}, 4)

	_, err := service.SetStatusByProjectVersion(
		context.Background(),
		sharedauth.Actor{Kind: sharedauth.ActorUser, ID: 4},
		SetByProjectVersionCommand{ProjectCode: "sumly_mini", Version: "9.9.9", IsReviewing: false},
	)
	if !errors.Is(err, sharederror.ErrNotFound) {
		t.Fatalf("expected not found for unregistered version, got %v", err)
	}
}

func adminActor() sharedauth.Actor {
	return sharedauth.Actor{Kind: sharedauth.ActorAdmin, ID: 3, IsSuperAdmin: true}
}

func reviewing(version string, isReviewing bool) *domain.MiniReviewStatus {
	parsed, _ := domain.ParseVersion(version)
	return &domain.MiniReviewStatus{
		ID: 7, ProjectCode: "sumly_mini",
		Version: version, VersionCode: parsed.Code(),
		IsReviewing: isReviewing, StatusText: "正在审核",
	}
}

type fakeRepository struct {
	latest     *domain.MiniReviewStatus
	created    *domain.MiniReviewStatus
	updated    *domain.MiniReviewStatus
	createErr  error
	byVersion  map[string]*domain.MiniReviewStatus
	byID       map[int64]*domain.MiniReviewStatus
	lastFilter ports.StatusFilter
}

func (f *fakeRepository) FindLatest(_ context.Context, _ string) (*domain.MiniReviewStatus, error) {
	return f.latest, nil
}

func (f *fakeRepository) FindByProjectAndVersion(_ context.Context, _, version string) (*domain.MiniReviewStatus, error) {
	return f.byVersion[version], nil
}

func (f *fakeRepository) Create(_ context.Context, status domain.MiniReviewStatus) (domain.MiniReviewStatus, error) {
	if f.createErr != nil {
		return domain.MiniReviewStatus{}, f.createErr
	}
	status.ID = 8
	f.created = &status
	return status, nil
}

func (f *fakeRepository) UpdateStatus(_ context.Context, status domain.MiniReviewStatus) (domain.MiniReviewStatus, error) {
	f.updated = &status
	return status, nil
}

func (f *fakeRepository) List(_ context.Context, filter ports.StatusFilter) ([]domain.MiniReviewStatus, int64, error) {
	f.lastFilter = filter
	return nil, 0, nil
}

func (f *fakeRepository) FindByID(_ context.Context, id int64) (*domain.MiniReviewStatus, error) {
	return f.byID[id], nil
}
