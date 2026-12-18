package application

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"gitee.com/oryjk/sumly/sumly_go/internal/membership/domain"
	"gitee.com/oryjk/sumly/sumly_go/internal/membership/ports"
	sharederror "gitee.com/oryjk/sumly/sumly_go/internal/shared/domain"
)

var testActor = ports.Actor{AdminUserID: 7, Username: "ops"}

// fakeStore 记录收到的调用参数，用预设的 current 驱动 mutate 并返回结果。
type fakeStore struct {
	current *domain.Grant
	calls   int
	userID  int64
	actor   ports.Actor
	action  string
	note    string
}

func (f *fakeStore) Apply(_ context.Context, userID int64, actor ports.Actor, action string, note string, mutate ports.ApplyFunc) (domain.Grant, error) {
	f.calls++
	f.userID = userID
	f.actor = actor
	f.action = action
	f.note = note
	return mutate(f.current)
}

func TestSetGrantRejectsInvalidReason(t *testing.T) {
	cases := []struct {
		name   string
		reason string
	}{
		{name: "blank", reason: "   "},
		{name: "201 characters", reason: strings.Repeat("a", 201)},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			store := &fakeStore{}
			svc := NewService(store)
			expiresAt := time.Now().Add(time.Hour)

			_, err := svc.SetGrant(context.Background(), 42, testActor, SetGrantCommand{ExpiresAt: &expiresAt, Reason: tc.reason})
			if !errors.Is(err, sharederror.ErrValidation) {
				t.Fatalf("SetGrant() expected validation error, got %v", err)
			}
			if store.calls != 0 {
				t.Fatalf("store calls = %d, want 0", store.calls)
			}
		})
	}
}

func TestSetGrantRejectsPastExpiry(t *testing.T) {
	store := &fakeStore{}
	svc := NewService(store)
	expiresAt := time.Now().Add(-time.Minute)

	_, err := svc.SetGrant(context.Background(), 42, testActor, SetGrantCommand{ExpiresAt: &expiresAt, Reason: "活动赠送"})
	if !errors.Is(err, sharederror.ErrValidation) {
		t.Fatalf("SetGrant() expected validation error, got %v", err)
	}
	if store.calls != 0 {
		t.Fatalf("store calls = %d, want 0", store.calls)
	}
}

func TestSetGrantCreatesWhenNoRecord(t *testing.T) {
	store := &fakeStore{}
	svc := NewService(store)
	expiresAt := time.Now().Add(72 * time.Hour)

	before := time.Now()
	created, err := svc.SetGrant(context.Background(), 42, testActor, SetGrantCommand{ExpiresAt: &expiresAt, Reason: "  活动赠送  "})
	if err != nil {
		t.Fatalf("SetGrant() unexpected error: %v", err)
	}
	after := time.Now()

	if created.UserID != 42 {
		t.Fatalf("UserID = %d, want 42", created.UserID)
	}
	if created.ExpiresAt == nil || !created.ExpiresAt.Equal(expiresAt) {
		t.Fatalf("ExpiresAt = %v, want %v", created.ExpiresAt, expiresAt)
	}
	if created.Reason != "活动赠送" {
		t.Fatalf("Reason = %q, want %q", created.Reason, "活动赠送")
	}
	if created.GrantedAt.Before(before) || created.GrantedAt.After(after) {
		t.Fatalf("GrantedAt = %v, want between %v and %v", created.GrantedAt, before, after)
	}
	if created.RevokedAt != nil {
		t.Fatalf("RevokedAt = %v, want nil", created.RevokedAt)
	}
	if store.calls != 1 {
		t.Fatalf("store calls = %d, want 1", store.calls)
	}
	if store.userID != 42 {
		t.Fatalf("store userID = %d, want 42", store.userID)
	}
	if store.actor != testActor {
		t.Fatalf("store actor = %+v, want %+v", store.actor, testActor)
	}
	if store.action != domain.ActionGrantSet {
		t.Fatalf("store action = %q, want %q", store.action, domain.ActionGrantSet)
	}
	if store.note != "活动赠送" {
		t.Fatalf("store note = %q, want %q", store.note, "活动赠送")
	}
}

func TestSetGrantModifiesActiveGrant(t *testing.T) {
	grantedAt := time.Now().Add(-72 * time.Hour)
	store := &fakeStore{current: &domain.Grant{UserID: 42, GrantedAt: grantedAt, Reason: "首次赠送"}}
	svc := NewService(store)
	newExpiry := time.Now().Add(30 * 24 * time.Hour)

	updated, err := svc.SetGrant(context.Background(), 42, testActor, SetGrantCommand{ExpiresAt: &newExpiry, Reason: "活动赠送"})
	if err != nil {
		t.Fatalf("SetGrant() unexpected error: %v", err)
	}
	if !updated.GrantedAt.Equal(grantedAt) {
		t.Fatalf("GrantedAt = %v, want %v", updated.GrantedAt, grantedAt)
	}
	if updated.ExpiresAt == nil || !updated.ExpiresAt.Equal(newExpiry) {
		t.Fatalf("ExpiresAt = %v, want %v", updated.ExpiresAt, newExpiry)
	}
}

func TestRevokeRejectsInvalidReason(t *testing.T) {
	cases := []struct {
		name   string
		reason string
	}{
		{name: "blank", reason: "   "},
		{name: "201 characters", reason: strings.Repeat("a", 201)},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			store := &fakeStore{current: &domain.Grant{UserID: 42, GrantedAt: time.Now().Add(-time.Hour)}}
			svc := NewService(store)

			_, err := svc.Revoke(context.Background(), 42, testActor, RevokeCommand{Reason: tc.reason})
			if !errors.Is(err, sharederror.ErrValidation) {
				t.Fatalf("Revoke() expected validation error, got %v", err)
			}
			if store.calls != 0 {
				t.Fatalf("store calls = %d, want 0", store.calls)
			}
		})
	}
}

func TestRevokeWithoutActiveGrantReturnsConflict(t *testing.T) {
	revokedAt := time.Now().Add(-time.Hour)
	cases := []struct {
		name    string
		current *domain.Grant
	}{
		{name: "no record", current: nil},
		{
			name:    "already revoked",
			current: &domain.Grant{UserID: 42, GrantedAt: time.Now().Add(-2 * time.Hour), RevokedAt: &revokedAt},
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			store := &fakeStore{current: tc.current}
			svc := NewService(store)

			_, err := svc.Revoke(context.Background(), 42, testActor, RevokeCommand{Reason: "误操作"})
			if !errors.Is(err, domain.ErrNoActiveGrant) {
				t.Fatalf("Revoke() expected ErrNoActiveGrant, got %v", err)
			}
			if store.calls != 1 {
				t.Fatalf("store calls = %d, want 1", store.calls)
			}
		})
	}
}

func TestRevokeRecordsReasonAsNote(t *testing.T) {
	store := &fakeStore{current: &domain.Grant{UserID: 42, GrantedAt: time.Now().Add(-time.Hour), Reason: "活动赠送"}}
	svc := NewService(store)

	before := time.Now()
	revoked, err := svc.Revoke(context.Background(), 42, testActor, RevokeCommand{Reason: "  误操作  "})
	if err != nil {
		t.Fatalf("Revoke() unexpected error: %v", err)
	}
	after := time.Now()

	if store.action != domain.ActionGrantRevoke {
		t.Fatalf("store action = %q, want %q", store.action, domain.ActionGrantRevoke)
	}
	if store.note != "误操作" {
		t.Fatalf("store note = %q, want %q", store.note, "误操作")
	}
	if revoked.RevokedAt == nil {
		t.Fatal("RevokedAt = nil, want revoke time")
	}
	if revoked.RevokedAt.Before(before) || revoked.RevokedAt.After(after) {
		t.Fatalf("RevokedAt = %v, want between %v and %v", revoked.RevokedAt, before, after)
	}
	if store.calls != 1 {
		t.Fatalf("store calls = %d, want 1", store.calls)
	}
	if store.userID != 42 {
		t.Fatalf("store userID = %d, want 42", store.userID)
	}
	if store.actor != testActor {
		t.Fatalf("store actor = %+v, want %+v", store.actor, testActor)
	}
}
