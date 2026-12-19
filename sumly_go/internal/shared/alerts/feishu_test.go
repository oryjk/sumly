package alerts

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestFeishuNotifierEmptyWebhookIsNoop(t *testing.T) {
	var called atomic.Int32
	client := &http.Client{Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
		called.Add(1)
		return nil, errors.New("should not be called")
	})}
	n := NewFeishuNotifier("   ", client)
	if n.IsConfigured() {
		t.Fatal("expected unconfigured notifier")
	}
	n.Notify(context.Background(), "market:au9999", "title", "body")
	if called.Load() != 0 {
		t.Fatalf("expected 0 HTTP calls, got %d", called.Load())
	}

	var nilNotifier *FeishuNotifier
	nilNotifier.Notify(context.Background(), "k", "t", "b")
}

func TestFeishuNotifierSendsCardAndRespectsPerKeyCooldown(t *testing.T) {
	var mu sync.Mutex
	var received []feishuCardPayload

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			t.Errorf("method = %s, want POST", r.Method)
		}
		if ct := r.Header.Get("Content-Type"); !strings.HasPrefix(ct, "application/json") {
			t.Errorf("content-type = %q, want application/json", ct)
		}
		raw, err := io.ReadAll(r.Body)
		if err != nil {
			t.Errorf("read body: %v", err)
			return
		}
		var payload feishuCardPayload
		if err := json.Unmarshal(raw, &payload); err != nil {
			t.Errorf("decode payload: %v", err)
			return
		}
		mu.Lock()
		received = append(received, payload)
		mu.Unlock()
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{"code":0,"msg":"success"}`))
	}))
	defer server.Close()

	now := time.Date(2026, 12, 19, 10, 0, 0, 0, time.UTC)
	n := NewFeishuNotifier(server.URL, server.Client())
	n.Cooldown = 15 * time.Minute
	n.Now = func() time.Time { return now }

	// 首次发送成功
	n.Notify(context.Background(), "fallback:au9999", "行情切源告警", "主源连续失败 3 次，已切至东财")
	// 冷却期内相同 key 被抑制
	now = now.Add(5 * time.Second)
	n.Notify(context.Background(), "fallback:au9999", "行情切源告警", "重复告警")
	now = now.Add(14*time.Minute + 54*time.Second)
	n.Notify(context.Background(), "fallback:au9999", "行情切源告警", "仍处于冷却期")

	// 不同 key 独立发送
	n.Notify(context.Background(), "fallback:xauusd", "伦敦金切源告警", "切至东财伦敦金")

	// 超过 15 分钟冷却窗口后允许再次发送
	now = now.Add(2 * time.Second)
	n.Notify(context.Background(), "fallback:au9999", "行情切源告警", "冷却到期后的告警")

	mu.Lock()
	defer mu.Unlock()
	if len(received) != 3 {
		t.Fatalf("expected 3 notifications, got %d", len(received))
	}
	if received[0].MsgType != "interactive" || received[0].Card.Header.Title.Content != "行情切源告警" {
		t.Fatalf("unexpected first payload: %+v", received[0])
	}
	if len(received[0].Card.Elements) != 1 || received[0].Card.Elements[0].Text.Content != "主源连续失败 3 次，已切至东财" {
		t.Fatalf("unexpected first body: %+v", received[0].Card.Elements)
	}
	if received[1].Card.Header.Title.Content != "伦敦金切源告警" {
		t.Fatalf("unexpected second payload: %+v", received[1])
	}
	if received[2].Card.Elements[0].Text.Content != "冷却到期后的告警" {
		t.Fatalf("unexpected third payload: %+v", received[2])
	}
}

func TestFeishuNotifierNeverLogsWebhookURLOnFailure(t *testing.T) {
	secretToken := "super-secret-feishu-bot-token-998877"
	webhookURL := "https://open.feishu.cn/open-apis/bot/v2/hook/" + secretToken

	cases := []struct {
		name      string
		transport roundTripFunc
	}{
		{
			name: "network error",
			transport: func(r *http.Request) (*http.Response, error) {
				return nil, errors.New("dial tcp timeout")
			},
		},
		{
			name: "http 500 error",
			transport: func(r *http.Request) (*http.Response, error) {
				return &http.Response{
					StatusCode: http.StatusInternalServerError,
					Body:       io.NopCloser(strings.NewReader("internal error")),
					Header:     make(http.Header),
				}, nil
			},
		},
		{
			name: "feishu api error",
			transport: func(r *http.Request) (*http.Response, error) {
				return &http.Response{
					StatusCode: http.StatusOK,
					Body:       io.NopCloser(strings.NewReader(`{"code":19024,"msg":"bad webhook"}`)),
					Header:     make(http.Header),
				}, nil
			},
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			var logBuf bytes.Buffer
			n := NewFeishuNotifier(webhookURL, &http.Client{Transport: tc.transport})
			n.Logger = slog.New(slog.NewTextHandler(&logBuf, nil))

			n.Notify(context.Background(), "alert-key", "告警标题", "告警正文")

			logged := logBuf.String()
			if logged == "" {
				t.Fatal("expected warning log on failure")
			}
			if strings.Contains(logged, secretToken) || strings.Contains(logged, webhookURL) {
				t.Fatalf("log leaked webhook URL or secret token: %s", logged)
			}
		})
	}
}

func TestFeishuNotifierConcurrentDedup(t *testing.T) {
	var hits atomic.Int32
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits.Add(1)
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{"code":0}`))
	}))
	defer server.Close()

	n := NewFeishuNotifier(server.URL, server.Client())
	var wg sync.WaitGroup
	for range 20 {
		wg.Add(1)
		go func() {
			defer wg.Done()
			n.Notify(context.Background(), "same-key", "title", "body")
		}()
	}
	wg.Wait()

	if got := hits.Load(); got != 1 {
		t.Fatalf("expected exactly 1 notification under concurrency, got %d", got)
	}
}
