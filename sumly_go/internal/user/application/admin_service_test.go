package application

import (
	"context"
	"errors"
	"reflect"
	"testing"
	"time"

	membershipdomain "gitee.com/oryjk/sumly/sumly_go/internal/membership/domain"
	sharederror "gitee.com/oryjk/sumly/sumly_go/internal/shared/domain"
	"gitee.com/oryjk/sumly/sumly_go/internal/user/domain"
	"gitee.com/oryjk/sumly/sumly_go/internal/user/ports"
)

// outerKind 返回错误链最外层的业务错误类别。HTTP 适配层按它映射状态码；errors.Is 会沿 Unwrap 链
// 匹配到被包裹的内层错误，不能说明最终返回给客户端的是哪一类。
func outerKind(t *testing.T, err error) sharederror.Kind {
	t.Helper()
	var businessError *sharederror.Error
	if !errors.As(err, &businessError) {
		t.Fatalf("expected a business error, got %v", err)
	}
	return businessError.Kind
}

func TestAdminListRejectsInvalidFilter(t *testing.T) {
	repo := &fakeAdminRepository{}
	svc := NewAdminService(repo)

	_, err := svc.ListAdmin(context.Background(), domain.AdminListFilter{Member: "maybe"})
	if kind := outerKind(t, err); kind != sharederror.KindValidation {
		t.Fatalf("ListAdmin() expected validation error, got %v (kind %s)", err, kind)
	}
	if repo.listCalls != 0 {
		t.Fatalf("repository calls = %d, want 0", repo.listCalls)
	}
}

func TestAdminListNormalizesBeforeQuery(t *testing.T) {
	want := domain.AdminListResult{
		Items: []domain.AdminUserSummary{{
			User:          domain.User{ID: 42, Nickname: "阿甲", Status: domain.StatusActive},
			Providers:     []string{"phone"},
			ContactMasked: "138****0001",
			Membership: &membershipdomain.Snapshot{
				Source: membershipdomain.SourceGrant,
				State:  membershipdomain.StateTimed,
			},
		}},
		Total:   1,
		Summary: domain.AdminSummary{TotalUsers: 4, GrantedMembers: 2, GrantedTimed: 1},
	}
	repo := &fakeAdminRepository{listResult: want}
	svc := NewAdminService(repo)

	got, err := svc.ListAdmin(context.Background(), domain.AdminListFilter{
		Member:   " GRANTED ",
		Status:   "Active",
		Provider: " WeChat ",
		Query:    "  阿甲  ",
		Limit:    50,
		Offset:   20,
	})
	if err != nil {
		t.Fatalf("ListAdmin() unexpected error: %v", err)
	}
	if repo.listCalls != 1 {
		t.Fatalf("repository calls = %d, want 1", repo.listCalls)
	}
	wantFilter := domain.AdminListFilter{
		Member:   "granted",
		Status:   "active",
		Provider: "wechat",
		UserType: "all",
		Channel:  "all",
		Holdings: "all",
		Sort:     "created_desc",
		Query:    "阿甲",
		Limit:    50,
		Offset:   20,
	}
	if repo.listFilter != wantFilter {
		t.Fatalf("repository filter = %+v, want %+v", repo.listFilter, wantFilter)
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("ListAdmin() = %+v, want %+v", got, want)
	}
}

func TestAdminListWrapsRepositoryError(t *testing.T) {
	repoErr := errors.New("database is unavailable")
	repo := &fakeAdminRepository{listErr: repoErr}
	svc := NewAdminService(repo)

	_, err := svc.ListAdmin(context.Background(), domain.AdminListFilter{})
	if kind := outerKind(t, err); kind != sharederror.KindInternal {
		t.Fatalf("ListAdmin() expected internal error, got %v (kind %s)", err, kind)
	}
	if !errors.Is(err, repoErr) {
		t.Fatalf("ListAdmin() expected to keep the repository error, got %v", err)
	}
}

func TestAdminGetReturnsDetail(t *testing.T) {
	linkedEmail := "a***@example.com"
	authenticatedAt := time.Now()
	want := domain.AdminUserDetail{
		User:       domain.User{ID: 42, Nickname: "阿甲", Status: domain.StatusActive},
		Identities: []domain.AdminIdentity{{Provider: "apple", Masked: "****0001", LinkedEmailMasked: &linkedEmail}, {Provider: "email", Masked: "a***@example.com"}},
		Membership: &membershipdomain.Snapshot{
			Source: membershipdomain.SourceGrant,
			State:  membershipdomain.StateRevoked,
			Reason: "误操作",
		},
		ActiveSessions:      2,
		LastAuthenticatedAt: &authenticatedAt,
	}
	repo := &fakeAdminRepository{detail: want, found: true}
	svc := NewAdminService(repo)

	got, err := svc.GetAdmin(context.Background(), 42)
	if err != nil {
		t.Fatalf("GetAdmin() unexpected error: %v", err)
	}
	if repo.getCalls != 1 || repo.getID != 42 {
		t.Fatalf("repository calls = %d (id %d), want 1 call for id 42", repo.getCalls, repo.getID)
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("GetAdmin() = %+v, want %+v", got, want)
	}
}

func TestAdminGetReturnsNotFound(t *testing.T) {
	repo := &fakeAdminRepository{}
	svc := NewAdminService(repo)

	_, err := svc.GetAdmin(context.Background(), 42)
	if !errors.Is(err, sharederror.ErrNotFound) {
		t.Fatalf("GetAdmin() expected not found error, got %v", err)
	}
	if kind := outerKind(t, err); kind != sharederror.KindNotFound {
		t.Fatalf("GetAdmin() expected not found as the outer kind, got kind %s (%v)", kind, err)
	}
	if repo.getCalls != 1 || repo.getID != 42 {
		t.Fatalf("repository calls = %d (id %d), want 1 call for id 42", repo.getCalls, repo.getID)
	}
}

func TestAdminGetWrapsRepositoryError(t *testing.T) {
	repoErr := errors.New("database is unavailable")
	repo := &fakeAdminRepository{getErr: repoErr}
	svc := NewAdminService(repo)

	_, err := svc.GetAdmin(context.Background(), 42)
	if kind := outerKind(t, err); kind != sharederror.KindInternal {
		t.Fatalf("GetAdmin() expected internal error, got %v (kind %s)", err, kind)
	}
	if !errors.Is(err, repoErr) {
		t.Fatalf("GetAdmin() expected to keep the repository error, got %v", err)
	}
}

func TestAdminGetRejectsNonPositiveID(t *testing.T) {
	cases := []struct {
		name string
		id   int64
	}{
		{name: "zero", id: 0},
		{name: "negative", id: -1},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			repo := &fakeAdminRepository{}
			svc := NewAdminService(repo)

			_, err := svc.GetAdmin(context.Background(), tc.id)
			if kind := outerKind(t, err); kind != sharederror.KindValidation {
				t.Fatalf("GetAdmin(%d) expected validation error, got %v (kind %s)", tc.id, err, kind)
			}
			if repo.getCalls != 0 {
				t.Fatalf("repository calls = %d, want 0", repo.getCalls)
			}
		})
	}
}

// fakeAdminRepository 记录收到的筛选条件与用户 ID，并返回预设的结果。
type fakeAdminRepository struct {
	listCalls  int
	listFilter domain.AdminListFilter
	listResult domain.AdminListResult
	listErr    error

	getCalls int
	getID    int64
	detail   domain.AdminUserDetail
	found    bool
	getErr   error

	profileCalls  int
	profileID     int64
	profileActor  ports.AdminActor
	profileType   domain.UserType
	profileNote   string
	profileResult domain.AdminUserProfileResult
	profileErr    error

	statusCalls  int
	statusID     int64
	statusActor  ports.AdminActor
	statusTarget domain.Status
	statusReason string
	statusResult domain.AdminUserStatusResult
	statusErr    error
}

func (f *fakeAdminRepository) ListAdmin(_ context.Context, filter domain.AdminListFilter) (domain.AdminListResult, error) {
	f.listCalls++
	f.listFilter = filter
	return f.listResult, f.listErr
}

func (f *fakeAdminRepository) GetAdmin(_ context.Context, userID int64) (domain.AdminUserDetail, bool, error) {
	f.getCalls++
	f.getID = userID
	return f.detail, f.found, f.getErr
}

func (f *fakeAdminRepository) UpdateAdminProfile(_ context.Context, userID int64, actor ports.AdminActor, userType domain.UserType, adminNote string) (domain.AdminUserProfileResult, error) {
	f.profileCalls++
	f.profileID = userID
	f.profileActor = actor
	f.profileType = userType
	f.profileNote = adminNote
	return f.profileResult, f.profileErr
}

func (f *fakeAdminRepository) UpdateAdminStatus(_ context.Context, userID int64, actor ports.AdminActor, status domain.Status, reason string) (domain.AdminUserStatusResult, error) {
	f.statusCalls++
	f.statusID = userID
	f.statusActor = actor
	f.statusTarget = status
	f.statusReason = reason
	return f.statusResult, f.statusErr
}

var _ ports.AdminRepository = (*fakeAdminRepository)(nil)

func TestAdminUpdateProfileValidationAndSuccess(t *testing.T) {
	now := time.Date(2026, 12, 19, 3, 0, 0, 0, time.UTC)
	actor := ports.AdminActor{AdminUserID: 7, Username: "ops-admin"}

	t.Run("rejects invalid inputs before touching repository", func(t *testing.T) {
		repo := &fakeAdminRepository{}
		svc := NewAdminService(repo)

		if _, err := svc.UpdateAdminProfile(context.Background(), 0, actor, UpdateAdminProfileCommand{UserType: "normal"}); outerKind(t, err) != sharederror.KindValidation {
			t.Fatalf("expected validation error for id=0, got %v", err)
		}
		if _, err := svc.UpdateAdminProfile(context.Background(), 42, actor, UpdateAdminProfileCommand{UserType: "vip"}); outerKind(t, err) != sharederror.KindValidation {
			t.Fatalf("expected validation error for bad user_type, got %v", err)
		}
		if _, err := svc.UpdateAdminProfile(context.Background(), 42, actor, UpdateAdminProfileCommand{UserType: "test", AdminNote: "bad\x00note"}); outerKind(t, err) != sharederror.KindValidation {
			t.Fatalf("expected validation error for NUL note, got %v", err)
		}
		if repo.profileCalls != 0 {
			t.Fatalf("repository profileCalls = %d, want 0", repo.profileCalls)
		}
	})

	t.Run("normalizes and persists profile", func(t *testing.T) {
		want := domain.AdminUserProfileResult{
			UserType:         domain.UserTypeInternal,
			UserTypeSource:   domain.UserTypeSourceManual,
			AdminNote:        "内部成员",
			ProfileUpdatedBy: "ops-admin",
			ProfileUpdatedAt: now,
		}
		repo := &fakeAdminRepository{profileResult: want}
		svc := NewAdminService(repo)

		got, err := svc.UpdateAdminProfile(context.Background(), 42, actor, UpdateAdminProfileCommand{
			UserType:  " INTERNAL ",
			AdminNote: "  内部成员  ",
		})
		if err != nil {
			t.Fatalf("UpdateAdminProfile() unexpected error: %v", err)
		}
		if got != want || repo.profileCalls != 1 || repo.profileID != 42 || repo.profileActor != actor || repo.profileType != domain.UserTypeInternal || repo.profileNote != "内部成员" {
			t.Fatalf("got=%+v repo=(calls=%d id=%d actor=%+v type=%s note=%q)", got, repo.profileCalls, repo.profileID, repo.profileActor, repo.profileType, repo.profileNote)
		}
	})

	t.Run("preserves not found and wraps internal error", func(t *testing.T) {
		repo := &fakeAdminRepository{profileErr: sharederror.New(sharederror.KindNotFound, "user not found")}
		svc := NewAdminService(repo)
		if _, err := svc.UpdateAdminProfile(context.Background(), 42, actor, UpdateAdminProfileCommand{UserType: "normal"}); outerKind(t, err) != sharederror.KindNotFound {
			t.Fatalf("expected not found, got %v", err)
		}

		dbErr := errors.New("connection lost")
		repo.profileErr = dbErr
		_, err := svc.UpdateAdminProfile(context.Background(), 42, actor, UpdateAdminProfileCommand{UserType: "normal"})
		if outerKind(t, err) != sharederror.KindInternal || !errors.Is(err, dbErr) {
			t.Fatalf("expected wrapped internal error, got %v", err)
		}
	})
}

func TestAdminUpdateStatusValidationConflictAndSuccess(t *testing.T) {
	now := time.Date(2026, 12, 19, 3, 0, 0, 0, time.UTC)
	actor := ports.AdminActor{AdminUserID: 7, Username: "ops-admin"}

	t.Run("rejects invalid inputs before touching repository", func(t *testing.T) {
		repo := &fakeAdminRepository{}
		svc := NewAdminService(repo)

		if _, err := svc.UpdateAdminStatus(context.Background(), -1, actor, UpdateAdminStatusCommand{Status: "frozen", Reason: "违规"}); outerKind(t, err) != sharederror.KindValidation {
			t.Fatalf("expected validation error for id=-1, got %v", err)
		}
		if _, err := svc.UpdateAdminStatus(context.Background(), 42, actor, UpdateAdminStatusCommand{Status: "banned", Reason: "违规"}); outerKind(t, err) != sharederror.KindValidation {
			t.Fatalf("expected validation error for bad status, got %v", err)
		}
		if _, err := svc.UpdateAdminStatus(context.Background(), 42, actor, UpdateAdminStatusCommand{Status: "frozen", Reason: "   "}); outerKind(t, err) != sharederror.KindValidation {
			t.Fatalf("expected validation error for blank reason, got %v", err)
		}
		if repo.statusCalls != 0 {
			t.Fatalf("repository statusCalls = %d, want 0", repo.statusCalls)
		}
	})

	t.Run("normalizes and updates status", func(t *testing.T) {
		want := domain.AdminUserStatusResult{Status: domain.StatusFrozen, UpdatedAt: now}
		repo := &fakeAdminRepository{statusResult: want}
		svc := NewAdminService(repo)

		got, err := svc.UpdateAdminStatus(context.Background(), 42, actor, UpdateAdminStatusCommand{
			Status: " FROZEN ",
			Reason: "  风控拦截  ",
		})
		if err != nil {
			t.Fatalf("UpdateAdminStatus() unexpected error: %v", err)
		}
		if got != want || repo.statusCalls != 1 || repo.statusID != 42 || repo.statusTarget != domain.StatusFrozen || repo.statusReason != "风控拦截" {
			t.Fatalf("got=%+v repo=(calls=%d id=%d target=%s reason=%q)", got, repo.statusCalls, repo.statusID, repo.statusTarget, repo.statusReason)
		}
	})

	t.Run("preserves conflict and not found, wraps internal error", func(t *testing.T) {
		repo := &fakeAdminRepository{statusErr: sharederror.New(sharederror.KindConflict, "用户状态未变化")}
		svc := NewAdminService(repo)
		if _, err := svc.UpdateAdminStatus(context.Background(), 42, actor, UpdateAdminStatusCommand{Status: "frozen", Reason: "重复"}); outerKind(t, err) != sharederror.KindConflict {
			t.Fatalf("expected conflict error, got %v", err)
		}

		repo.statusErr = sharederror.New(sharederror.KindNotFound, "user not found")
		if _, err := svc.UpdateAdminStatus(context.Background(), 42, actor, UpdateAdminStatusCommand{Status: "frozen", Reason: "不存在"}); outerKind(t, err) != sharederror.KindNotFound {
			t.Fatalf("expected not found error, got %v", err)
		}

		dbErr := errors.New("tx failed")
		repo.statusErr = dbErr
		_, err := svc.UpdateAdminStatus(context.Background(), 42, actor, UpdateAdminStatusCommand{Status: "active", Reason: "恢复"})
		if outerKind(t, err) != sharederror.KindInternal || !errors.Is(err, dbErr) {
			t.Fatalf("expected wrapped internal error, got %v", err)
		}
	})
}
