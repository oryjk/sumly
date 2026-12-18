package domain

import (
	"errors"
	"strings"
	"testing"
	"time"

	sharederror "gitee.com/oryjk/sumly/sumly_go/internal/shared/domain"
)

var testNow = time.Date(2026, 12, 19, 9, 30, 0, 0, time.UTC)

func timePtr(t time.Time) *time.Time {
	return &t
}

// sameTime 比较两个可空时间：都为 nil 或指向同一时刻时相等。
func sameTime(a, b *time.Time) bool {
	if a == nil || b == nil {
		return a == b
	}
	return a.Equal(*b)
}

func TestNormalizeReason(t *testing.T) {
	cases := []struct {
		name    string
		reason  string
		want    string
		wantErr bool
	}{
		{name: "trims surrounding whitespace", reason: "  活动赠送 ", want: "活动赠送"},
		{name: "empty", reason: "", wantErr: true},
		{name: "whitespace only", reason: "   ", wantErr: true},
		{name: "exactly 200 characters", reason: strings.Repeat("a", 200), want: strings.Repeat("a", 200)},
		{name: "200 multibyte characters", reason: strings.Repeat("赠", 200), want: strings.Repeat("赠", 200)},
		{name: "201 characters", reason: strings.Repeat("a", 201), wantErr: true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got, err := NormalizeReason(tc.reason)
			if tc.wantErr {
				if !errors.Is(err, sharederror.ErrValidation) {
					t.Fatalf("NormalizeReason(%q) expected validation error, got %v", tc.reason, err)
				}
				return
			}
			if err != nil {
				t.Fatalf("NormalizeReason(%q) unexpected error: %v", tc.reason, err)
			}
			if got != tc.want {
				t.Fatalf("NormalizeReason(%q) = %q, want %q", tc.reason, got, tc.want)
			}
		})
	}
}

func TestValidateExpiry(t *testing.T) {
	cases := []struct {
		name      string
		expiresAt *time.Time
		wantErr   bool
	}{
		{name: "nil means permanent", expiresAt: nil},
		{name: "later than now", expiresAt: timePtr(testNow.Add(time.Minute))},
		{name: "earlier than now", expiresAt: timePtr(testNow.Add(-time.Minute)), wantErr: true},
		{name: "equal to now", expiresAt: timePtr(testNow), wantErr: true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			err := ValidateExpiry(tc.expiresAt, testNow)
			if tc.wantErr {
				if !errors.Is(err, sharederror.ErrValidation) {
					t.Fatalf("ValidateExpiry(%v) expected validation error, got %v", tc.expiresAt, err)
				}
				return
			}
			if err != nil {
				t.Fatalf("ValidateExpiry(%v) unexpected error: %v", tc.expiresAt, err)
			}
		})
	}
}

func TestGrantStateAt(t *testing.T) {
	grantedAt := testNow.Add(-72 * time.Hour)
	revokedAt := testNow.Add(-time.Hour)
	cases := []struct {
		name       string
		grant      Grant
		wantState  State
		wantActive bool
	}{
		{
			name:       "no expiry is permanent",
			grant:      Grant{GrantedAt: grantedAt},
			wantState:  StatePermanent,
			wantActive: true,
		},
		{
			name:       "future expiry is timed",
			grant:      Grant{GrantedAt: grantedAt, ExpiresAt: timePtr(testNow.Add(time.Minute))},
			wantState:  StateTimed,
			wantActive: true,
		},
		{
			name:      "past expiry is expired",
			grant:     Grant{GrantedAt: grantedAt, ExpiresAt: timePtr(testNow.Add(-time.Minute))},
			wantState: StateExpired,
		},
		{
			name:      "expiry equal to now is expired",
			grant:     Grant{GrantedAt: grantedAt, ExpiresAt: timePtr(testNow)},
			wantState: StateExpired,
		},
		{
			name:      "revoked",
			grant:     Grant{GrantedAt: grantedAt, RevokedAt: timePtr(revokedAt)},
			wantState: StateRevoked,
		},
		{
			name:      "revoked wins over expired",
			grant:     Grant{GrantedAt: grantedAt, ExpiresAt: timePtr(testNow.Add(-time.Minute)), RevokedAt: timePtr(revokedAt)},
			wantState: StateRevoked,
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := tc.grant.StateAt(testNow); got != tc.wantState {
				t.Fatalf("StateAt() = %q, want %q", got, tc.wantState)
			}
			if got := tc.grant.ActiveAt(testNow); got != tc.wantActive {
				t.Fatalf("ActiveAt() = %v, want %v", got, tc.wantActive)
			}
		})
	}
}

func TestGrantSetKeepsGrantedAtWhileActive(t *testing.T) {
	grantedAt := testNow.Add(-72 * time.Hour)
	timedExpiry := testNow.Add(24 * time.Hour)
	newExpiry := testNow.Add(30 * 24 * time.Hour)
	cases := []struct {
		name      string
		grant     Grant
		expiresAt *time.Time
	}{
		{
			name:      "permanent to timed",
			grant:     Grant{UserID: 7, GrantedAt: grantedAt, Reason: "首次赠送"},
			expiresAt: timePtr(newExpiry),
		},
		{
			name:      "timed to permanent",
			grant:     Grant{UserID: 7, GrantedAt: grantedAt, ExpiresAt: timePtr(timedExpiry), Reason: "首次赠送"},
			expiresAt: nil,
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			updated, err := tc.grant.Set(testNow, tc.expiresAt, "  活动赠送  ")
			if err != nil {
				t.Fatalf("Set() unexpected error: %v", err)
			}
			if !updated.GrantedAt.Equal(tc.grant.GrantedAt) {
				t.Fatalf("GrantedAt = %v, want %v", updated.GrantedAt, tc.grant.GrantedAt)
			}
			if !sameTime(updated.ExpiresAt, tc.expiresAt) {
				t.Fatalf("ExpiresAt = %v, want %v", updated.ExpiresAt, tc.expiresAt)
			}
			if updated.Reason != "活动赠送" {
				t.Fatalf("Reason = %q, want %q", updated.Reason, "活动赠送")
			}
			if updated.RevokedAt != nil {
				t.Fatalf("RevokedAt = %v, want nil", updated.RevokedAt)
			}
			if updated.UserID != tc.grant.UserID {
				t.Fatalf("UserID = %d, want %d", updated.UserID, tc.grant.UserID)
			}
		})
	}
}

func TestGrantSetRefreshesGrantedAtWhenInactive(t *testing.T) {
	grantedAt := testNow.Add(-72 * time.Hour)
	revokedAt := testNow.Add(-time.Hour)
	newExpiry := testNow.Add(30 * 24 * time.Hour)
	cases := []struct {
		name  string
		grant Grant
	}{
		{
			name:  "revoked",
			grant: Grant{UserID: 7, GrantedAt: grantedAt, RevokedAt: timePtr(revokedAt), Reason: "首次赠送"},
		},
		{
			name:  "expired",
			grant: Grant{UserID: 7, GrantedAt: grantedAt, ExpiresAt: timePtr(testNow.Add(-time.Minute)), Reason: "首次赠送"},
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			updated, err := tc.grant.Set(testNow, timePtr(newExpiry), "活动赠送")
			if err != nil {
				t.Fatalf("Set() unexpected error: %v", err)
			}
			if !updated.GrantedAt.Equal(testNow) {
				t.Fatalf("GrantedAt = %v, want %v", updated.GrantedAt, testNow)
			}
			if updated.RevokedAt != nil {
				t.Fatalf("RevokedAt = %v, want nil", updated.RevokedAt)
			}
		})
	}
}

func TestGrantRevoke(t *testing.T) {
	grantedAt := testNow.Add(-72 * time.Hour)
	cases := []struct {
		name    string
		grant   Grant
		wantErr bool
	}{
		{name: "permanent", grant: Grant{UserID: 7, GrantedAt: grantedAt}},
		{name: "timed", grant: Grant{UserID: 7, GrantedAt: grantedAt, ExpiresAt: timePtr(testNow.Add(time.Minute))}},
		{name: "revoked", grant: Grant{UserID: 7, GrantedAt: grantedAt, RevokedAt: timePtr(testNow.Add(-time.Hour))}, wantErr: true},
		{name: "expired", grant: Grant{UserID: 7, GrantedAt: grantedAt, ExpiresAt: timePtr(testNow.Add(-time.Minute))}, wantErr: true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			revoked, err := tc.grant.Revoke(testNow)
			if tc.wantErr {
				if !errors.Is(err, ErrNoActiveGrant) {
					t.Fatalf("Revoke() expected ErrNoActiveGrant, got %v", err)
				}
				return
			}
			if err != nil {
				t.Fatalf("Revoke() unexpected error: %v", err)
			}
			if revoked.RevokedAt == nil || !revoked.RevokedAt.Equal(testNow) {
				t.Fatalf("RevokedAt = %v, want %v", revoked.RevokedAt, testNow)
			}
		})
	}
}

func TestNewSnapshot(t *testing.T) {
	if got := NewSnapshot(nil, testNow); got != nil {
		t.Fatalf("NewSnapshot(nil) = %+v, want nil", got)
	}

	grantedAt := testNow.Add(-72 * time.Hour)
	expiresAt := testNow.Add(24 * time.Hour)
	revokedAt := testNow.Add(-time.Hour)
	cases := []struct {
		name      string
		grant     Grant
		wantState State
	}{
		{
			name:      "active timed",
			grant:     Grant{UserID: 7, GrantedAt: grantedAt, ExpiresAt: timePtr(expiresAt), Reason: "活动赠送"},
			wantState: StateTimed,
		},
		{
			name:      "revoked",
			grant:     Grant{UserID: 7, GrantedAt: grantedAt, RevokedAt: timePtr(revokedAt), Reason: "活动赠送"},
			wantState: StateRevoked,
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			snapshot := NewSnapshot(&tc.grant, testNow)
			if snapshot == nil {
				t.Fatal("NewSnapshot() = nil, want snapshot")
			}
			if snapshot.Source != SourceGrant {
				t.Fatalf("Source = %q, want %q", snapshot.Source, SourceGrant)
			}
			if snapshot.State != tc.wantState {
				t.Fatalf("State = %q, want %q", snapshot.State, tc.wantState)
			}
			if snapshot.GrantedAt == nil || !snapshot.GrantedAt.Equal(tc.grant.GrantedAt) {
				t.Fatalf("GrantedAt = %v, want %v", snapshot.GrantedAt, tc.grant.GrantedAt)
			}
			if !sameTime(snapshot.ExpiresAt, tc.grant.ExpiresAt) {
				t.Fatalf("ExpiresAt = %v, want %v", snapshot.ExpiresAt, tc.grant.ExpiresAt)
			}
			if !sameTime(snapshot.RevokedAt, tc.grant.RevokedAt) {
				t.Fatalf("RevokedAt = %v, want %v", snapshot.RevokedAt, tc.grant.RevokedAt)
			}
			if snapshot.Reason != tc.grant.Reason {
				t.Fatalf("Reason = %q, want %q", snapshot.Reason, tc.grant.Reason)
			}
		})
	}
}

func TestNewGrant(t *testing.T) {
	expiresAt := testNow.Add(24 * time.Hour)
	cases := []struct {
		name      string
		expiresAt *time.Time
	}{
		{name: "permanent", expiresAt: nil},
		{name: "timed", expiresAt: timePtr(expiresAt)},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			grant, err := NewGrant(7, testNow, tc.expiresAt, "  活动赠送  ")
			if err != nil {
				t.Fatalf("NewGrant() unexpected error: %v", err)
			}
			if grant.UserID != 7 {
				t.Fatalf("UserID = %d, want 7", grant.UserID)
			}
			if !grant.GrantedAt.Equal(testNow) {
				t.Fatalf("GrantedAt = %v, want %v", grant.GrantedAt, testNow)
			}
			if !sameTime(grant.ExpiresAt, tc.expiresAt) {
				t.Fatalf("ExpiresAt = %v, want %v", grant.ExpiresAt, tc.expiresAt)
			}
			if grant.RevokedAt != nil {
				t.Fatalf("RevokedAt = %v, want nil", grant.RevokedAt)
			}
			if grant.Reason != "活动赠送" {
				t.Fatalf("Reason = %q, want %q", grant.Reason, "活动赠送")
			}
		})
	}
}

func TestNewGrantAndSetRejectInvalidInput(t *testing.T) {
	cases := []struct {
		name      string
		expiresAt *time.Time
		reason    string
	}{
		{name: "blank reason", expiresAt: timePtr(testNow.Add(time.Minute)), reason: "   "},
		{name: "201 characters", expiresAt: timePtr(testNow.Add(time.Minute)), reason: strings.Repeat("a", 201)},
		{name: "earlier than now", expiresAt: timePtr(testNow.Add(-time.Minute)), reason: "活动赠送"},
		{name: "equal to now", expiresAt: timePtr(testNow), reason: "活动赠送"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if _, err := NewGrant(7, testNow, tc.expiresAt, tc.reason); !errors.Is(err, sharederror.ErrValidation) {
				t.Fatalf("NewGrant() expected validation error, got %v", err)
			}
			grant := Grant{UserID: 7, GrantedAt: testNow.Add(-time.Hour)}
			if _, err := grant.Set(testNow, tc.expiresAt, tc.reason); !errors.Is(err, sharederror.ErrValidation) {
				t.Fatalf("Set() expected validation error, got %v", err)
			}
		})
	}
}
