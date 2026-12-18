package imf

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"gitee.com/oryjk/sumly/sumly_go/internal/macro/adapters/seedcsv"
	"gitee.com/oryjk/sumly/sumly_go/internal/macro/domain"
)

func TestIMFParsesSDMXAndFallsBackToSeedCSV(t *testing.T) {
	t.Run("SDMX JSON success", func(t *testing.T) {
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			_, _ = w.Write([]byte(`{
				"CompactData":{
					"DataSet":{
						"Series":{
							"Obs":[
								{"@TIME_PERIOD":"2025-Q3","@OBS_VALUE":"56.9"},
								{"@TIME_PERIOD":"2025-Q4","@OBS_VALUE":"56.8"}
							]
						}
					}
				}
			}`))
		}))
		defer srv.Close()

		c := New(srv.Client(), seedcsv.New())
		c.BaseURL = srv.URL
		obs, err := c.FetchUSDReserveShare(context.Background())
		if err != nil {
			t.Fatalf("FetchUSDReserveShare failed: %v", err)
		}
		if len(obs) != 2 || domain.FormatDate(obs[0].Date) != "2025-07-01" || obs[1].Value != 56.8 {
			t.Fatalf("unexpected IMF observations: %+v", obs)
		}
	})

	t.Run("API failure falls back to embedded CSV", func(t *testing.T) {
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.WriteHeader(http.StatusForbidden)
		}))
		defer srv.Close()

		c := New(srv.Client(), seedcsv.New())
		c.BaseURL = srv.URL
		obs, err := c.FetchUSDReserveShare(context.Background())
		if err == nil {
			t.Fatalf("expected CSV fallback warning, got %v", err)
		}
		if len(obs) < 25 {
			t.Fatalf("expected full USD reserve CSV history, got %d rows", len(obs))
		}
	})

	t.Run("embedded CB_GOLD_NET CSV loads cleanly", func(t *testing.T) {
		loader := seedcsv.New()
		obs, err := loader.LoadSeries(domain.SeriesCBGoldNet)
		if err != nil {
			t.Fatalf("LoadSeries CB_GOLD_NET failed: %v", err)
		}
		if len(obs) != 16 || obs[len(obs)-1].Value != 863.3 {
			t.Fatalf("unexpected CB_GOLD_NET CSV rows: len=%d last=%+v", len(obs), obs[len(obs)-1])
		}
	})
}

func TestSDMX2(t *testing.T) {
	v, e := ParseSDMXJSON([]byte(`{"data":{"structures":[{"dimensions":{"observation":[{"id":"TIME_PERIOD","values":[{"id":"2026-Q2"},{"id":"2026-Q3"}]}]}}],"dataSets":[{"series":{"0":{"observations":{"0":["56.7"],"1":[101]}}}}]}}`))
	if e != nil || len(v) != 1 || v[0].Value != 56.7 {
		t.Fatal(v, e)
	}
}

func TestCOFERTimeValue(t *testing.T) {
	v, e := ParseSDMXJSON([]byte(`{"data":{"structures":[{"dimensions":{"observation":[{"id":"TIME_PERIOD","values":[{"value":"2026-Q2"}]}]}}],"dataSets":[{"series":{"0:0:0:0:0":{"observations":{"0":["56.7",null,0]}}}}]}}`))
	if e != nil || len(v) != 1 || domain.FormatDate(v[0].Date) != "2026-04-01" {
		t.Fatal(v, e)
	}
}

func TestSeedCadence(t *testing.T) {
	loader := seedcsv.New()
	q, e := loader.LoadSeries(domain.SeriesCBGoldQuarterly)
	if e != nil || len(q) != 7 || domain.RoundTo(q[0].Value+q[1].Value+q[2].Value+q[3].Value, 1) != 863.3 || domain.RoundTo(q[3].Value+q[4].Value+q[5].Value+q[6].Value, 1) != 897.2 {
		t.Fatal(q, e)
	}
	rows, e := loader.LoadSeries(domain.SeriesUSDReserveShare)
	if e != nil || len(rows) < 15 {
		t.Fatal(e)
	}
	start, _ := domain.ParseDate("2022-10-01")
	for i, o := range rows[len(rows)-15:] {
		if !o.Date.Equal(start.AddDate(0, i*3, 0)) || o.Value <= 0 || o.Value > 100 {
			t.Fatal(o)
		}
	}
}
