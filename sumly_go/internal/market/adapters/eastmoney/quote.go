package eastmoney

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"gitee.com/oryjk/sumly/sumly_go/internal/market/domain"
	"gitee.com/oryjk/sumly/sumly_go/internal/market/ports"
)

const (
	defaultQuoteEndpoint = "https://push2.eastmoney.com/api/qt/stock/get"
	quoteFields          = "f43,f44,f45,f46,f59,f60,f86"
	fxFields             = "f43,f59"
	maxScaleDecimals     = 12

	SecIDAU9999  = "118.AU9999"
	SecIDXAUUSD  = "122.XAU"
	SecIDUSDCNH  = "133.USDCNH"
	SecIDUSDCNYC = "120.USDCNYC"
	// SecIDUSDCNY 保留兼容别名，指向东财真实可用的离岸人民币实时代码 133.USDCNH。
	SecIDUSDCNY = SecIDUSDCNH
)

// QuoteClient 从东方财富实时行情接口拉取单品种报价（可选附加汇率，支持备选汇率代码回退）。
type QuoteClient struct {
	HTTP            *http.Client
	Endpoint        string
	SecID           string
	Symbol          string
	Currency        string
	FXSecID         string
	FallbackFXSecID string
	Now             func() time.Time
}

var _ ports.GoldQuoteSource = (*QuoteClient)(nil)

func NewQuoteClient(httpClient *http.Client, secID, symbol, currency, fxSecID string) *QuoteClient {
	if httpClient == nil {
		httpClient = &http.Client{Timeout: defaultTimeout}
	}
	trimmedFX := strings.TrimSpace(fxSecID)
	fallbackFX := ""
	if trimmedFX != "" && trimmedFX != SecIDUSDCNYC {
		fallbackFX = SecIDUSDCNYC
	}
	return &QuoteClient{
		HTTP:            httpClient,
		Endpoint:        defaultQuoteEndpoint,
		SecID:           strings.TrimSpace(secID),
		Symbol:          strings.TrimSpace(symbol),
		Currency:        strings.TrimSpace(currency),
		FXSecID:         trimmedFX,
		FallbackFXSecID: fallbackFX,
		Now:             time.Now,
	}
}

func (c *QuoteClient) FetchGoldQuote(ctx context.Context) (domain.GoldQuote, error) {
	secID := strings.TrimSpace(c.SecID)
	if secID == "" {
		return domain.GoldQuote{}, fmt.Errorf("eastmoney quote missing secid")
	}

	body, err := c.fetch(ctx, secID, quoteFields)
	if err != nil {
		return domain.GoldQuote{}, err
	}
	nowFn := c.Now
	if nowFn == nil {
		nowFn = time.Now
	}
	quote, err := parseQuote(body, c.Symbol, c.Currency, nowFn)
	if err != nil {
		return domain.GoldQuote{}, err
	}

	for _, fxID := range []string{strings.TrimSpace(c.FXSecID), strings.TrimSpace(c.FallbackFXSecID)} {
		if fxID == "" {
			continue
		}
		if fxBody, fxErr := c.fetch(ctx, fxID, fxFields); fxErr == nil {
			if rate, rateErr := parseFXRate(fxBody); rateErr == nil {
				quote.USDCNY = rate
				break
			}
		}
	}
	return quote, nil
}

func (c *QuoteClient) fetch(ctx context.Context, secID, fields string) ([]byte, error) {
	reqURL := c.quoteRequestURL(secID, fields)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, reqURL, nil)
	if err != nil {
		return nil, fmt.Errorf("create eastmoney quote request: %w", err)
	}
	req.Header.Set("User-Agent", userAgent)
	req.Header.Set("Referer", referer)

	httpClient := c.HTTP
	if httpClient == nil {
		httpClient = &http.Client{Timeout: defaultTimeout}
	}
	resp, err := httpClient.Do(req)
	if err != nil {
		return nil, fmt.Errorf("call eastmoney quote: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("eastmoney quote HTTP %d", resp.StatusCode)
	}
	body, err := io.ReadAll(io.LimitReader(resp.Body, maxBodyBytes))
	if err != nil {
		return nil, fmt.Errorf("read eastmoney quote: %w", err)
	}
	return body, nil
}

func (c *QuoteClient) quoteRequestURL(secID, fields string) string {
	base := strings.TrimSpace(c.Endpoint)
	if base == "" {
		base = defaultQuoteEndpoint
	}
	sep := "?"
	if strings.Contains(base, "?") {
		sep = "&"
	}
	return fmt.Sprintf("%s%ssecid=%s&fields=%s", base, sep, url.QueryEscape(secID), url.QueryEscape(fields))
}

type eastmoneyNumber struct {
	value float64
	valid bool
}

func (n *eastmoneyNumber) UnmarshalJSON(data []byte) error {
	trimmed := bytes.TrimSpace(data)
	if len(trimmed) == 0 || bytes.Equal(trimmed, []byte("null")) {
		*n = eastmoneyNumber{}
		return nil
	}
	if trimmed[0] == '"' {
		var s string
		if err := json.Unmarshal(trimmed, &s); err != nil {
			return err
		}
		s = strings.TrimSpace(s)
		if s == "" || s == "-" {
			*n = eastmoneyNumber{}
			return nil
		}
		v, err := strconv.ParseFloat(s, 64)
		if err != nil {
			return fmt.Errorf("invalid eastmoney numeric string %q: %w", s, err)
		}
		*n = eastmoneyNumber{value: v, valid: true}
		return nil
	}
	v, err := strconv.ParseFloat(string(trimmed), 64)
	if err != nil {
		return fmt.Errorf("invalid eastmoney number %q: %w", string(trimmed), err)
	}
	*n = eastmoneyNumber{value: v, valid: true}
	return nil
}

type quoteEnvelope struct {
	Data *struct {
		Last      eastmoneyNumber `json:"f43"`
		High      eastmoneyNumber `json:"f44"`
		Low       eastmoneyNumber `json:"f45"`
		Open      eastmoneyNumber `json:"f46"`
		Decimals  eastmoneyNumber `json:"f59"`
		PrevClose eastmoneyNumber `json:"f60"`
		Timestamp eastmoneyNumber `json:"f86"`
	} `json:"data"`
}

func scaleFactor(decimals eastmoneyNumber) (float64, error) {
	if !decimals.valid {
		return 1, nil
	}
	if math.IsNaN(decimals.value) || math.IsInf(decimals.value, 0) {
		return 0, fmt.Errorf("invalid eastmoney f59 precision")
	}
	d := int(decimals.value)
	if float64(d) != decimals.value || d < 0 || d > maxScaleDecimals {
		return 0, fmt.Errorf("out-of-range eastmoney f59 precision: %v", decimals.value)
	}
	return math.Pow10(d), nil
}

func validPositiveFinite(v float64) bool {
	return v > 0 && !math.IsNaN(v) && !math.IsInf(v, 0)
}

func parseQuote(body []byte, symbol, currency string, nowFn func() time.Time) (domain.GoldQuote, error) {
	var env quoteEnvelope
	if err := json.Unmarshal(body, &env); err != nil {
		return domain.GoldQuote{}, fmt.Errorf("decode eastmoney quote: %w", err)
	}
	if env.Data == nil {
		return domain.GoldQuote{}, fmt.Errorf("eastmoney quote missing data")
	}
	scale, err := scaleFactor(env.Data.Decimals)
	if err != nil {
		return domain.GoldQuote{}, err
	}
	if !env.Data.Last.valid {
		return domain.GoldQuote{}, fmt.Errorf("eastmoney quote missing f43 price")
	}
	price := env.Data.Last.value / scale
	if !validPositiveFinite(price) {
		return domain.GoldQuote{}, fmt.Errorf("eastmoney quote invalid price: %v", price)
	}

	scaledOptional := func(n eastmoneyNumber) float64 {
		if !n.valid {
			return 0
		}
		v := n.value / scale
		if !validPositiveFinite(v) {
			return 0
		}
		return v
	}

	asOf := nowFn()
	if env.Data.Timestamp.valid && validPositiveFinite(env.Data.Timestamp.value) {
		ts := int64(env.Data.Timestamp.value)
		if ts > 0 {
			asOf = time.Unix(ts, 0).In(shanghaiZone)
		}
	}

	return domain.GoldQuote{
		Symbol:    symbol,
		Currency:  currency,
		Price:     price,
		High:      scaledOptional(env.Data.High),
		Low:       scaledOptional(env.Data.Low),
		Open:      scaledOptional(env.Data.Open),
		PrevClose: scaledOptional(env.Data.PrevClose),
		AsOf:      asOf,
	}, nil
}

func parseFXRate(body []byte) (float64, error) {
	var env quoteEnvelope
	if err := json.Unmarshal(body, &env); err != nil {
		return 0, fmt.Errorf("decode eastmoney fx: %w", err)
	}
	if env.Data == nil || !env.Data.Last.valid {
		return 0, fmt.Errorf("eastmoney fx missing rate")
	}
	scale, err := scaleFactor(env.Data.Decimals)
	if err != nil {
		return 0, err
	}
	rate := env.Data.Last.value / scale
	if !validPositiveFinite(rate) {
		return 0, fmt.Errorf("eastmoney fx invalid rate: %v", rate)
	}
	return rate, nil
}
