package domain

import "testing"

func TestTreasuryLevels(t *testing.T) {
	for n, want := range map[float64]string{0: "low", 24.99: "low", 25: "moderate", 45: "elevated", 65: "high", 80: "extreme", 100: "extreme"} {
		if FiscalLevel(&n) != want {
			t.Fatal(n)
		}
	}
	if FiscalLevel(nil) != "" || RealYieldLevel(nil) != "" {
		t.Fatal("missing")
	}
	for n, want := range map[float64]string{.8: "low", 1: "moderate", 1.8: "high"} {
		if RealYieldLevel(&n) != want {
			t.Fatal(n)
		}
	}
}
