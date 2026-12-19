package jijinhao

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	"gitee.com/oryjk/sumly/sumly_go/internal/market/domain"
	"gitee.com/oryjk/sumly/sumly_go/internal/market/ports"
)

const (
	defaultQuoteEndpoint = "https://api.jijinhao.com/quoteCenter/realTime.htm"
	CodeAU9999           = "JO_71"
	CodeXAUUSD           = "JO_92233"

	defaultYahooFXEndpoint = "https://query1.finance.yahoo.com/v8/finance/chart/CNY%3DX?range=1d&interval=5m"
	defaultFXCacheTTL      = time.Minute
)

// QuoteClient 从集金号实时行情接口拉取单品种报价（如 JO_71 国内 Au99.99、JO_92233 伦敦现货黄金）。
type QuoteClient struct {
	HTTP     *http.Client
	Endpoint string
	Code     string
	Symbol   string
	Currency string
	// FXRate 可选汇率回调；若返回 > 0 的有限值则写入 GoldQuote.USDCNY，失败不阻断主报价。
	FXRate func(ctx context.Context) (float64, error)
	Now    func() time.Time
}

var _ ports.GoldQuoteSource = (*QuoteClient)(nil)

func NewQuoteClient(httpClient *http.Client, code, symbol, currency string, fxRate func(ctx context.Context) (float64, error)) *QuoteClient {
	if httpClient == nil {
		httpClient = &http.Client{Timeout: defaultTimeout}
	}
	return &QuoteClient{
		HTTP:     httpClient,
		Endpoint: defaultQuoteEndpoint,
		Code:     strings.TrimSpace(code),
		Symbol:   strings.TrimSpace(symbol),
		Currency: strings.TrimSpace(currency),
		FXRate:   fxRate,
		Now:      time.Now,
	}
}

func (c *QuoteClient) FetchGoldQuote(ctx context.Context) (domain.GoldQuote, error) {
	code := strings.TrimSpace(c.Code)
	if code == "" {
		return domain.GoldQuote{}, fmt.Errorf("jijinhao quote missing code")
	}
	base := strings.TrimSpace(c.Endpoint)
	if base == "" {
		base = defaultQuoteEndpoint
	}
	sep := "?"
	if strings.Contains(base, "?") {
		sep = "&"
	}
	reqURL := fmt.Sprintf("%s%scodes=%s", base, sep, url.QueryEscape(code))

	req, err := http.NewRequestWithContext(ctx, http.MethodGet, reqURL, nil)
	if err != nil {
		return domain.GoldQuote{}, fmt.Errorf("create jijinhao quote request: %w", err)
	}
	req.Header.Set("User-Agent", userAgent)
	req.Header.Set("Referer", referer)

	httpClient := c.HTTP
	if httpClient == nil {
		httpClient = &http.Client{Timeout: defaultTimeout}
	}
	resp, err := httpClient.Do(req)
	if err != nil {
		return domain.GoldQuote{}, fmt.Errorf("call jijinhao quote: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return domain.GoldQuote{}, fmt.Errorf("jijinhao quote HTTP %d", resp.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, maxBodyBytes))
	if err != nil {
		return domain.GoldQuote{}, fmt.Errorf("read jijinhao quote: %w", err)
	}

	nowFn := c.Now
	if nowFn == nil {
		nowFn = time.Now
	}
	quote, err := parseRealTimeQuote(body, code, c.Symbol, c.Currency, nowFn)
	if err != nil {
		return domain.GoldQuote{}, err
	}
	if c.FXRate != nil {
		if rate, fxErr := c.FXRate(ctx); fxErr == nil && isPositiveFinite(rate) {
			quote.USDCNY = rate
		}
	}
	return quote, nil
}

type realTimeItem struct {
	Time int64   `json:"time"` // 毫秒 Unix 时间戳
	Q1   float64 `json:"q1"`   // 今开
	Q2   float64 `json:"q2"`   // 昨收
	Q3   float64 `json:"q3"`   // 最高
	Q4   float64 `json:"q4"`   // 最低
	Q63  float64 `json:"q63"`  // 最新价
}

func parseRealTimeQuote(body []byte, code, symbol, currency string, nowFn func() time.Time) (domain.GoldQuote, error) {
	text := string(body)
	start := strings.Index(text, "{")
	end := strings.LastIndex(text, "}")
	if start < 0 || end <= start {
		return domain.GoldQuote{}, fmt.Errorf("jijinhao quote payload has no JSON object")
	}
	var root map[string]json.RawMessage
	if err := json.Unmarshal([]byte(text[start:end+1]), &root); err != nil {
		return domain.GoldQuote{}, fmt.Errorf("decode jijinhao quote envelope: %w", err)
	}
	rawItem, ok := root[code]
	if !ok || len(rawItem) == 0 {
		return domain.GoldQuote{}, fmt.Errorf("jijinhao quote missing code %s", code)
	}
	var item realTimeItem
	if err := json.Unmarshal(rawItem, &item); err != nil {
		return domain.GoldQuote{}, fmt.Errorf("decode jijinhao quote item %s: %w", code, err)
	}
	if !isPositiveFinite(item.Q63) {
		return domain.GoldQuote{}, fmt.Errorf("jijinhao quote %s has invalid price %v", code, item.Q63)
	}
	asOf := nowFn().In(shanghaiZone)
	if item.Time > 0 {
		asOf = time.UnixMilli(item.Time).In(shanghaiZone)
	}
	quote := domain.GoldQuote{
		Symbol:   strings.TrimSpace(symbol),
		Currency: strings.TrimSpace(currency),
		Price:    item.Q63,
		AsOf:     asOf,
	}
	if isPositiveFinite(item.Q1) {
		quote.Open = item.Q1
	}
	if isPositiveFinite(item.Q2) {
		quote.PrevClose = item.Q2
	}
	if isPositiveFinite(item.Q3) {
		quote.High = item.Q3
	}
	if isPositiveFinite(item.Q4) {
		quote.Low = item.Q4
	}
	return quote, nil
}

func isPositiveFinite(v float64) bool {
	return v > 0 && !math.IsNaN(v) && !math.IsInf(v, 0)
}

// NewCachedYahooFXProvider 返回带内存缓存的 Yahoo CNY=X 汇率读取函数，供备源报价复用，避免每 5 秒请求一次外汇接口。
func NewCachedYahooFXProvider(httpClient *http.Client, endpoint string, ttl time.Duration) func(ctx context.Context) (float64, error) {
	if httpClient == nil {
		httpClient = &http.Client{Timeout: defaultTimeout}
	}
	ep := strings.TrimSpace(endpoint)
	if ep == "" {
		ep = defaultYahooFXEndpoint
	}
	if ttl <= 0 {
		ttl = defaultFXCacheTTL
	}
	var (
		mu       sync.Mutex
		cached   float64
		cachedAt time.Time
	)
	return func(ctx context.Context) (float64, error) {
		now := time.Now()
		mu.Lock()
		if cached > 0 && now.Sub(cachedAt) < ttl {
			rate := cached
			mu.Unlock()
			return rate, nil
		}
		mu.Unlock()

		req, err := http.NewRequestWithContext(ctx, http.MethodGet, ep, nil)
		if err != nil {
			return 0, err
		}
		req.Header.Set("User-Agent", userAgent)
		req.Header.Set("Accept", "application/json")
		resp, err := httpClient.Do(req)
		if err != nil {
			return 0, err
		}
		defer resp.Body.Close()
		if resp.StatusCode != http.StatusOK {
			return 0, fmt.Errorf("yahoo FX HTTP %d", resp.StatusCode)
		}
		body, err := io.ReadAll(io.LimitReader(resp.Body, 1<<20))
		if err != nil {
			return 0, err
		}
		var parsed struct {
			Chart struct {
				Result []struct {
					Meta struct {
						RegularMarketPrice float64 `json:"regularMarketPrice"`
						PreviousClose      float64 `json:"previousClose"`
					} `json:"meta"`
				} `json:"result"`
			} `json:"chart"`
		}
		if err := json.Unmarshal(body, &parsed); err != nil {
			return 0, err
		}
		if len(parsed.Chart.Result) == 0 {
			return 0, fmt.Errorf("yahoo FX empty result")
		}
		rate := parsed.Chart.Result[0].Meta.RegularMarketPrice
		if !isPositiveFinite(rate) {
			rate = parsed.Chart.Result[0].Meta.PreviousClose
		}
		if !isPositiveFinite(rate) {
			return 0, fmt.Errorf("yahoo FX invalid rate")
		}
		mu.Lock()
		cached = rate
		cachedAt = time.Now()
		mu.Unlock()
		return rate, nil
	}
}
