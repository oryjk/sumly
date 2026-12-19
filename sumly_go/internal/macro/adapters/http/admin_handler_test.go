package macrohttp

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"gitee.com/oryjk/sumly/sumly_go/internal/macro/application"
	"gitee.com/oryjk/sumly/sumly_go/internal/macro/domain"
	"gitee.com/oryjk/sumly/sumly_go/internal/macro/ports"
	sharederror "gitee.com/oryjk/sumly/sumly_go/internal/shared/domain"
	"github.com/gin-gonic/gin"
)

type adminTestStore struct {
	stubReadStore
	obs    map[string][]domain.Observation
	states map[string]domain.SyncState
	logs   []struct {
		actor  ports.AdminActor
		action string
		note   string
	}
}

func (s *adminTestStore) LoadObservationsBySeries(_ context.Context, ids []string) (map[string][]domain.Observation, error) {
	out := make(map[string][]domain.Observation, len(ids))
	for _, id := range ids {
		out[id] = s.obs[id]
	}
	return out, nil
}

func (s *adminTestStore) ListSyncStates(_ context.Context) ([]domain.SyncState, error) {
	out := make([]domain.SyncState, 0, len(s.states))
	for _, st := range s.states {
		out = append(out, st)
	}
	return out, nil
}

func (s *adminTestStore) UpsertManualObservation(_ context.Context, _ domain.SeriesMeta, obs domain.Observation, actor ports.AdminActor, action, _ string, note string) error {
	s.obs[domain.SeriesCBGoldQuarterly] = append(s.obs[domain.SeriesCBGoldQuarterly], obs)
	s.obs[domain.SeriesCBGoldQuarterly] = domain.SanitizeObservations(s.obs[domain.SeriesCBGoldQuarterly])
	s.logs = append(s.logs, struct {
		actor  ports.AdminActor
		action string
		note   string
	}{actor: actor, action: action, note: note})
	return nil
}

func (s *adminTestStore) DeleteManualObservation(_ context.Context, seriesID string, obsDate time.Time, actor ports.AdminActor, action, _ string, note string) error {
	target := domain.FormatDate(obsDate)
	found := false
	kept := make([]domain.Observation, 0, len(s.obs[seriesID]))
	for _, o := range s.obs[seriesID] {
		if domain.FormatDate(o.Date) == target {
			found = true
			continue
		}
		kept = append(kept, o)
	}
	if !found {
		return sharederror.New(sharederror.KindNotFound, "observation not found")
	}
	s.obs[seriesID] = kept
	s.logs = append(s.logs, struct {
		actor  ports.AdminActor
		action string
		note   string
	}{actor: actor, action: action, note: note})
	return nil
}

func TestAdminMacroHTTPHandlersContract(t *testing.T) {
	gin.SetMode(gin.TestMode)
	now := time.Date(2026, 4, 15, 8, 0, 0, 0, time.UTC)
	q1 := time.Date(2025, 12, 31, 0, 0, 0, 0, time.UTC)

	store := &adminTestStore{
		obs: map[string][]domain.Observation{
			domain.SeriesCBGoldQuarterly: {{Date: q1, PeriodEnd: q1, Value: 230.3}},
			domain.SeriesCBGoldNet:       {{Date: q1, PeriodEnd: q1, Value: 863.3}},
		},
		states: map[string]domain.SyncState{
			domain.SeriesDFII10: {
				SeriesID:      domain.SeriesDFII10,
				Source:        domain.SourceFRED,
				Status:        "degraded",
				LastSyncedAt:  &now,
				LastSuccessAt: &now,
				LastError:     "stale daily observation: latest 2026-04-01",
				RowCount:      100,
				LatestObsDate: &q1,
			},
		},
	}

	recomputed := 0
	svc := application.NewMacroAdminService(store, store, func(context.Context) { recomputed++ })
	h := NewAdminHandler(svc)

	t.Run("fail closed 503 when middlewares are not configured", func(t *testing.T) {
		r := gin.New()
		h.RegisterAdminRoutes(r.Group("/api/v1/admin"), AdminRouteConfig{})

		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/v1/admin/macro/manual-series", nil))
		if rec.Code != http.StatusServiceUnavailable || rec.Header().Get("Cache-Control") != "no-store" {
			t.Fatalf("expected 503 with no-store, got %d header=%q", rec.Code, rec.Header().Get("Cache-Control"))
		}

		// Auth present but RequirePasswordChanged missing -> GET ok, PUT/DELETE 503
		r2 := gin.New()
		h.RegisterAdminRoutes(r2.Group("/api/v1/admin"), AdminRouteConfig{
			AuthMiddleware: func(c *gin.Context) { c.Next() },
		})
		recGet := httptest.NewRecorder()
		r2.ServeHTTP(recGet, httptest.NewRequest(http.MethodGet, "/api/v1/admin/macro/manual-series", nil))
		if recGet.Code != http.StatusOK {
			t.Fatalf("expected GET 200 when AuthMiddleware configured, got %d", recGet.Code)
		}
		recPut := httptest.NewRecorder()
		r2.ServeHTTP(recPut, httptest.NewRequest(http.MethodPut, "/api/v1/admin/macro/manual-series/CB_GOLD_NET_QUARTERLY/observations", strings.NewReader(`{}`)))
		if recPut.Code != http.StatusServiceUnavailable {
			t.Fatalf("expected PUT 503 when RequirePasswordChanged missing, got %d", recPut.Code)
		}
	})

	t.Run("full CRUD and sync status with auth and password-changed gates", func(t *testing.T) {
		r := gin.New()
		h.RegisterAdminRoutes(r.Group("/api/v1/admin"), AdminRouteConfig{
			AuthMiddleware:         func(c *gin.Context) { c.Next() },
			RequirePasswordChanged: func(c *gin.Context) { c.Next() },
			AdminFromContext: func(*gin.Context) (ports.AdminActor, bool) {
				return ports.AdminActor{AdminUserID: 42, Username: "chief-ops"}, true
			},
		})

		// 1. GET /manual-series
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/v1/admin/macro/manual-series", nil))
		if rec.Code != http.StatusOK || rec.Header().Get("Cache-Control") != "no-store" {
			t.Fatalf("GET manual-series failed: status=%d body=%s", rec.Code, rec.Body.String())
		}
		var listEnv struct {
			Code    int                           `json:"code"`
			Message string                        `json:"message"`
			Data    AdminManualSeriesListResponse `json:"data"`
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &listEnv); err != nil || listEnv.Code != 0 || len(listEnv.Data.Series) != 2 {
			t.Fatalf("unexpected manual-series response: err=%v env=%+v", err, listEnv)
		}

		// 2. PUT missing value -> 422
		recBad := httptest.NewRecorder()
		r.ServeHTTP(recBad, httptest.NewRequest(http.MethodPut, "/api/v1/admin/macro/manual-series/CB_GOLD_NET_QUARTERLY/observations", strings.NewReader(`{"obs_date":"2026-03-31","note":"missing value"}`)))
		if recBad.Code != http.StatusUnprocessableEntity {
			t.Fatalf("expected 422 when value omitted, got %d body=%s", recBad.Code, recBad.Body.String())
		}

		// 3. PUT valid -> 200
		putBody := `{"obs_date":"2026-03-31","release_date":"2026-04-30","value":245.5,"note":"WGC Q1"}`
		recPut := httptest.NewRecorder()
		r.ServeHTTP(recPut, httptest.NewRequest(http.MethodPut, "/api/v1/admin/macro/manual-series/CB_GOLD_NET_QUARTERLY/observations", bytes.NewBufferString(putBody)))
		if recPut.Code != http.StatusOK {
			t.Fatalf("PUT failed: status=%d body=%s", recPut.Code, recPut.Body.String())
		}
		var putEnv struct {
			Code int                             `json:"code"`
			Data UpsertManualObservationResponse `json:"data"`
		}
		if err := json.Unmarshal(recPut.Body.Bytes(), &putEnv); err != nil || putEnv.Code != 0 || !putEnv.Data.Recomputed || putEnv.Data.PeriodEnd != "2026-03-31" || putEnv.Data.ReleaseDate != "2026-04-30" {
			t.Fatalf("unexpected PUT response: err=%v env=%+v", err, putEnv)
		}
		if recomputed != 1 || len(store.logs) != 1 || store.logs[0].actor.Username != "chief-ops" {
			t.Fatalf("expected recompute and audit actor recorded: recomputed=%d logs=%+v", recomputed, store.logs)
		}

		// 4. DELETE via query ?note=... -> 200
		recDel := httptest.NewRecorder()
		r.ServeHTTP(recDel, httptest.NewRequest(http.MethodDelete, "/api/v1/admin/macro/manual-series/CB_GOLD_NET_QUARTERLY/observations/2026-03-31?note=rollback", nil))
		if recDel.Code != http.StatusOK {
			t.Fatalf("DELETE via query failed: status=%d body=%s", recDel.Code, recDel.Body.String())
		}
		var delEnv struct {
			Code int                             `json:"code"`
			Data DeleteManualObservationResponse `json:"data"`
		}
		if err := json.Unmarshal(recDel.Body.Bytes(), &delEnv); err != nil || !delEnv.Data.Deleted || !delEnv.Data.Recomputed {
			t.Fatalf("unexpected DELETE response: err=%v env=%+v", err, delEnv)
		}

		// 5. DELETE already deleted -> 404
		recDel404 := httptest.NewRecorder()
		r.ServeHTTP(recDel404, httptest.NewRequest(http.MethodDelete, "/api/v1/admin/macro/manual-series/CB_GOLD_NET_QUARTERLY/observations/2026-03-31", strings.NewReader(`{"note":"second delete"}`)))
		if recDel404.Code != http.StatusNotFound {
			t.Fatalf("expected 404 on deleting non-existent observation, got %d body=%s", recDel404.Code, recDel404.Body.String())
		}

		// 6. GET /sync-status
		recSync := httptest.NewRecorder()
		r.ServeHTTP(recSync, httptest.NewRequest(http.MethodGet, "/api/v1/admin/macro/sync-status", nil))
		if recSync.Code != http.StatusOK {
			t.Fatalf("GET sync-status failed: status=%d body=%s", recSync.Code, recSync.Body.String())
		}
		var syncEnv struct {
			Code int                `json:"code"`
			Data SyncStatusResponse `json:"data"`
		}
		if err := json.Unmarshal(recSync.Body.Bytes(), &syncEnv); err != nil || syncEnv.Code != 0 || syncEnv.Data.DegradedCount != 1 || len(syncEnv.Data.States) != len(domain.Catalog()) {
			t.Fatalf("unexpected sync-status response: err=%v env=%+v", err, syncEnv)
		}
		if syncEnv.Data.StaleCount != 1 || syncEnv.Data.FreshCount != 0 || syncEnv.Data.Syncing {
			t.Fatalf("unexpected enhanced sync-status summary: %+v", syncEnv.Data)
		}
		// Ensure usage_tags never serializes as JSON null.
		if strings.Contains(recSync.Body.String(), `"usage_tags":null`) {
			t.Fatalf("usage_tags must serialize as [] instead of null: %s", recSync.Body.String())
		}
		foundDFII := false
		for _, st := range syncEnv.Data.States {
			if st.SeriesID == domain.SeriesDFII10 {
				foundDFII = true
				if st.NameZh == "" || st.Section != domain.SectionOpportunityCost || st.SectionNameZh == "" || st.Frequency != "daily" || st.Unit != "percent" || !st.IsCore || st.Freshness != "stale" || st.StaleThresholdDays != 5 || st.LagDays == nil || len(st.UsageTags) != 3 {
					t.Fatalf("unexpected enriched DFII10 state: %+v", st)
				}
			}
		}
		if !foundDFII {
			t.Fatal("DFII10 missing from sync-status states")
		}
	})
}

func TestAdminMacroSyncNowHTTPContract(t *testing.T) {
	gin.SetMode(gin.TestMode)
	store := &adminTestStore{
		obs:    map[string][]domain.Observation{},
		states: map[string]domain.SyncState{},
	}

	authOK := func(c *gin.Context) { c.Next() }

	t.Run("fail closed 503 when auth or password-changed middleware missing", func(t *testing.T) {
		svc := application.NewMacroAdminService(store, store, nil).WithSyncControls(application.SyncControls{
			TriggerSync: func() (bool, bool, time.Duration) { return true, true, 0 },
		})
		h := NewAdminHandler(svc)

		rNoAuth := gin.New()
		h.RegisterAdminRoutes(rNoAuth.Group("/api/v1/admin"), AdminRouteConfig{})
		rec := httptest.NewRecorder()
		rNoAuth.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/v1/admin/macro/sync-now", nil))
		if rec.Code != http.StatusServiceUnavailable || rec.Header().Get("Cache-Control") != "no-store" {
			t.Fatalf("expected 503 with no-store when auth missing, got %d", rec.Code)
		}

		rNoPwd := gin.New()
		h.RegisterAdminRoutes(rNoPwd.Group("/api/v1/admin"), AdminRouteConfig{AuthMiddleware: authOK})
		rec2 := httptest.NewRecorder()
		rNoPwd.ServeHTTP(rec2, httptest.NewRequest(http.MethodPost, "/api/v1/admin/macro/sync-now", nil))
		if rec2.Code != http.StatusServiceUnavailable {
			t.Fatalf("expected 503 when RequirePasswordChanged missing, got %d", rec2.Code)
		}
	})

	t.Run("returns 503 when TriggerSync is not injected", func(t *testing.T) {
		svc := application.NewMacroAdminService(store, store, nil)
		h := NewAdminHandler(svc)
		r := gin.New()
		h.RegisterAdminRoutes(r.Group("/api/v1/admin"), AdminRouteConfig{
			AuthMiddleware:         authOK,
			RequirePasswordChanged: authOK,
		})

		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/v1/admin/macro/sync-now", nil))
		if rec.Code != http.StatusServiceUnavailable {
			t.Fatalf("expected 503 when TriggerSync nil, got %d body=%s", rec.Code, rec.Body.String())
		}
	})

	t.Run("handles triggered, already syncing, cooldown 429 with Retry-After, and runtime status", func(t *testing.T) {
		triggeredAt := time.Date(2026, 4, 15, 9, 30, 0, 0, time.UTC)
		var mode string
		svc := application.NewMacroAdminService(store, store, nil).WithSyncControls(application.SyncControls{
			TriggerSync: func() (bool, bool, time.Duration) {
				switch mode {
				case "triggered":
					return true, true, 0
				case "syncing":
					return false, true, 0
				case "cooldown":
					return false, false, 41*time.Second + 200*time.Millisecond
				default:
					return false, false, 0
				}
			},
			SyncRuntime: func() (bool, *time.Time) {
				return true, &triggeredAt
			},
		})
		h := NewAdminHandler(svc)
		r := gin.New()
		h.RegisterAdminRoutes(r.Group("/api/v1/admin"), AdminRouteConfig{
			AuthMiddleware:         authOK,
			RequirePasswordChanged: authOK,
		})

		// 1. Triggered -> 200
		mode = "triggered"
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, httptest.NewRequest(http.MethodPost, "/api/v1/admin/macro/sync-now", nil))
		if rec.Code != http.StatusOK || rec.Header().Get("Cache-Control") != "no-store" {
			t.Fatalf("expected 200 triggered, got %d body=%s", rec.Code, rec.Body.String())
		}
		var env struct {
			Code    int                 `json:"code"`
			Message string              `json:"message"`
			Data    TriggerSyncResponse `json:"data"`
		}
		if err := json.Unmarshal(rec.Body.Bytes(), &env); err != nil || env.Code != 0 || env.Message != "ok" || !env.Data.Triggered || !env.Data.Syncing || env.Data.Message != "已触发后台宏观全量同步，预计 20–40 秒完成" {
			t.Fatalf("unexpected triggered response: err=%v env=%+v", err, env)
		}

		// 2. Already syncing -> 200
		mode = "syncing"
		recSyncing := httptest.NewRecorder()
		r.ServeHTTP(recSyncing, httptest.NewRequest(http.MethodPost, "/api/v1/admin/macro/sync-now", nil))
		if recSyncing.Code != http.StatusOK {
			t.Fatalf("expected 200 already syncing, got %d body=%s", recSyncing.Code, recSyncing.Body.String())
		}
		var envSyncing struct {
			Code int                 `json:"code"`
			Data TriggerSyncResponse `json:"data"`
		}
		if err := json.Unmarshal(recSyncing.Body.Bytes(), &envSyncing); err != nil || envSyncing.Code != 0 || envSyncing.Data.Triggered || !envSyncing.Data.Syncing || envSyncing.Data.Message != "宏观数据正在同步中，请稍后刷新查看最新结果" {
			t.Fatalf("unexpected already-syncing response: err=%v env=%+v", err, envSyncing)
		}

		// 3. Cooldown -> 429 + Retry-After ceil(41.2s)=42
		mode = "cooldown"
		recCool := httptest.NewRecorder()
		r.ServeHTTP(recCool, httptest.NewRequest(http.MethodPost, "/api/v1/admin/macro/sync-now", nil))
		if recCool.Code != http.StatusTooManyRequests {
			t.Fatalf("expected 429 cooldown, got %d body=%s", recCool.Code, recCool.Body.String())
		}
		if got := recCool.Header().Get("Retry-After"); got != "42" {
			t.Fatalf("expected Retry-After=42, got %q", got)
		}
		var envCool struct {
			Code    int    `json:"code"`
			Message string `json:"message"`
			Data    any    `json:"data"`
		}
		if err := json.Unmarshal(recCool.Body.Bytes(), &envCool); err != nil || envCool.Code != 429 || envCool.Data != nil || envCool.Message != "触发过于频繁，请 42 秒后再试" {
			t.Fatalf("unexpected cooldown response: err=%v env=%+v", err, envCool)
		}

		// 4. GET /sync-status reflects runtime syncing & last_triggered_at
		recStatus := httptest.NewRecorder()
		r.ServeHTTP(recStatus, httptest.NewRequest(http.MethodGet, "/api/v1/admin/macro/sync-status", nil))
		if recStatus.Code != http.StatusOK {
			t.Fatalf("GET sync-status failed: %d body=%s", recStatus.Code, recStatus.Body.String())
		}
		var statusEnv struct {
			Code int                `json:"code"`
			Data SyncStatusResponse `json:"data"`
		}
		if err := json.Unmarshal(recStatus.Body.Bytes(), &statusEnv); err != nil || !statusEnv.Data.Syncing || statusEnv.Data.LastTriggeredAt == nil || *statusEnv.Data.LastTriggeredAt != "2026-04-15T09:30:00Z" {
			t.Fatalf("unexpected runtime sync-status: err=%v data=%+v", err, statusEnv.Data)
		}
	})
}
