package domain

import (
	"encoding/json"
	"errors"
	"strings"
	"testing"

	sharederror "gitee.com/oryjk/sumly/sumly_go/internal/shared/domain"
)

func TestDefaultMembershipPaywallConfigIsFailClosed(t *testing.T) {
	cfg := DefaultMembershipPaywallConfig()
	if !cfg.MacroRequiresMembership {
		t.Fatal("expected macro_requires_membership default to be true")
	}
	if !cfg.ChanlunRequiresMembership {
		t.Fatal("expected chanlun_requires_membership default to be true")
	}
	if !cfg.ProFeaturesGateEnabled {
		t.Fatal("expected pro_features_gate_enabled default to be true")
	}
	if !cfg.OnboardingPaywallEnabled {
		t.Fatal("expected onboarding_paywall_enabled default to be true")
	}
	if !cfg.MembershipEntryVisible {
		t.Fatal("expected membership_entry_visible default to be true")
	}
	if cfg.FreeAccessNotice != "" {
		t.Fatalf("expected empty free_access_notice, got %q", cfg.FreeAccessNotice)
	}
}

func TestValidateKey(t *testing.T) {
	valid := []string{"membership_paywall", "feature.v2-flag", "a", "0_test"}
	for _, key := range valid {
		got, err := ValidateKey(key)
		if err != nil || got != key {
			t.Fatalf("ValidateKey(%q) = (%q, %v), want (%q, nil)", key, got, err, key)
		}
	}

	invalid := []string{
		"",
		"   ",
		"Membership_Paywall",
		"_leading_underscore",
		"../etc/passwd",
		"a/b",
		"with space",
		"audit-logs",
		strings.Repeat("a", MaxConfigKeyLength+1),
	}
	for _, key := range invalid {
		if _, err := ValidateKey(key); !errors.Is(err, sharederror.ErrValidation) {
			t.Fatalf("ValidateKey(%q) expected validation error, got %v", key, err)
		}
	}
}

func TestValidateMembershipPaywall(t *testing.T) {
	t.Run("valid payload trims notice and defaults omitted flags to true", func(t *testing.T) {
		raw := json.RawMessage(`{"chanlun_requires_membership": false, "membership_entry_visible": true, "free_access_notice": "  限时免费开放中  "}`)
		cfg, normalized, err := ValidateMembershipPaywall(raw)
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		if !cfg.MacroRequiresMembership ||
			cfg.ChanlunRequiresMembership ||
			!cfg.ProFeaturesGateEnabled ||
			!cfg.OnboardingPaywallEnabled ||
			!cfg.MembershipEntryVisible ||
			cfg.FreeAccessNotice != "限时免费开放中" {
			t.Fatalf("unexpected cfg: %+v", cfg)
		}
		normStr := string(normalized)
		for _, wantSubstr := range []string{
			`"macro_requires_membership":true`,
			`"pro_features_gate_enabled":true`,
			`"onboarding_paywall_enabled":true`,
			`"free_access_notice":"限时免费开放中"`,
		} {
			if !strings.Contains(normStr, wantSubstr) {
				t.Fatalf("expected normalized json to contain %s, got: %s", wantSubstr, normStr)
			}
		}
	})

	t.Run("explicit false flags preserved in normalized json", func(t *testing.T) {
		raw := json.RawMessage(`{"macro_requires_membership": false, "chanlun_requires_membership": false, "pro_features_gate_enabled": false, "onboarding_paywall_enabled": false, "membership_entry_visible": false}`)
		cfg, normalized, err := ValidateMembershipPaywall(raw)
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		if cfg.MacroRequiresMembership ||
			cfg.ChanlunRequiresMembership ||
			cfg.ProFeaturesGateEnabled ||
			cfg.OnboardingPaywallEnabled ||
			cfg.MembershipEntryVisible {
			t.Fatalf("unexpected cfg: %+v", cfg)
		}
		normStr := string(normalized)
		for _, wantSubstr := range []string{
			`"macro_requires_membership":false`,
			`"pro_features_gate_enabled":false`,
			`"onboarding_paywall_enabled":false`,
		} {
			if !strings.Contains(normStr, wantSubstr) {
				t.Fatalf("expected normalized json to contain %s, got: %s", wantSubstr, normStr)
			}
		}
	})

	t.Run("individual new flag false preserves sibling default true", func(t *testing.T) {
		rawProOff := json.RawMessage(`{"chanlun_requires_membership": true, "pro_features_gate_enabled": false, "membership_entry_visible": true}`)
		cfgProOff, normProOff, err := ValidateMembershipPaywall(rawProOff)
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		if cfgProOff.ProFeaturesGateEnabled || !cfgProOff.OnboardingPaywallEnabled {
			t.Fatalf("unexpected cfg for pro_features_gate_enabled=false: %+v", cfgProOff)
		}
		if !strings.Contains(string(normProOff), `"pro_features_gate_enabled":false`) ||
			!strings.Contains(string(normProOff), `"onboarding_paywall_enabled":true`) {
			t.Fatalf("unexpected normalized json: %s", string(normProOff))
		}

		rawOnboardingOff := json.RawMessage(`{"chanlun_requires_membership": true, "onboarding_paywall_enabled": false, "membership_entry_visible": true}`)
		cfgOnboardingOff, normOnboardingOff, err := ValidateMembershipPaywall(rawOnboardingOff)
		if err != nil {
			t.Fatalf("unexpected error: %v", err)
		}
		if !cfgOnboardingOff.ProFeaturesGateEnabled || cfgOnboardingOff.OnboardingPaywallEnabled {
			t.Fatalf("unexpected cfg for onboarding_paywall_enabled=false: %+v", cfgOnboardingOff)
		}
		if !strings.Contains(string(normOnboardingOff), `"pro_features_gate_enabled":true`) ||
			!strings.Contains(string(normOnboardingOff), `"onboarding_paywall_enabled":false`) {
			t.Fatalf("unexpected normalized json: %s", string(normOnboardingOff))
		}
	})

	t.Run("exact 120 chinese runes allowed", func(t *testing.T) {
		notice := strings.Repeat("免", MaxFreeAccessNoticeRunes)
		raw := json.RawMessage(`{"chanlun_requires_membership": false, "membership_entry_visible": false, "free_access_notice": "  ` + notice + `  "}`)
		cfg, _, err := ValidateMembershipPaywall(raw)
		if err != nil {
			t.Fatalf("expected 120 runes to pass, got %v", err)
		}
		if cfg.FreeAccessNotice != notice {
			t.Fatalf("unexpected notice length: %d", len([]rune(cfg.FreeAccessNotice)))
		}
	})

	t.Run("121 chinese runes rejected", func(t *testing.T) {
		notice := strings.Repeat("免", MaxFreeAccessNoticeRunes+1)
		raw := json.RawMessage(`{"chanlun_requires_membership": false, "membership_entry_visible": false, "free_access_notice": "` + notice + `"}`)
		if _, _, err := ValidateMembershipPaywall(raw); !errors.Is(err, sharederror.ErrValidation) {
			t.Fatalf("expected validation error for >120 runes, got %v", err)
		}
	})

	cases := []struct {
		name string
		raw  string
	}{
		{name: "empty", raw: ""},
		{name: "null", raw: "null"},
		{name: "array", raw: "[]"},
		{name: "missing chanlun_requires_membership", raw: `{"membership_entry_visible": true}`},
		{name: "missing membership_entry_visible", raw: `{"chanlun_requires_membership": true}`},
		{name: "wrong type string for bool", raw: `{"chanlun_requires_membership": "true", "membership_entry_visible": true}`},
		{name: "wrong type string for pro_features_gate_enabled", raw: `{"chanlun_requires_membership": true, "pro_features_gate_enabled": "false", "membership_entry_visible": true}`},
		{name: "wrong type number for onboarding_paywall_enabled", raw: `{"chanlun_requires_membership": true, "onboarding_paywall_enabled": 0, "membership_entry_visible": true}`},
		{name: "wrong type number for notice", raw: `{"chanlun_requires_membership": true, "membership_entry_visible": true, "free_access_notice": 123}`},
		{name: "unknown field", raw: `{"chanlun_requires_membership": true, "membership_entry_visible": true, "extra": 1}`},
		{name: "trailing json", raw: `{"chanlun_requires_membership": true, "membership_entry_visible": true} {}`},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if _, _, err := ValidateMembershipPaywall(json.RawMessage(tc.raw)); !errors.Is(err, sharederror.ErrValidation) {
				t.Fatalf("expected validation error for %s, got %v", tc.name, err)
			}
		})
	}
}

func TestValidateConfigValueExtensionKeys(t *testing.T) {
	got, err := ValidateConfigValue("custom_banner", json.RawMessage(`{ "enabled": true, "title": "公告" }`))
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if string(got) != `{"enabled":true,"title":"公告"}` {
		t.Fatalf("unexpected compacted json: %s", string(got))
	}

	for _, invalid := range []string{
		"",
		"null",
		`["not","an","object"]`,
		`"string"`,
		`123`,
		`{broken`,
		`{"a":1}{"b":2}`,
	} {
		if _, err := ValidateConfigValue("custom_banner", json.RawMessage(invalid)); !errors.Is(err, sharederror.ErrValidation) {
			t.Fatalf("expected validation error for %q, got %v", invalid, err)
		}
	}

	oversized := `{"pad":"` + strings.Repeat("x", MaxConfigValueBytes) + `"}`
	if _, err := ValidateConfigValue("custom_banner", json.RawMessage(oversized)); !errors.Is(err, sharederror.ErrValidation) {
		t.Fatalf("expected validation error for >16KB object, got %v", err)
	}
}

func TestDecodeMembershipPaywallOrDefault(t *testing.T) {
	// Missing fields remain safe true
	partial := DecodeMembershipPaywallOrDefault(json.RawMessage(`{"free_access_notice":"  hi  "}`))
	if !partial.MacroRequiresMembership ||
		!partial.ChanlunRequiresMembership ||
		!partial.ProFeaturesGateEnabled ||
		!partial.OnboardingPaywallEnabled ||
		!partial.MembershipEntryVisible ||
		partial.FreeAccessNotice != "hi" {
		t.Fatalf("expected safe defaults for missing booleans, got %+v", partial)
	}

	// Legacy stored JSON missing pro_features_gate_enabled and onboarding_paywall_enabled falls back to true for both
	legacy := DecodeMembershipPaywallOrDefault(json.RawMessage(`{"macro_requires_membership":false,"chanlun_requires_membership":false,"membership_entry_visible":false,"free_access_notice":"限时免费"}`))
	if legacy.MacroRequiresMembership ||
		legacy.ChanlunRequiresMembership ||
		legacy.MembershipEntryVisible ||
		!legacy.ProFeaturesGateEnabled ||
		!legacy.OnboardingPaywallEnabled ||
		legacy.FreeAccessNotice != "限时免费" {
		t.Fatalf("expected legacy json to default new flags to true while preserving existing fields, got %+v", legacy)
	}

	// Explicit false for new fields is honored
	explicitFalse := DecodeMembershipPaywallOrDefault(json.RawMessage(`{"pro_features_gate_enabled":false,"onboarding_paywall_enabled":false}`))
	if explicitFalse.ProFeaturesGateEnabled || explicitFalse.OnboardingPaywallEnabled || !explicitFalse.MacroRequiresMembership {
		t.Fatalf("expected explicit false for new flags and true default for omitted macro flag, got %+v", explicitFalse)
	}

	// Corrupted JSON falls back safely to paid default
	corrupt := DecodeMembershipPaywallOrDefault(json.RawMessage(`{corrupt`))
	if corrupt != DefaultMembershipPaywallConfig() {
		t.Fatalf("expected safe default for corrupt JSON, got %+v", corrupt)
	}
}
