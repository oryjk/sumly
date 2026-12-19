package feed

import (
	"context"
	"fmt"
	"strings"
	"sync"
	"time"

	"gitee.com/oryjk/sumly/sumly_go/internal/market/domain"
	"gitee.com/oryjk/sumly/sumly_go/internal/market/ports"
)

const (
	DefaultFailThreshold = 3
	DefaultCooldown      = 60 * time.Second
)

// SwitchEvent 描述主备切换事件，供外部记录日志或发送告警。
type SwitchEvent struct {
	Name                string
	From                string
	To                  string
	Reason              string
	ConsecutiveFailures int
}

// FallbackQuoteSource 为实时报价提供主备故障切换装饰器。
type FallbackQuoteSource struct {
	Name          string
	Primary       ports.GoldQuoteSource
	Secondary     ports.GoldQuoteSource
	PrimaryName   string
	SecondaryName string
	FailThreshold int
	Cooldown      time.Duration
	Now           func() time.Time
	OnSwitch      func(ctx context.Context, event SwitchEvent)

	state failoverState
}

var _ ports.GoldQuoteSource = (*FallbackQuoteSource)(nil)

func (f *FallbackQuoteSource) FetchGoldQuote(ctx context.Context) (domain.GoldQuote, error) {
	if f.Primary == nil && f.Secondary == nil {
		return domain.GoldQuote{}, fmt.Errorf("fallback quote source %q has neither primary nor secondary", f.Name)
	}
	if f.Primary == nil {
		return f.Secondary.FetchGoldQuote(ctx)
	}
	if f.Secondary == nil {
		return f.Primary.FetchGoldQuote(ctx)
	}
	return executeFallback(
		ctx,
		f.config(),
		&f.state,
		f.Primary.FetchGoldQuote,
		f.Secondary.FetchGoldQuote,
	)
}

func (f *FallbackQuoteSource) Status() domain.FeedFailoverStatus {
	return f.state.snapshot(f.config().normalized())
}

func (f *FallbackQuoteSource) config() failoverConfig {
	return failoverConfig{
		name:          f.Name,
		primaryName:   f.PrimaryName,
		secondaryName: f.SecondaryName,
		failThreshold: f.FailThreshold,
		cooldown:      f.Cooldown,
		now:           f.Now,
		onSwitch:      f.OnSwitch,
	}
}

// FallbackIntradaySource 为分时行情提供主备故障切换装饰器。
type FallbackIntradaySource struct {
	Name          string
	Primary       ports.GoldIntradaySource
	Secondary     ports.GoldIntradaySource
	PrimaryName   string
	SecondaryName string
	FailThreshold int
	Cooldown      time.Duration
	Now           func() time.Time
	OnSwitch      func(ctx context.Context, event SwitchEvent)

	state failoverState
}

var _ ports.GoldIntradaySource = (*FallbackIntradaySource)(nil)

func (f *FallbackIntradaySource) FetchGoldIntraday(ctx context.Context) ([]domain.IntradayPoint, error) {
	if f.Primary == nil && f.Secondary == nil {
		return nil, fmt.Errorf("fallback intraday source %q has neither primary nor secondary", f.Name)
	}
	if f.Primary == nil {
		return f.Secondary.FetchGoldIntraday(ctx)
	}
	if f.Secondary == nil {
		return f.Primary.FetchGoldIntraday(ctx)
	}
	return executeFallback(
		ctx,
		f.config(),
		&f.state,
		f.Primary.FetchGoldIntraday,
		f.Secondary.FetchGoldIntraday,
	)
}

func (f *FallbackIntradaySource) Status() domain.FeedFailoverStatus {
	return f.state.snapshot(f.config().normalized())
}

func (f *FallbackIntradaySource) config() failoverConfig {
	return failoverConfig{
		name:          f.Name,
		primaryName:   f.PrimaryName,
		secondaryName: f.SecondaryName,
		failThreshold: f.FailThreshold,
		cooldown:      f.Cooldown,
		now:           f.Now,
		onSwitch:      f.OnSwitch,
	}
}

type failoverConfig struct {
	name          string
	primaryName   string
	secondaryName string
	failThreshold int
	cooldown      time.Duration
	now           func() time.Time
	onSwitch      func(ctx context.Context, event SwitchEvent)
}

func (c failoverConfig) normalized() failoverConfig {
	if strings.TrimSpace(c.primaryName) == "" {
		c.primaryName = "primary"
	}
	if strings.TrimSpace(c.secondaryName) == "" {
		c.secondaryName = "secondary"
	}
	if c.failThreshold <= 0 {
		c.failThreshold = DefaultFailThreshold
	}
	if c.cooldown <= 0 {
		c.cooldown = DefaultCooldown
	}
	if c.now == nil {
		c.now = time.Now
	}
	return c
}

type failoverState struct {
	mu                  sync.Mutex
	usingSecondary      bool
	probing             bool
	consecutiveFailures int
	cooldownUntil       time.Time
	lastSwitchAt        *time.Time
	lastSwitchReason    string
	lastError           string
	lastErrorAt         *time.Time
}

func (s *failoverState) snapshot(cfg failoverConfig) domain.FeedFailoverStatus {
	s.mu.Lock()
	defer s.mu.Unlock()
	active := cfg.primaryName
	if s.usingSecondary {
		active = cfg.secondaryName
	}
	var switchAt, errAt *time.Time
	if s.lastSwitchAt != nil {
		t := *s.lastSwitchAt
		switchAt = &t
	}
	if s.lastErrorAt != nil {
		t := *s.lastErrorAt
		errAt = &t
	}
	return domain.FeedFailoverStatus{
		PrimaryName:         cfg.primaryName,
		SecondaryName:       cfg.secondaryName,
		ActiveSource:        active,
		InFallback:          s.usingSecondary,
		ConsecutiveFailures: s.consecutiveFailures,
		LastSwitchAt:        switchAt,
		LastSwitchReason:    s.lastSwitchReason,
		LastError:           s.lastError,
		LastErrorAt:         errAt,
	}
}

type routeDecision int

const (
	routePrimary routeDecision = iota
	routeSecondary
	routeProbePrimary
)

func (s *failoverState) decide(now time.Time) routeDecision {
	s.mu.Lock()
	defer s.mu.Unlock()
	if !s.usingSecondary {
		return routePrimary
	}
	if now.Before(s.cooldownUntil) || s.probing {
		return routeSecondary
	}
	s.probing = true
	return routeProbePrimary
}

func (s *failoverState) onPrimarySuccess(cfg failoverConfig, wasProbe bool) *SwitchEvent {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.consecutiveFailures = 0
	s.cooldownUntil = time.Time{}
	if wasProbe {
		s.probing = false
	}
	if s.usingSecondary {
		s.usingSecondary = false
		now := cfg.now()
		s.lastSwitchAt = &now
		s.lastSwitchReason = "primary probe recovered"
		s.lastError = ""
		return &SwitchEvent{
			Name:                cfg.name,
			From:                cfg.secondaryName,
			To:                  cfg.primaryName,
			Reason:              "primary probe recovered",
			ConsecutiveFailures: 0,
		}
	}
	return nil
}

func (s *failoverState) onPrimaryFailure(cfg failoverConfig, now time.Time, primaryErr error, wasProbe bool) (useSecondary bool, event *SwitchEvent) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.consecutiveFailures++
	if primaryErr != nil {
		s.lastError = primaryErr.Error()
		t := now
		s.lastErrorAt = &t
	}
	if wasProbe {
		s.probing = false
		s.usingSecondary = true
		s.cooldownUntil = now.Add(cfg.cooldown)
		return true, nil
	}
	if s.usingSecondary {
		return true, nil
	}
	if s.consecutiveFailures >= cfg.failThreshold {
		s.usingSecondary = true
		s.cooldownUntil = now.Add(cfg.cooldown)
		t := now
		s.lastSwitchAt = &t
		s.lastSwitchReason = primaryErr.Error()
		return true, &SwitchEvent{
			Name:                cfg.name,
			From:                cfg.primaryName,
			To:                  cfg.secondaryName,
			Reason:              primaryErr.Error(),
			ConsecutiveFailures: s.consecutiveFailures,
		}
	}
	return false, nil
}

func (s *failoverState) clearProbe() {
	s.mu.Lock()
	s.probing = false
	s.mu.Unlock()
}

func executeFallback[T any](
	ctx context.Context,
	rawCfg failoverConfig,
	state *failoverState,
	callPrimary func(context.Context) (T, error),
	callSecondary func(context.Context) (T, error),
) (T, error) {
	cfg := rawCfg.normalized()
	now := cfg.now()
	decision := state.decide(now)

	if decision == routeSecondary {
		return callSecondary(ctx)
	}

	wasProbe := decision == routeProbePrimary
	probeHandled := false
	if wasProbe {
		defer func() {
			if !probeHandled {
				state.clearProbe()
			}
		}()
	}

	val, primaryErr := callPrimary(ctx)
	if primaryErr == nil {
		event := state.onPrimarySuccess(cfg, wasProbe)
		probeHandled = true
		if event != nil && cfg.onSwitch != nil {
			cfg.onSwitch(ctx, *event)
		}
		return val, nil
	}

	useSecondary, event := state.onPrimaryFailure(cfg, cfg.now(), primaryErr, wasProbe)
	probeHandled = true
	if event != nil && cfg.onSwitch != nil {
		cfg.onSwitch(ctx, *event)
	}
	if !useSecondary {
		var zero T
		return zero, primaryErr
	}

	secVal, secondaryErr := callSecondary(ctx)
	if secondaryErr != nil {
		var zero T
		return zero, fmt.Errorf("%s failed: %w; %s failed: %w", cfg.primaryName, primaryErr, cfg.secondaryName, secondaryErr)
	}
	return secVal, nil
}
