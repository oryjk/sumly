package wechat

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
)

func TestClientSendEncodesTemplateValuesAndInvalidatesExpiredToken(t *testing.T) {
	var tokenCalls atomic.Int32
	var sendCalls atomic.Int32
	var capturedPayload struct {
		ToUser     string                       `json:"touser"`
		TemplateID string                       `json:"template_id"`
		Data       map[string]map[string]string `json:"data"`
	}

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/token":
			n := tokenCalls.Add(1)
			w.Header().Set("Content-Type", "application/json")
			if n == 1 {
				_, _ = w.Write([]byte(`{"access_token":"tok-1","expires_in":120}`))
			} else {
				_, _ = w.Write([]byte(`{"access_token":"tok-2","expires_in":7200}`))
			}
		case "/send":
			n := sendCalls.Add(1)
			if err := json.NewDecoder(r.Body).Decode(&capturedPayload); err != nil {
				t.Errorf("decode send body: %v", err)
			}
			w.Header().Set("Content-Type", "application/json")
			if n == 1 {
				// Simulate WeChat expired access_token error 42001
				_, _ = w.Write([]byte(`{"errcode":42001,"errmsg":"access_token expired"}`))
				return
			}
			if got := r.URL.Query().Get("access_token"); got != "tok-2" {
				t.Errorf("expected refreshed token tok-2, got %q", got)
			}
			_, _ = w.Write([]byte(`{"errcode":0,"errmsg":"ok"}`))
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer server.Close()

	client := New(server.Client(), "wx-app", "wx-secret")
	client.tokenEndpoint = server.URL + "/token"
	client.sendMessageEndpoint = server.URL + "/send"

	fields := map[string]string{
		"thing1":  "price",
		"amount2": "605",
		"amount3": "600",
	}

	// First send fails with 42001 and must invalidate cached tok-1
	if err := client.Send(context.Background(), "openid-u1", "tmpl-1", fields); err == nil {
		t.Fatal("expected error on errcode 42001")
	}
	if capturedPayload.ToUser != "openid-u1" || capturedPayload.TemplateID != "tmpl-1" {
		t.Fatalf("unexpected recipient/template: %+v", capturedPayload)
	}
	if capturedPayload.Data["thing1"]["value"] != "price" ||
		capturedPayload.Data["amount2"]["value"] != "605" ||
		capturedPayload.Data["amount3"]["value"] != "600" {
		t.Fatalf("unexpected encoded template data: %+v", capturedPayload.Data)
	}

	// Second send refreshes token (tok-2) and succeeds
	if err := client.Send(context.Background(), "openid-u1", "tmpl-1", fields); err != nil {
		t.Fatalf("second Send failed: %v", err)
	}
	if tokenCalls.Load() != 2 {
		t.Fatalf("tokenCalls = %d, want 2 after 42001 cache invalidation", tokenCalls.Load())
	}
}

func TestClientRejectsNon200HTTPResponses(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusBadGateway)
		_, _ = w.Write([]byte(`bad gateway`))
	}))
	defer server.Close()

	client := New(server.Client(), "wx-app", "wx-secret")
	client.tokenEndpoint = server.URL + "/token"
	client.sendMessageEndpoint = server.URL + "/send"

	if err := client.Send(context.Background(), "openid-u1", "tmpl-1", map[string]string{"thing1": "price"}); err == nil {
		t.Fatal("expected error on HTTP 502 from token endpoint")
	}
}
