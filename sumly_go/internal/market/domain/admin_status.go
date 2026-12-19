package domain

import (
	"fmt"
	"time"
)

const (
	FeedHealthOK       = "ok"
	FeedHealthClosed   = "closed"   // 休市时段，属于正常状态不报滞后
	FeedHealthDegraded = "degraded" // 走备源降级
	FeedHealthStale    = "stale"    // 超阈值滞后
	FeedHealthError    = "error"    // 故障或无数据
	FeedHealthStatic   = "static"   // 静态基线数据

	MarketRealtimeStaleThreshold = 60 * time.Second
	MarketIntradayStaleThreshold = 10 * time.Minute
	MarketDailyStaleDays         = 4
)

var shanghaiLoc = time.FixedZone("CST", 8*3600)

// FeedFailoverStatus 描述单个主备数据源切换器的只读运行状态。
type FeedFailoverStatus struct {
	PrimaryName         string
	SecondaryName       string
	ActiveSource        string
	InFallback          bool
	ConsecutiveFailures int
	LastSwitchAt        *time.Time
	LastSwitchReason    string
	LastError           string
	LastErrorAt         *time.Time
}

// CollectorHealth 描述单个采集器的进程内只读健康指标。
type CollectorHealth struct {
	LastSampleAt      *time.Time
	LastSampleErr     string
	LastAnomalyAt     *time.Time
	LastAnomalyDetail string
	LastIntradayAt    *time.Time
	LastIntradayErr   string
	LastDailyAt       *time.Time
	LastDailyErr      string
}

// MarketFeedItem 描述某品种下一条具体数据链路（实时 / 分时 / 日线 / 静态年线）的健康快照。
type MarketFeedItem struct {
	ID                  string
	InstrumentID        string
	InstrumentName      string
	Kind                string // realtime | intraday | daily | static
	KindLabel           string
	UsedByIOS           bool
	PrimarySource       string
	SecondarySource     string
	ActiveSource        string
	InFallback          bool
	Status              string // ok | closed | degraded | stale | error | static
	StatusLabel         string
	StatusReason        string
	Trading             bool
	LatestValue         *float64
	Unit                string
	LatestDataAt        *time.Time
	LatestDataDate      string
	LastSyncedAt        *time.Time
	LagSeconds          *int64
	StaleThresholdLabel string
	RowCount            int
	ConsecutiveFailures int
	LastError           string
	LastAnomalyAt       *time.Time
	LastAnomalyDetail   string
}

// MarketInstrumentStatus 聚合单个行情品种的元信息与链路列表。
type MarketInstrumentStatus struct {
	ID           string
	Name         string
	Symbol       string
	Unit         string
	UsedByIOS    bool
	Trading      bool
	SessionLabel string
	Feeds        []MarketFeedItem
}

// AdminMarketStatus 为管理台「数据管理 · 行情数据」的总览快照。
type AdminMarketStatus struct {
	CheckedAt     time.Time
	TotalFeeds    int
	HealthyCount  int
	DegradedCount int
	StaleCount    int
	ErrorCount    int
	Instruments   []MarketInstrumentStatus
	StaticFeeds   []MarketFeedItem
}

// IsMarketTrading 按北京时间判断指定品种当前是否处于交易时段（休市时不误报实时/分时滞后）。
// - au9999（上海黄金交易所）：周一至周五 09:00–11:30、13:30–15:30、20:00–24:00，以及周二至周六 00:00–02:30。
// - xauusd / comex-gold（国际盘）：周一 06:00 至周六 05:55（周六 05:55 至周一 06:00 休市）。
func IsMarketTrading(instrumentID string, now time.Time) bool {
	bj := now.In(shanghaiLoc)
	wd := bj.Weekday()
	minutes := bj.Hour()*60 + bj.Minute()

	switch instrumentID {
	case "au9999":
		// 夜盘下半场：周二至周六 00:00 - 02:30
		if wd >= time.Tuesday && wd <= time.Saturday && minutes < 2*60+30 {
			return true
		}
		if wd == time.Saturday || wd == time.Sunday {
			return false
		}
		// 日盘 09:00-11:30, 13:30-15:30; 夜盘上半场 20:00-24:00
		if (minutes >= 9*60 && minutes <= 11*60+30) ||
			(minutes >= 13*60+30 && minutes <= 15*60+30) ||
			minutes >= 20*60 {
			return true
		}
		return false
	default:
		// xauusd / comex-gold：周日全天休市；周六 05:55 后休市；周一 06:00 前休市
		if wd == time.Sunday {
			return false
		}
		if wd == time.Saturday {
			return minutes < 5*60+55
		}
		if wd == time.Monday {
			return minutes >= 6*60
		}
		return true
	}
}

// EvaluateRealtimeHealth 判定实时报价链路健康状态。
func EvaluateRealtimeHealth(trading bool, now time.Time, hasQuote bool, quoteAsOf time.Time, failover *FeedFailoverStatus, health CollectorHealth) (status, label, reason string, lagSeconds *int64) {
	if !hasQuote || quoteAsOf.IsZero() {
		r := health.LastSampleErr
		if r == "" {
			r = "暂无实时报价入库"
		}
		return FeedHealthError, "故障", r, nil
	}

	// 优先以最近成功采样时间衡量采集链路新鲜度，无进程内采样时回退到报价时间。
	refTime := quoteAsOf
	if health.LastSampleAt != nil && health.LastSampleAt.After(refTime) {
		refTime = *health.LastSampleAt
	}
	lag := int64(now.Sub(refTime).Seconds())
	if lag < 0 {
		lag = 0
	}
	lagSeconds = &lag

	if failover != nil && failover.InFallback {
		r := fmt.Sprintf("已切换至备源 %s", failover.ActiveSource)
		if failover.LastSwitchReason != "" {
			r += "：" + failover.LastSwitchReason
		}
		return FeedHealthDegraded, "降级（备源）", r, lagSeconds
	}

	if !trading {
		if health.LastSampleErr != "" && health.LastSampleAt == nil {
			return FeedHealthDegraded, "休市（采集报错）", health.LastSampleErr, lagSeconds
		}
		return FeedHealthClosed, "正常（休市）", "当前为休市时段，保留最近收盘报价", lagSeconds
	}

	if time.Duration(lag)*time.Second > MarketRealtimeStaleThreshold {
		r := fmt.Sprintf("交易时段超过 60 秒未更新（滞后 %d 秒）", lag)
		if health.LastSampleErr != "" {
			r += "：" + health.LastSampleErr
		}
		return FeedHealthStale, "滞后", r, lagSeconds
	}

	if health.LastSampleErr != "" {
		return FeedHealthDegraded, "降级", health.LastSampleErr, lagSeconds
	}

	return FeedHealthOK, "正常", "", lagSeconds
}

// EvaluateIntradayHealth 判定分时 K 线链路健康状态。
func EvaluateIntradayHealth(trading bool, now time.Time, count int, latestAt time.Time, failover *FeedFailoverStatus, health CollectorHealth) (status, label, reason string, lagSeconds *int64) {
	if count == 0 || latestAt.IsZero() {
		r := health.LastIntradayErr
		if r == "" {
			r = "暂无分时数据"
		}
		return FeedHealthError, "故障", r, nil
	}

	lag := int64(now.Sub(latestAt).Seconds())
	if lag < 0 {
		lag = 0
	}
	lagSeconds = &lag

	if failover != nil && failover.InFallback {
		r := fmt.Sprintf("已切换至备源 %s", failover.ActiveSource)
		if failover.LastSwitchReason != "" {
			r += "：" + failover.LastSwitchReason
		}
		return FeedHealthDegraded, "降级（备源）", r, lagSeconds
	}

	if !trading {
		return FeedHealthClosed, "正常（休市）", "当前为休市时段", lagSeconds
	}

	if time.Duration(lag)*time.Second > MarketIntradayStaleThreshold {
		r := fmt.Sprintf("交易时段分时点滞后 %d 分钟（阈值 10 分钟）", lag/60)
		if health.LastIntradayErr != "" {
			r += "：" + health.LastIntradayErr
		}
		return FeedHealthStale, "滞后", r, lagSeconds
	}

	return FeedHealthOK, "正常", "", lagSeconds
}

// EvaluateDailyHealth 判定行情日线健康状态（超过 4 个自然日未推进视为滞后）。
func EvaluateDailyHealth(now time.Time, count int, latestDate time.Time, health CollectorHealth) (status, label, reason string, lagSeconds *int64) {
	if count == 0 || latestDate.IsZero() {
		r := health.LastDailyErr
		if r == "" {
			r = "暂无历史日线数据"
		}
		return FeedHealthError, "故障", r, nil
	}

	nowDay := time.Date(now.In(shanghaiLoc).Year(), now.In(shanghaiLoc).Month(), now.In(shanghaiLoc).Day(), 0, 0, 0, 0, shanghaiLoc)
	obsDay := time.Date(latestDate.In(shanghaiLoc).Year(), latestDate.In(shanghaiLoc).Month(), latestDate.In(shanghaiLoc).Day(), 0, 0, 0, 0, shanghaiLoc)
	lagDays := int(nowDay.Sub(obsDay).Hours() / 24)
	if lagDays < 0 {
		lagDays = 0
	}
	lag := int64(lagDays * 86400)
	lagSeconds = &lag

	if lagDays > MarketDailyStaleDays {
		r := fmt.Sprintf("最新日线 %s 滞后 %d 天（超过 %d 天阈值）", obsDay.Format("2006-01-02"), lagDays, MarketDailyStaleDays)
		if health.LastDailyErr != "" {
			r += "：" + health.LastDailyErr
		}
		return FeedHealthStale, "滞后", r, lagSeconds
	}
	if health.LastDailyErr != "" {
		return FeedHealthDegraded, "降级", health.LastDailyErr, lagSeconds
	}
	return FeedHealthOK, "正常", "", lagSeconds
}
