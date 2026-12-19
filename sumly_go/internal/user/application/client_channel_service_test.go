package application

import (
	"context"
	"errors"
	"testing"

	"gitee.com/oryjk/sumly/sumly_go/internal/user/domain"
	"gitee.com/oryjk/sumly/sumly_go/internal/user/ports"
)

type fakeClientChannelRepository struct {
	calls   int
	userID  int64
	channel domain.ClientChannel
	err     error
}

func (f *fakeClientChannelRepository) RecordClientChannel(_ context.Context, userID int64, channel domain.ClientChannel) error {
	f.calls++
	f.userID = userID
	f.channel = channel
	return f.err
}

var _ ports.ClientChannelRepository = (*fakeClientChannelRepository)(nil)

func TestClientChannelServiceRecord(t *testing.T) {
	t.Run("accepts whitelisted channels case-insensitively", func(t *testing.T) {
		repo := &fakeClientChannelRepository{}
		svc := NewClientChannelService(repo)

		if err := svc.Record(context.Background(), 42, "  TestFlight "); err != nil {
			t.Fatalf("Record() unexpected error: %v", err)
		}
		if repo.calls != 1 || repo.userID != 42 || repo.channel != domain.ClientChannelTestFlight {
			t.Fatalf("repo = (calls=%d user=%d channel=%q)", repo.calls, repo.userID, repo.channel)
		}
	})

	t.Run("silently ignores invalid channels or non-positive user id", func(t *testing.T) {
		repo := &fakeClientChannelRepository{}
		svc := NewClientChannelService(repo)

		for _, tc := range []struct {
			userID int64
			raw    string
		}{
			{0, "appstore"},
			{-5, "debug"},
			{42, ""},
			{42, "   "},
			{42, "unknown"},
			{42, "beta"},
		} {
			if err := svc.Record(context.Background(), tc.userID, tc.raw); err != nil {
				t.Fatalf("Record(%d, %q) unexpected error: %v", tc.userID, tc.raw, err)
			}
		}
		if repo.calls != 0 {
			t.Fatalf("repo calls = %d, want 0", repo.calls)
		}
	})

	t.Run("propagates repository error for caller to warn without blocking", func(t *testing.T) {
		dbErr := errors.New("db unavailable")
		repo := &fakeClientChannelRepository{err: dbErr}
		svc := NewClientChannelService(repo)

		if err := svc.Record(context.Background(), 42, "debug"); !errors.Is(err, dbErr) {
			t.Fatalf("Record() error = %v, want %v", err, dbErr)
		}
	})
}
