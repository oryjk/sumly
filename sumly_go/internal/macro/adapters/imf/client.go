package imf

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strconv"
	"strings"
	"time"

	"gitee.com/oryjk/sumly/sumly_go/internal/macro/adapters/httpclient"
	"gitee.com/oryjk/sumly/sumly_go/internal/macro/domain"
	"gitee.com/oryjk/sumly/sumly_go/internal/macro/ports"
)

const DefaultBaseURL = "https://api.imf.org/external/sdmx"

type Client struct {
	HTTP     *http.Client
	BaseURL  string
	Fallback ports.SeedCSVSource
}

var _ ports.IMFSource = (*Client)(nil)

func New(httpClient *http.Client, fallback ports.SeedCSVSource) *Client {
	if httpClient == nil {
		httpClient = httpclient.New(30 * time.Second)
	}
	return &Client{HTTP: httpClient, BaseURL: DefaultBaseURL, Fallback: fallback}
}

type sdmxResponse struct {
	CompactData struct {
		DataSet struct {
			Series json.RawMessage `json:"Series"`
		} `json:"DataSet"`
	} `json:"CompactData"`
}

type sdmxSeries struct {
	Obs json.RawMessage `json:"Obs"`
}

type sdmxObs struct {
	TimePeriod string `json:"@TIME_PERIOD"`
	ObsValue   string `json:"@OBS_VALUE"`
}

func (c *Client) FetchUSDReserveShare(ctx context.Context) ([]domain.Observation, error) {
	const key = "G001.AFXRA.CI_USD.SHRO_PT.Q"
	var lastErr error
	for _, path := range []string{"/3.0/data/dataflow/IMF.STA/COFER/~/" + key, "/2.1/data/IMF.STA,COFER,latest/" + key} {
		obs, err := c.fetchSeries(ctx, path)
		if ctx.Err() != nil {
			return nil, ctx.Err()
		}
		if err == nil && len(obs) > 0 {
			return obs, nil
		}
		if err == nil {
			err = fmt.Errorf("empty IMF COFER share series")
		}
		lastErr = errors.Join(lastErr, err)
	}
	if c.Fallback != nil {
		obs, err := c.Fallback.LoadSeries(domain.SeriesUSDReserveShare)
		if err == nil && len(obs) > 0 {
			return obs, fmt.Errorf("IMF COFER CSV fallback: %w", lastErr)
		}
	}
	return nil, lastErr
}

func (c *Client) fetchSeries(ctx context.Context, path string) ([]domain.Observation, error) {
	base := strings.TrimRight(strings.TrimSpace(c.BaseURL), "/")
	if base == "" {
		base = DefaultBaseURL
	}
	httpClient := c.HTTP
	if httpClient == nil {
		httpClient = httpclient.New(30 * time.Second)
	}

	reqURL := base + path
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, reqURL, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "Mozilla/5.0 (Sumly Macro IMF Fetcher)")
	if strings.HasPrefix(path, "/2.1/") {
		req.Header.Set("Accept", "application/vnd.sdmx.data+json;version=1.0.0")
	} else {
		req.Header.Set("Accept", "application/vnd.sdmx.data+json;version=2.0.0")
	}

	resp, err := httpClient.Do(req)
	if err != nil {
		return nil, err
	}
	body, readErr := io.ReadAll(resp.Body)
	resp.Body.Close()
	if readErr != nil {
		return nil, readErr
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return nil, fmt.Errorf("IMF API status %d", resp.StatusCode)
	}
	return ParseSDMXJSON(body)
}

func ParseSDMXJSON(data []byte) ([]domain.Observation, error) {
	var doc struct {
		Data indexedData
		indexedData
	}
	if err := json.Unmarshal(data, &doc); err != nil {
		return nil, err
	}
	if len(doc.Data.DataSets) > 0 {
		return doc.Data.parse()
	}
	if len(doc.DataSets) > 0 {
		return doc.indexedData.parse()
	}
	var parsed sdmxResponse
	if err := json.Unmarshal(data, &parsed); err != nil {
		return nil, fmt.Errorf("decode IMF SDMX response: %w", err)
	}
	rawSeries := bytesTrimSpace(parsed.CompactData.DataSet.Series)
	if len(rawSeries) == 0 || string(rawSeries) == "null" {
		return nil, fmt.Errorf("missing Series in IMF SDMX response")
	}

	var seriesList []sdmxSeries
	if rawSeries[0] == '[' {
		if err := json.Unmarshal(rawSeries, &seriesList); err != nil {
			return nil, err
		}
	} else {
		var single sdmxSeries
		if err := json.Unmarshal(rawSeries, &single); err != nil {
			return nil, err
		}
		seriesList = []sdmxSeries{single}
	}

	out := make([]domain.Observation, 0, 64)
	for _, s := range seriesList {
		rawObs := bytesTrimSpace(s.Obs)
		if len(rawObs) == 0 || string(rawObs) == "null" {
			continue
		}
		var obsList []sdmxObs
		if rawObs[0] == '[' {
			if err := json.Unmarshal(rawObs, &obsList); err != nil {
				return nil, err
			}
		} else {
			var single sdmxObs
			if err := json.Unmarshal(rawObs, &single); err != nil {
				return nil, err
			}
			obsList = []sdmxObs{single}
		}
		for _, item := range obsList {
			dt, err := ParseIMFDate(item.TimePeriod)
			if err != nil {
				continue
			}
			val, err := strconv.ParseFloat(strings.TrimSpace(item.ObsValue), 64)
			if err != nil || !domain.IsFinite(val) || val <= 0 || val > 100 {
				continue
			}
			out = append(out, domain.Observation{Date: dt, Value: domain.RoundTo(val, 2)})
		}
	}
	return domain.SanitizeObservations(out), nil
}

func ParseIMFDate(period string) (time.Time, error) {
	p := strings.TrimSpace(period)
	if strings.Contains(p, "-Q") {
		parts := strings.SplitN(p, "-Q", 2)
		if len(parts) == 2 {
			year, err1 := strconv.Atoi(parts[0])
			quarter, err2 := strconv.Atoi(parts[1])
			if err1 == nil && err2 == nil && quarter >= 1 && quarter <= 4 {
				month := time.Month((quarter-1)*3 + 1)
				return time.Date(year, month, 1, 0, 0, 0, 0, time.UTC), nil
			}
		}
	}
	if len(p) == 4 {
		if year, err := strconv.Atoi(p); err == nil {
			return time.Date(year, 1, 1, 0, 0, 0, 0, time.UTC), nil
		}
	}
	return domain.ParseDate(p)
}

func bytesTrimSpace(b []byte) []byte {
	return []byte(strings.TrimSpace(string(b)))
}

type dimensions struct {
	Dimensions struct {
		Observation []struct {
			ID     string
			Values []struct{ ID, Value string }
		}
	}
}
type indexedSeries struct{ Observations map[string][]json.RawMessage }
type indexedData struct {
	Structure  dimensions
	Structures []dimensions
	DataSets   []struct {
		indexedSeries
		Series map[string]indexedSeries
	}
}

func (d indexedData) parse() ([]domain.Observation, error) {
	structure := d.Structure
	if len(d.Structures) > 0 {
		structure = d.Structures[0]
	}
	axes := structure.Dimensions.Observation
	if len(axes) != 1 || axes[0].ID != "TIME_PERIOD" || len(d.DataSets) != 1 {
		return nil, fmt.Errorf("unexpected COFER dimensions")
	}
	set := d.DataSets[0]
	if len(set.Series) > 1 {
		return nil, fmt.Errorf("ambiguous COFER series")
	}
	rows := set.Observations
	for _, s := range set.Series {
		rows = s.Observations
	}
	var out []domain.Observation
	for key, cells := range rows {
		i, err := strconv.Atoi(key)
		if err != nil || i < 0 || i >= len(axes[0].Values) || len(cells) == 0 {
			continue
		}
		label := axes[0].Values[i]
		period := label.Value
		if period == "" {
			period = label.ID
		}
		t, err := ParseIMFDate(period)
		if err != nil {
			continue
		}
		v, err := strconv.ParseFloat(strings.Trim(string(cells[0]), "\""), 64)
		if err == nil && v > 0 && v <= 100 {
			out = append(out, domain.Observation{Date: t, Value: domain.RoundTo(v, 2)})
		}
	}
	return domain.SanitizeObservations(out), nil
}
