package postgres_test

import (
	"context"
	"testing"
	"time"

	"gitee.com/oryjk/sumly/sumly_go/internal/notifications/adapters/postgres"
	"gitee.com/oryjk/sumly/sumly_go/internal/notifications/ports"
	"gitee.com/oryjk/sumly/sumly_go/internal/testsupport"
)

func TestPurgePreservesActiveBaselinesAndRecentCooldowns(t *testing.T) {
	pool := testsupport.OpenTestPostgres(t)
	store := postgres.NewStore(pool)
	ctx := context.Background()

	const devID = "11111111-1111-1111-1111-111111111111"
	now := time.Now().UTC().Truncate(time.Second)

	// 1. Active baseline from 10 seconds ago must survive Purge(now)
	if err := store.PutBaseline(ctx, devID, "guest", "active-hash", ports.Baseline{
		PreviousPrice: 600,
		PreviousAsOf:  now.Add(-10 * time.Second),
		Armed:         true,
	}); err != nil {
		t.Fatal(err)
	}

	// 2. Old baseline still within 24h cooldown must survive Purge(now)
	recentTrigger := now.Add(-2 * time.Hour)
	if err := store.PutBaseline(ctx, devID, "guest", "cooldown-hash", ports.Baseline{
		PreviousPrice:   610,
		PreviousAsOf:    now.Add(-8 * 24 * time.Hour),
		Armed:           false,
		LastTriggeredAt: &recentTrigger,
	}); err != nil {
		t.Fatal(err)
	}

	// 3. Stale baseline (> 7 days old and no active cooldown) must be purged
	oldTrigger := now.Add(-48 * time.Hour)
	if err := store.PutBaseline(ctx, devID, "guest", "stale-hash", ports.Baseline{
		PreviousPrice:   500,
		PreviousAsOf:    now.Add(-10 * 24 * time.Hour),
		Armed:           false,
		LastTriggeredAt: &oldTrigger,
	}); err != nil {
		t.Fatal(err)
	}

	if err := store.Purge(ctx, now); err != nil {
		t.Fatalf("Purge: %v", err)
	}

	got, err := store.Baselines(ctx, devID, "guest")
	if err != nil {
		t.Fatalf("Baselines: %v", err)
	}
	if _, ok := got["active-hash"]; !ok {
		t.Fatal("active baseline was erroneously purged")
	}
	if _, ok := got["cooldown-hash"]; !ok {
		t.Fatal("baseline within 24h cooldown was erroneously purged")
	}
	if _, ok := got["stale-hash"]; ok {
		t.Fatal("stale baseline should have been purged")
	}
}
