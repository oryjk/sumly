package domain

func FiscalLevel(score *float64) string {
	if score == nil || !IsFinite(*score) {
		return ""
	}
	switch {
	case *score < 25:
		return "low"
	case *score < 45:
		return "moderate"
	case *score < 65:
		return "elevated"
	case *score < 80:
		return "high"
	default:
		return "extreme"
	}
}
func RealYieldLevel(rate *float64) string {
	if rate == nil || !IsFinite(*rate) {
		return ""
	}
	if *rate >= 1.8 {
		return "high"
	}
	if *rate <= .8 {
		return "low"
	}
	return "moderate"
}
