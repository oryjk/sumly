package jijinhao

import (
	"context"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"
)

func TestQuoteClientParsesDomesticAndLondonQuotes(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Referer") != referer {
			t.Errorf("unexpected referer %q", r.Header.Get("Referer"))
		}
		switch r.URL.Query().Get("codes") {
		case CodeAU9999:
			_, _ = w.Write([]byte(`var quote_json = {"flag":true,"JO_71":{"code":"JO_71","time":1797618544000,"q1":799.0,"q2":792.82,"q3":799.0,"q4":783.0,"q63":792.0}};`))
		case CodeXAUUSD:
			_, _ = w.Write([]byte(`var quote_json = {"flag":true,"JO_92233":{"code":"JO_92233","time":1797631197000,"q1":3693.79,"q2":3694.19,"q3":3712.39,"q4":3627.79,"q63":3657.33}};`))
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer server.Close()

	fx := func(context.Context) (float64, error) { return 6.705, nil }
	auClient := NewQuoteClient(server.Client(), CodeAU9999, "AU9999", "CNY", fx)
	auClient.Endpoint = server.URL

	au, err := auClient.FetchGoldQuote(context.Background())
	if err != nil {
		t.Fatalf("fetch AU9999 quote: %v", err)
	}
	if au.Symbol != "AU9999" || au.Currency != "CNY" || au.Price != 792.0 || au.PrevClose != 792.82 || au.Open != 799.0 || au.High != 799.0 || au.Low != 783.0 || au.USDCNY != 6.705 {
		t.Fatalf("unexpected AU9999 quote: %+v", au)
	}
	if au.AsOf.UnixMilli() != 1797618544000 {
		t.Fatalf("unexpected AU9999 timestamp: %d", au.AsOf.UnixMilli())
	}

	xauClient := NewQuoteClient(server.Client(), CodeXAUUSD, "XAUUSD", "USD", fx)
	xauClient.Endpoint = server.URL
	xau, err := xauClient.FetchGoldQuote(context.Background())
	if err != nil {
		t.Fatalf("fetch XAUUSD quote: %v", err)
	}
	if xau.Symbol != "XAUUSD" || xau.Currency != "USD" || xau.Price != 3657.33 || xau.USDCNY != 6.705 {
		t.Fatalf("unexpected XAUUSD quote: %+v", xau)
	}
}

func TestQuoteClientRejectsInvalidPayloadAndCachedFXWorks(t *testing.T) {
	badServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte(`var quote_json = {"flag":true,"JO_71":{"q63":0}};`))
	}))
	defer badServer.Close()

	c := NewQuoteClient(badServer.Client(), CodeAU9999, "AU9999", "CNY", nil)
	c.Endpoint = badServer.URL
	if _, err := c.FetchGoldQuote(context.Background()); err == nil {
		t.Fatalf("expected error for zero price")
	}

	var calls atomic.Int32
	fxServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		_, _ = w.Write([]byte(`{"chart":{"result":[{"meta":{"regularMarketPrice":6.695}}]}}`))
	}))
	defer fxServer.Close()

	fxFn := NewCachedYahooFXProvider(fxServer.Client(), fxServer.URL, time.Minute)
	r1, err := fxFn(context.Background())
	if err != nil || r1 != 6.695 {
		t.Fatalf("first fx call got (%v, %v)", r1, err)
	}
	r2, err := fxFn(context.Background())
	if err != nil || r2 != 6.695 {
		t.Fatalf("second fx call got (%v, %v)", r2, err)
	}
	if calls.Load() != 1 {
		t.Fatalf("expected cached FX to hit upstream once, got %d", calls.Load())
	}
}
