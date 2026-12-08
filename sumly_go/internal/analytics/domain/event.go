package domain

import (
	"fmt"
	"regexp"
	"strings"
	"unicode/utf8"

	sharederror "gitee.com/oryjk/sumly/sumly_go/internal/shared/domain"
)

type EventName string

const (
	EventAppOpen                  EventName = "app_open"
	EventHoldingCreated           EventName = "holding_created"
	EventCalculatorOpened         EventName = "calculator_opened"
	EventCalculatorSavedToHolding EventName = "calculator_saved_to_holding"
	EventAlertEnabled             EventName = "alert_enabled"
	EventShareCardTapped          EventName = "share_card_tapped"
	EventPaywallImpression        EventName = "paywall_impression"
	EventPaywallPlanSelect        EventName = "paywall_plan_select"
	EventPaywallPurchaseStart     EventName = "paywall_purchase_start"
	EventPaywallPurchaseSuccess   EventName = "paywall_purchase_success"
	EventPaywallDismiss           EventName = "paywall_dismiss"
)

type Platform string

const (
	PlatformIOS     Platform = "ios"
	PlatformAndroid Platform = "android"
	PlatformMini    Platform = "mini"
	PlatformH5      Platform = "h5"
)

const (
	MaxAppVersionRunes = 32
	MaxLanguageRunes   = 16
	MaxPropsEntries    = 8
	MaxPropKeyLength   = 32
	MaxPropValueRunes  = 64

	DefaultSummaryDays = 7
	MinSummaryDays     = 1
	MaxSummaryDays     = 90
)

var (
	uuidPattern    = regexp.MustCompile(`^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$`)
	propKeyPattern = regexp.MustCompile(`^[a-z0-9_]+$`)
)

type Event struct {
	InstallID  string
	EventName  EventName
	Platform   Platform
	AppVersion string
	Language   string
	Props      map[string]string
}

type EventSummaryItem struct {
	Event          EventName
	Count          int64
	UniqueInstalls int64
}

type Summary struct {
	Days           int
	TotalEvents    int64
	UniqueInstalls int64
	ByEvent        []EventSummaryItem
}

func ParseEventName(raw string) (EventName, error) {
	name := EventName(strings.TrimSpace(raw))
	switch name {
	case EventAppOpen,
		EventHoldingCreated,
		EventCalculatorOpened,
		EventCalculatorSavedToHolding,
		EventAlertEnabled,
		EventShareCardTapped,
		EventPaywallImpression,
		EventPaywallPlanSelect,
		EventPaywallPurchaseStart,
		EventPaywallPurchaseSuccess,
		EventPaywallDismiss:
		return name, nil
	default:
		return "", sharederror.New(sharederror.KindValidation, "invalid event name")
	}
}

func ParsePlatform(raw string) (Platform, error) {
	platform := Platform(strings.TrimSpace(raw))
	switch platform {
	case PlatformIOS, PlatformAndroid, PlatformMini, PlatformH5:
		return platform, nil
	default:
		return "", sharederror.New(sharederror.KindValidation, "invalid platform")
	}
}

func ValidateInstallID(raw string) (string, error) {
	trimmed := strings.TrimSpace(raw)
	if !uuidPattern.MatchString(trimmed) {
		return "", sharederror.New(sharederror.KindValidation, "install_id must be a valid UUID")
	}
	return strings.ToLower(trimmed), nil
}

func ValidateAppVersion(raw string) (string, error) {
	trimmed := strings.TrimSpace(raw)
	if utf8.RuneCountInString(trimmed) > MaxAppVersionRunes {
		return "", sharederror.New(sharederror.KindValidation, fmt.Sprintf("app_version must not exceed %d characters", MaxAppVersionRunes))
	}
	return trimmed, nil
}

func ValidateLanguage(raw string) (string, error) {
	trimmed := strings.TrimSpace(raw)
	if utf8.RuneCountInString(trimmed) > MaxLanguageRunes {
		return "", sharederror.New(sharederror.KindValidation, fmt.Sprintf("language must not exceed %d characters", MaxLanguageRunes))
	}
	return trimmed, nil
}

func ValidateProps(raw map[string]string) (map[string]string, error) {
	if len(raw) == 0 {
		return map[string]string{}, nil
	}
	if len(raw) > MaxPropsEntries {
		return nil, sharederror.New(sharederror.KindValidation, fmt.Sprintf("props must not exceed %d entries", MaxPropsEntries))
	}
	out := make(map[string]string, len(raw))
	for key, val := range raw {
		if len(key) == 0 || len(key) > MaxPropKeyLength || !propKeyPattern.MatchString(key) {
			return nil, sharederror.New(sharederror.KindValidation, "invalid props key")
		}
		if utf8.RuneCountInString(val) > MaxPropValueRunes {
			return nil, sharederror.New(sharederror.KindValidation, fmt.Sprintf("props value for %q must not exceed %d characters", key, MaxPropValueRunes))
		}
		out[key] = val
	}
	return out, nil
}

func NewEvent(installID, eventName, platform, appVersion, language string, props map[string]string) (Event, error) {
	validInstallID, err := ValidateInstallID(installID)
	if err != nil {
		return Event{}, err
	}
	validEvent, err := ParseEventName(eventName)
	if err != nil {
		return Event{}, err
	}
	validPlatform, err := ParsePlatform(platform)
	if err != nil {
		return Event{}, err
	}
	validVersion, err := ValidateAppVersion(appVersion)
	if err != nil {
		return Event{}, err
	}
	validLanguage, err := ValidateLanguage(language)
	if err != nil {
		return Event{}, err
	}
	validProps, err := ValidateProps(props)
	if err != nil {
		return Event{}, err
	}
	return Event{
		InstallID:  validInstallID,
		EventName:  validEvent,
		Platform:   validPlatform,
		AppVersion: validVersion,
		Language:   validLanguage,
		Props:      validProps,
	}, nil
}

func ClampSummaryDays(days int) int {
	if days < MinSummaryDays {
		return MinSummaryDays
	}
	if days > MaxSummaryDays {
		return MaxSummaryDays
	}
	return days
}
