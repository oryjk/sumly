package domain

import (
	"errors"
	"reflect"
	"strings"
	"testing"

	sharederror "gitee.com/oryjk/sumly/sumly_go/internal/shared/domain"
)

func TestParseEventName(t *testing.T) {
	valid := []EventName{
		EventAppOpen,
		EventHoldingCreated,
		EventCalculatorOpened,
		EventCalculatorSavedToHolding,
		EventAlertEnabled,
		EventShareCardTapped,
		EventPaywallImpression,
		EventPaywallPlanSelect,
		EventPaywallPurchaseStart,
		EventPaywallPurchaseSuccess,
		EventPaywallDismiss,
	}
	for _, want := range valid {
		got, err := ParseEventName("  " + string(want) + "  ")
		if err != nil || got != want {
			t.Fatalf("ParseEventName(%q) = (%q, %v), want (%q, nil)", want, got, err, want)
		}
	}

	invalid := []string{"", "   ", "APP_OPEN", "purchase_completed", "holding_deleted", "app_open;drop"}
	for _, raw := range invalid {
		if _, err := ParseEventName(raw); !errors.Is(err, sharederror.ErrValidation) {
			t.Fatalf("ParseEventName(%q) err=%v, want validation error", raw, err)
		}
	}
}

func TestParsePlatform(t *testing.T) {
	valid := []Platform{PlatformIOS, PlatformAndroid, PlatformMini, PlatformH5}
	for _, want := range valid {
		got, err := ParsePlatform(" " + string(want) + " ")
		if err != nil || got != want {
			t.Fatalf("ParsePlatform(%q) = (%q, %v), want (%q, nil)", want, got, err, want)
		}
	}

	invalid := []string{"", "IOS", "web", "macos", "wechat"}
	for _, raw := range invalid {
		if _, err := ParsePlatform(raw); !errors.Is(err, sharederror.ErrValidation) {
			t.Fatalf("ParsePlatform(%q) err=%v, want validation error", raw, err)
		}
	}
}

func TestValidateInstallID(t *testing.T) {
	got, err := ValidateInstallID(" 550E8400-E29B-41D4-A716-446655440000 ")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if got != "550e8400-e29b-41d4-a716-446655440000" {
		t.Fatalf("normalized install_id = %q", got)
	}

	invalid := []string{
		"",
		"not-a-uuid",
		"550e8400e29b41d4a716446655440000",
		"550e8400-e29b-41d4-a716-44665544000g",
		"550e8400-e29b-41d4-a716-4466554400000",
		"{550e8400-e29b-41d4-a716-446655440000}",
	}
	for _, raw := range invalid {
		if _, err := ValidateInstallID(raw); !errors.Is(err, sharederror.ErrValidation) {
			t.Fatalf("ValidateInstallID(%q) err=%v, want validation error", raw, err)
		}
	}
}

func TestValidateAppVersionAndLanguage(t *testing.T) {
	if v, err := ValidateAppVersion(""); err != nil || v != "" {
		t.Fatalf("empty app_version: (%q, %v)", v, err)
	}
	if v, err := ValidateAppVersion(strings.Repeat("1", MaxAppVersionRunes)); err != nil || len(v) != MaxAppVersionRunes {
		t.Fatalf("max app_version: (%q, %v)", v, err)
	}
	if _, err := ValidateAppVersion(strings.Repeat("1", MaxAppVersionRunes+1)); !errors.Is(err, sharederror.ErrValidation) {
		t.Fatalf("too long app_version err=%v", err)
	}

	if l, err := ValidateLanguage(""); err != nil || l != "" {
		t.Fatalf("empty language: (%q, %v)", l, err)
	}
	if l, err := ValidateLanguage(strings.Repeat("a", MaxLanguageRunes)); err != nil || len(l) != MaxLanguageRunes {
		t.Fatalf("max language: (%q, %v)", l, err)
	}
	if _, err := ValidateLanguage(strings.Repeat("a", MaxLanguageRunes+1)); !errors.Is(err, sharederror.ErrValidation) {
		t.Fatalf("too long language err=%v", err)
	}
}

func TestValidateProps(t *testing.T) {
	empty, err := ValidateProps(nil)
	if err != nil || empty == nil || len(empty) != 0 {
		t.Fatalf("nil props = (%v, %v)", empty, err)
	}

	input := map[string]string{
		"source":     "cold_start",
		"entry_tab":  "holdings",
		"k_123":      strings.Repeat("中", MaxPropValueRunes),
		"empty_val":  "",
		"k5":         "v5",
		"k6":         "v6",
		"k7":         "v7",
		"k8_max_len": "v8",
	}
	got, err := ValidateProps(input)
	if err != nil || len(got) != 8 {
		t.Fatalf("valid 8 props = (%v, %v)", got, err)
	}
	input["source"] = "mutated"
	if got["source"] != "cold_start" {
		t.Fatalf("expected defensive copy of props")
	}

	// 9 entries rejected
	tooMany := map[string]string{
		"k1": "1", "k2": "2", "k3": "3", "k4": "4",
		"k5": "5", "k6": "6", "k7": "7", "k8": "8", "k9": "9",
	}
	if _, err := ValidateProps(tooMany); !errors.Is(err, sharederror.ErrValidation) {
		t.Fatalf("9 props err=%v, want validation error", err)
	}

	// Invalid keys
	badKeys := []string{
		"",
		"UpperCase",
		"has-dash",
		"has space",
		"has.dot",
		strings.Repeat("a", MaxPropKeyLength+1),
	}
	for _, k := range badKeys {
		if _, err := ValidateProps(map[string]string{k: "ok"}); !errors.Is(err, sharederror.ErrValidation) {
			t.Fatalf("bad key %q err=%v, want validation error", k, err)
		}
	}

	// Valid max key length
	if _, err := ValidateProps(map[string]string{strings.Repeat("a", MaxPropKeyLength): "ok"}); err != nil {
		t.Fatalf("max key length unexpected error: %v", err)
	}

	// Value too long
	if _, err := ValidateProps(map[string]string{"note": strings.Repeat("x", MaxPropValueRunes+1)}); !errors.Is(err, sharederror.ErrValidation) {
		t.Fatalf("long value err=%v, want validation error", err)
	}
}

func TestNewEventAndClampSummaryDays(t *testing.T) {
	ev, err := NewEvent(
		"550E8400-E29B-41D4-A716-446655440000",
		"calculator_saved_to_holding",
		"ios",
		"1.0.7",
		"zh-Hans",
		map[string]string{"mode": "domestic"},
	)
	if err != nil {
		t.Fatalf("NewEvent failed: %v", err)
	}
	if ev.InstallID != "550e8400-e29b-41d4-a716-446655440000" ||
		ev.EventName != EventCalculatorSavedToHolding ||
		ev.Platform != PlatformIOS ||
		ev.AppVersion != "1.0.7" ||
		ev.Language != "zh-Hans" ||
		ev.Props["mode"] != "domestic" {
		t.Fatalf("unexpected event: %+v", ev)
	}

	for _, tc := range []struct {
		in   int
		want int
	}{
		{-10, 1},
		{0, 1},
		{1, 1},
		{7, 7},
		{90, 90},
		{91, 90},
		{365, 90},
	} {
		if got := ClampSummaryDays(tc.in); got != tc.want {
			t.Fatalf("ClampSummaryDays(%d) = %d, want %d", tc.in, got, tc.want)
		}
	}
}

func TestDomainStructsHaveNoJSONTags(t *testing.T) {
	for _, typ := range []reflect.Type{
		reflect.TypeOf(Event{}),
		reflect.TypeOf(EventSummaryItem{}),
		reflect.TypeOf(Summary{}),
	} {
		for i := 0; i < typ.NumField(); i++ {
			if tag := typ.Field(i).Tag.Get("json"); tag != "" {
				t.Errorf("domain struct %s.%s must not define json tag %q", typ.Name(), typ.Field(i).Name, tag)
			}
		}
	}
}
