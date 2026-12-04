package postgres

import (
	"context"
	"encoding/json"
	"testing"
	"time"

	"gitee.com/oryjk/sumly/sumly_go/internal/analytics/domain"
	"gitee.com/oryjk/sumly/sumly_go/internal/testsupport"
)

func TestEncodeProps(t *testing.T) {
	raw, err := encodeProps(nil)
	if err != nil || string(raw) != "{}" {
		t.Fatalf("encodeProps(nil) = (%q, %v)", string(raw), err)
	}

	raw, err = encodeProps(map[string]string{"source": "home"})
	if err != nil {
		t.Fatalf("encodeProps failed: %v", err)
	}
	var decoded map[string]string
	if err := json.Unmarshal(raw, &decoded); err != nil {
		t.Fatalf("unmarshal encoded props: %v", err)
	}
	if decoded["source"] != "home" {
		t.Fatalf("decoded props = %+v", decoded)
	}
}

func TestRepositoryInsertAndSummarizeSince(t *testing.T) {
	pool := testsupport.OpenTestPostgres(t)
	repo := NewRepository(pool)
	ctx := context.Background()

	installA := "550e8400-e29b-41d4-a716-446655440001"
	installB := "550e8400-e29b-41d4-a716-446655440002"

	events := []domain.Event{
		{InstallID: installA, EventName: domain.EventAppOpen, Platform: domain.PlatformIOS, AppVersion: "1.0.7", Language: "zh-Hans", Props: map[string]string{"source": "cold"}},
		{InstallID: installA, EventName: domain.EventAppOpen, Platform: domain.PlatformIOS, AppVersion: "1.0.7", Language: "zh-Hans"},
		{InstallID: installB, EventName: domain.EventAppOpen, Platform: domain.PlatformAndroid, AppVersion: "1.0.7", Language: "en"},
		{InstallID: installA, EventName: domain.EventHoldingCreated, Platform: domain.PlatformIOS, AppVersion: "1.0.7", Language: "zh-Hans"},
	}
	for _, ev := range events {
		if err := repo.Insert(ctx, ev); err != nil {
			t.Fatalf("Insert failed: %v", err)
		}
	}

	// Insert an old event outside the 7-day window to verify time filtering.
	if _, err := pool.Exec(ctx, `
		INSERT INTO product_events (install_id, event_name, platform, created_at)
		VALUES ($1::uuid, 'share_card_tapped', 'h5', NOW() - INTERVAL '30 days')
	`, "550e8400-e29b-41d4-a716-446655440099"); err != nil {
		t.Fatalf("insert old event: %v", err)
	}

	since := time.Now().UTC().Add(-7 * 24 * time.Hour)
	counts, err := repo.SummarizeSince(ctx, since)
	if err != nil {
		t.Fatalf("SummarizeSince failed: %v", err)
	}
	if counts.TotalEvents != 4 || counts.UniqueInstalls != 2 || len(counts.ByEvent) != 2 {
		t.Fatalf("unexpected counts: %+v", counts)
	}
	if counts.ByEvent[0].Event != domain.EventAppOpen || counts.ByEvent[0].Count != 3 || counts.ByEvent[0].UniqueInstalls != 2 {
		t.Fatalf("unexpected first by_event row: %+v", counts.ByEvent[0])
	}
	if counts.ByEvent[1].Event != domain.EventHoldingCreated || counts.ByEvent[1].Count != 1 || counts.ByEvent[1].UniqueInstalls != 1 {
		t.Fatalf("unexpected second by_event row: %+v", counts.ByEvent[1])
	}

	// Future window returns zero totals and empty slice.
	empty, err := repo.SummarizeSince(ctx, time.Now().UTC().Add(time.Hour))
	if err != nil {
		t.Fatalf("SummarizeSince future failed: %v", err)
	}
	if empty.TotalEvents != 0 || empty.UniqueInstalls != 0 || empty.ByEvent == nil || len(empty.ByEvent) != 0 {
		t.Fatalf("unexpected future counts: %+v", empty)
	}
}
