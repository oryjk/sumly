package yahoo

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestYahooFetchTickerParsesAdjCloseAndClose(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Query().Get("period2") != "1735776123" {
			t.Error("period2")
		}
		_, _ = w.Write([]byte(`{
			"chart":{
				"result":[{
					"timestamp":[1735776000,1735862400,1735948800],
					"indicators":{
						"quote":[{"close":[2650.0,null,2675.5]}],
						"adjclose":[{"adjclose":[2651.25,null,2676.75]}]
					}
				}]
			}
		}`))
	}))
	defer srv.Close()

	c := New(srv.Client())
	c.BaseURL = srv.URL
	c.Now = func() time.Time { return time.Unix(1735776123, 0) }
	for _, ticker := range []string{"SHV", "TLT", "IEF"} {
		v, e := c.FetchTicker(t.Context(), ticker)
		if e != nil || v[0].Value != 2650 {
			t.Fatal(v, e)
		}
	}
	obs, err := c.FetchTicker(context.Background(), "GC=F")
	if err != nil {
		t.Fatalf("FetchTicker failed: %v", err)
	}
	if len(obs) != 2 || obs[0].Value != 2651.25 || obs[1].Value != 2676.75 {
		t.Fatalf("unexpected Yahoo observations: %+v", obs)
	}
}
