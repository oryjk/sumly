package eastmoney

import (
	"context"
	"math"
	"net/http"
	"net/http/httptest"
	"strconv"
	"testing"
	"time"
)

func almostEqual(a, b float64) bool {
	return math.Abs(a-b) < 1e-9
}

func TestQuoteClientFetchesDomesticAU9999WithScalingAndTimestamp(t *testing.T) {
	ts := time.Date(2026, 12, 19, 14, 30, 15, 0, shanghaiZone)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("User-Agent") == "" || r.Header.Get("Referer") == "" {
			t.Errorf("missing expected headers: ua=%q referer=%q", r.Header.Get("User-Agent"), r.Header.Get("Referer"))
		}
		secID := r.URL.Query().Get("secid")
		switch secID {
		case SecIDAU9999:
			if r.URL.Query().Get("fields") != quoteFields {
				t.Errorf("fields = %q, want %q", r.URL.Query().Get("fields"), quoteFields)
			}
			_, _ = w.Write([]byte(`{"rc":0,"data":{"f43":76012,"f44":76550,"f45":75420,"f46":75800,"f59":2,"f60":75650,"f86":` +
				strconv.FormatInt(ts.Unix(), 10) + `}}`))
		case SecIDUSDCNY:
			_, _ = w.Write([]byte(`{"rc":0,"data":{"f43":72456,"f59":4}}`))
		default:
			t.Errorf("unexpected secid: %s", secID)
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer server.Close()

	client := NewQuoteClient(server.Client(), SecIDAU9999, "AU9999", "CNY", SecIDUSDCNY)
	client.Endpoint = server.URL

	got, err := client.FetchGoldQuote(context.Background())
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if got.Symbol != "AU9999" || got.Currency != "CNY" {
		t.Fatalf("unexpected symbol/currency: %+v", got)
	}
	if !almostEqual(got.Price, 760.12) || !almostEqual(got.High, 765.50) || !almostEqual(got.Low, 754.20) ||
		!almostEqual(got.Open, 758.00) || !almostEqual(got.PrevClose, 756.50) || !almostEqual(got.USDCNY, 7.2456) {
		t.Fatalf("unexpected scaled values: %+v", got)
	}
	if !got.AsOf.Equal(ts) {
		t.Fatalf("AsOf = %v, want %v", got.AsOf, ts)
	}
}

func TestQuoteClientFetchesLondonGoldAndDegradesWhenFXFails(t *testing.T) {
	fallbackNow := time.Date(2026, 12, 19, 15, 0, 0, 0, shanghaiZone)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Query().Get("secid") {
		case SecIDXAUUSD:
			// f86 缺失且部分 OHLC 为 "-" 占位符，应使用 Now() 并安全解析主价
			_, _ = w.Write([]byte(`{"rc":0,"data":{"f43":265085,"f44":"-","f45":263010,"f46":"-","f59":2,"f60":264500,"f86":"-"}}`))
		case SecIDUSDCNY:
			w.WriteHeader(http.StatusBadGateway)
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer server.Close()

	client := NewQuoteClient(server.Client(), SecIDXAUUSD, "XAUUSD", "USD", SecIDUSDCNY)
	client.Endpoint = server.URL
	client.Now = func() time.Time { return fallbackNow }

	got, err := client.FetchGoldQuote(context.Background())
	if err != nil {
		t.Fatalf("expected quote to succeed despite FX failure, got error: %v", err)
	}
	if got.Symbol != "XAUUSD" || got.Currency != "USD" {
		t.Fatalf("unexpected metadata: %+v", got)
	}
	if !almostEqual(got.Price, 2650.85) || got.High != 0 || !almostEqual(got.Low, 2630.10) ||
		got.Open != 0 || !almostEqual(got.PrevClose, 2645.00) {
		t.Fatalf("unexpected prices: %+v", got)
	}
	if got.USDCNY != 0 {
		t.Fatalf("expected USDCNY=0 when FX fails, got %v", got.USDCNY)
	}
	if !got.AsOf.Equal(fallbackNow) {
		t.Fatalf("AsOf = %v, want fallback now %v", got.AsOf, fallbackNow)
	}
}

func TestQuoteClientScalingFactorsAndUnconfiguredFX(t *testing.T) {
	fxRequested := false
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Query().Get("secid") == SecIDUSDCNY {
			fxRequested = true
		}
		// f59=0 表示无需缩放
		_, _ = w.Write([]byte(`{"rc":0,"data":{"f43":2710.5,"f44":2720,"f45":2700,"f46":2705,"f59":0,"f60":2708,"f86":1766100000}}`))
	}))
	defer server.Close()

	client := NewQuoteClient(server.Client(), SecIDXAUUSD, "XAUUSD", "USD", "")
	client.Endpoint = server.URL

	got, err := client.FetchGoldQuote(context.Background())
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if fxRequested {
		t.Fatal("should not request FX when FXSecID is empty")
	}
	if !almostEqual(got.Price, 2710.5) || got.USDCNY != 0 {
		t.Fatalf("unexpected quote: %+v", got)
	}
}

func TestQuoteClientRejectsInvalidPayloadsAndHTTPErrors(t *testing.T) {
	cases := []struct {
		name   string
		status int
		body   string
	}{
		{name: "http 502", status: http.StatusBadGateway, body: "bad gateway"},
		{name: "malformed json", status: http.StatusOK, body: "not-json"},
		{name: "null data", status: http.StatusOK, body: `{"rc":0,"data":null}`},
		{name: "missing f43", status: http.StatusOK, body: `{"rc":0,"data":{"f59":2}}`},
		{name: "dash f43", status: http.StatusOK, body: `{"rc":0,"data":{"f43":"-","f59":2}}`},
		{name: "zero price", status: http.StatusOK, body: `{"rc":0,"data":{"f43":0,"f59":2}}`},
		{name: "negative price", status: http.StatusOK, body: `{"rc":0,"data":{"f43":-500,"f59":2}}`},
		{name: "non-numeric f43", status: http.StatusOK, body: `{"rc":0,"data":{"f43":"NaN","f59":2}}`},
		{name: "invalid f59 negative", status: http.StatusOK, body: `{"rc":0,"data":{"f43":76012,"f59":-1}}`},
		{name: "invalid f59 too large", status: http.StatusOK, body: `{"rc":0,"data":{"f43":76012,"f59":99}}`},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.WriteHeader(tc.status)
				_, _ = w.Write([]byte(tc.body))
			}))
			defer server.Close()

			client := NewQuoteClient(server.Client(), SecIDAU9999, "AU9999", "CNY", "")
			client.Endpoint = server.URL

			if _, err := client.FetchGoldQuote(context.Background()); err == nil {
				t.Fatalf("case %q: expected error, got nil", tc.name)
			}
		})
	}
}

func TestQuoteClientRejectsEmptySecID(t *testing.T) {
	client := NewQuoteClient(nil, "", "AU9999", "CNY", "")
	if _, err := client.FetchGoldQuote(context.Background()); err == nil {
		t.Fatal("expected error for empty secid")
	}
}
