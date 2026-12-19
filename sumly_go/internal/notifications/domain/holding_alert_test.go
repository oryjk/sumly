package domain

import (
	"math"
	"testing"
)

func TestGoldInputRejectsInfNaNAndNegativeTotalCostOverride(t *testing.T) {
	validBase := GoldInput{
		Grams:     10,
		Purity:    0.999,
		UnitPrice: 550,
	}
	if !validBase.Valid() {
		t.Fatal("valid base input rejected")
	}

	posInf := math.Inf(1)
	negInf := math.Inf(-1)
	nan := math.NaN()
	negCost := -1.0
	zeroCost := 0.0

	cases := []struct {
		name  string
		input GoldInput
		want  bool
	}{
		{name: "grams +Inf", input: GoldInput{Grams: posInf, Purity: 1, UnitPrice: 500}, want: false},
		{name: "grams -Inf", input: GoldInput{Grams: negInf, Purity: 1, UnitPrice: 500}, want: false},
		{name: "unit_price +Inf", input: GoldInput{Grams: 10, Purity: 1, UnitPrice: posInf}, want: false},
		{name: "labor_fee NaN", input: GoldInput{Grams: 10, Purity: 1, UnitPrice: 500, LaborFee: nan}, want: false},
		{name: "total_cost_override negative", input: GoldInput{Grams: 10, Purity: 1, UnitPrice: 500, TotalCostOverride: &negCost}, want: false},
		{name: "total_cost_override +Inf", input: GoldInput{Grams: 10, Purity: 1, UnitPrice: 500, TotalCostOverride: &posInf}, want: false},
		{name: "total_cost_override NaN", input: GoldInput{Grams: 10, Purity: 1, UnitPrice: 500, TotalCostOverride: &nan}, want: false},
		{name: "total_cost_override zero", input: GoldInput{Grams: 10, Purity: 1, UnitPrice: 500, TotalCostOverride: &zeroCost}, want: true},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := tc.input.Valid(); got != tc.want {
				t.Fatalf("Valid() = %v, want %v", got, tc.want)
			}
		})
	}
}

func TestValidatedRecordRejectsInfThreshold(t *testing.T) {
	rec := ValidatedRecord{
		RecordID: "33333333-3333-3333-3333-333333333333",
		Input:    GoldInput{Grams: 10, Purity: 1, UnitPrice: 500},
		Alerts: []Alert{{
			ID:        "22222222-2222-2222-2222-222222222222",
			Kind:      AlertPrice,
			Threshold: math.Inf(1),
		}},
	}
	if rec.Valid() {
		t.Fatal("record with +Inf threshold must be rejected")
	}
}
