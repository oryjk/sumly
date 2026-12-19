package domain

import (
	"math"
	"strings"
)

func trim(value string) string  { return strings.TrimSpace(value) }
func lower(value string) string { return strings.ToLower(value) }
func finite(value float64) bool {
	return !math.IsNaN(value) && !math.IsInf(value, 0)
}

// MaxFloat64 是 float64 上界。
const MaxFloat64 = math.MaxFloat64
