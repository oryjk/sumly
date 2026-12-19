package alerts

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"
)

const (
	DefaultCooldown    = 15 * time.Minute
	DefaultHTTPTimeout = 5 * time.Second
	maxCooldownEntries = 256
)

// Notifier 定义轻量告警通知能力；发送失败仅记录日志，不阻断主流程。
type Notifier interface {
	Notify(ctx context.Context, key, title, body string)
}

// FeishuNotifier 通过飞书自定义机器人 Webhook 发送带按 key 冷却去重的告警卡片。
type FeishuNotifier struct {
	webhookURL string
	HTTP       *http.Client
	Cooldown   time.Duration
	Now        func() time.Time
	Logger     *slog.Logger

	mu       sync.Mutex
	lastSent map[string]time.Time
}

var _ Notifier = (*FeishuNotifier)(nil)

// NewFeishuNotifier 创建飞书告警通知器；webhookURL 为空时 Notify 为 no-op。
func NewFeishuNotifier(webhookURL string, httpClient *http.Client) *FeishuNotifier {
	if httpClient == nil {
		httpClient = &http.Client{Timeout: DefaultHTTPTimeout}
	}
	return &FeishuNotifier{
		webhookURL: strings.TrimSpace(webhookURL),
		HTTP:       httpClient,
		Cooldown:   DefaultCooldown,
		Now:        time.Now,
		lastSent:   make(map[string]time.Time),
	}
}

// IsConfigured 返回是否配置了非空 Webhook 地址。
func (n *FeishuNotifier) IsConfigured() bool {
	return n != nil && strings.TrimSpace(n.webhookURL) != ""
}

// Notify 发送一条飞书告警。相同 key 在冷却窗口内会被抑制；发送失败仅 slog.Warn，绝不记录 webhookURL。
func (n *FeishuNotifier) Notify(ctx context.Context, key, title, body string) {
	if !n.IsConfigured() {
		return
	}

	dedupKey := strings.TrimSpace(key)
	if dedupKey == "" {
		dedupKey = strings.TrimSpace(title)
	}
	if !n.acquireSlot(dedupKey) {
		return
	}

	if ctx == nil {
		ctx = context.Background()
	}
	sendCtx, cancel := context.WithTimeout(ctx, DefaultHTTPTimeout)
	defer cancel()

	if err := n.send(sendCtx, title, body); err != nil {
		n.logger().Warn(
			"feishu alert notify failed",
			"key", dedupKey,
			"title", strings.TrimSpace(title),
			"error", sanitizeError(err, n.webhookURL),
		)
	}
}

func (n *FeishuNotifier) acquireSlot(key string) bool {
	nowFn := n.Now
	if nowFn == nil {
		nowFn = time.Now
	}
	cooldown := n.Cooldown
	if cooldown <= 0 {
		cooldown = DefaultCooldown
	}
	now := nowFn()

	n.mu.Lock()
	defer n.mu.Unlock()
	if n.lastSent == nil {
		n.lastSent = make(map[string]time.Time)
	}
	if last, ok := n.lastSent[key]; ok && now.Sub(last) < cooldown {
		return false
	}
	if len(n.lastSent) >= maxCooldownEntries {
		for k, ts := range n.lastSent {
			if now.Sub(ts) >= cooldown {
				delete(n.lastSent, k)
			}
		}
	}
	n.lastSent[key] = now
	return true
}

func (n *FeishuNotifier) send(ctx context.Context, title, body string) error {
	payload := buildCardPayload(title, body)
	raw, err := json.Marshal(payload)
	if err != nil {
		return fmt.Errorf("marshal feishu alert payload: %w", err)
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, strings.TrimSpace(n.webhookURL), bytes.NewReader(raw))
	if err != nil {
		return fmt.Errorf("create feishu alert request: %w", err)
	}
	req.Header.Set("Content-Type", "application/json")

	httpClient := n.HTTP
	if httpClient == nil {
		httpClient = &http.Client{Timeout: DefaultHTTPTimeout}
	}
	resp, err := httpClient.Do(req)
	if err != nil {
		return fmt.Errorf("send feishu alert request: %w", err)
	}
	defer resp.Body.Close()

	respBody, _ := io.ReadAll(io.LimitReader(resp.Body, 4096))
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return fmt.Errorf("feishu alert returned http %d", resp.StatusCode)
	}
	if len(bytes.TrimSpace(respBody)) > 0 {
		var result struct {
			Code       int    `json:"code"`
			Msg        string `json:"msg"`
			StatusCode int    `json:"StatusCode"`
			StatusMsg  string `json:"StatusMessage"`
		}
		if err := json.Unmarshal(respBody, &result); err == nil {
			if result.Code != 0 {
				return fmt.Errorf("feishu alert api error code=%d msg=%s", result.Code, result.Msg)
			}
			if result.StatusCode != 0 {
				return fmt.Errorf("feishu alert status error code=%d msg=%s", result.StatusCode, result.StatusMsg)
			}
		}
	}
	return nil
}

func (n *FeishuNotifier) logger() *slog.Logger {
	if n != nil && n.Logger != nil {
		return n.Logger
	}
	return slog.Default()
}

type feishuCardPayload struct {
	MsgType string     `json:"msg_type"`
	Card    feishuCard `json:"card"`
}

type feishuCard struct {
	Config   feishuCardConfig    `json:"config"`
	Header   feishuCardHeader    `json:"header"`
	Elements []feishuCardElement `json:"elements"`
}

type feishuCardConfig struct {
	WideScreenMode bool `json:"wide_screen_mode"`
}

type feishuCardHeader struct {
	Template string         `json:"template"`
	Title    feishuCardText `json:"title"`
}

type feishuCardElement struct {
	Tag  string         `json:"tag"`
	Text feishuCardText `json:"text"`
}

type feishuCardText struct {
	Tag     string `json:"tag"`
	Content string `json:"content"`
}

func buildCardPayload(title, body string) feishuCardPayload {
	title = strings.TrimSpace(title)
	if title == "" {
		title = "系统告警"
	}
	body = strings.TrimSpace(body)
	if body == "" {
		body = title
	}
	return feishuCardPayload{
		MsgType: "interactive",
		Card: feishuCard{
			Config: feishuCardConfig{WideScreenMode: true},
			Header: feishuCardHeader{
				Template: "orange",
				Title: feishuCardText{
					Tag:     "plain_text",
					Content: title,
				},
			},
			Elements: []feishuCardElement{
				{
					Tag: "div",
					Text: feishuCardText{
						Tag:     "lark_md",
						Content: body,
					},
				},
			},
		},
	}
}

func sanitizeError(err error, webhookURL string) string {
	if err == nil {
		return ""
	}
	var msg string
	var urlErr *url.Error
	if errors.As(err, &urlErr) {
		msg = fmt.Sprintf("%s failed: %v", urlErr.Op, urlErr.Err)
	} else {
		msg = err.Error()
	}
	trimmed := strings.TrimSpace(webhookURL)
	if trimmed != "" {
		msg = strings.ReplaceAll(msg, trimmed, "[REDACTED]")
		if parsed, parseErr := url.Parse(trimmed); parseErr == nil {
			if parsed.Path != "" && parsed.Path != "/" {
				msg = strings.ReplaceAll(msg, parsed.Path, "[REDACTED]")
			}
			if parsed.Host != "" {
				msg = strings.ReplaceAll(msg, parsed.Host, "[REDACTED]")
			}
		}
	}
	return msg
}
