package domain

import (
	"errors"
	"strings"
	"testing"

	sharederror "gitee.com/oryjk/sumly/sumly_go/internal/shared/domain"
)

func TestNormalizeAdminListFilter(t *testing.T) {
	valid := []struct {
		name   string
		filter AdminListFilter
		want   AdminListFilter
	}{
		{
			name:   "empty filter",
			filter: AdminListFilter{},
			want:   AdminListFilter{Member: "all", Status: "all", Provider: "all", Limit: 20},
		},
		{
			name:   "member normalized",
			filter: AdminListFilter{Member: " GRANTED "},
			want:   AdminListFilter{Member: "granted", Status: "all", Provider: "all", Limit: 20},
		},
		{
			name:   "status and provider normalized",
			filter: AdminListFilter{Status: " Active ", Provider: " WeChat "},
			want:   AdminListFilter{Member: "all", Status: "active", Provider: "wechat", Limit: 20},
		},
		{
			name:   "query trimmed",
			filter: AdminListFilter{Query: "  阿甲  "},
			want:   AdminListFilter{Member: "all", Status: "all", Provider: "all", Query: "阿甲", Limit: 20},
		},
		{
			name:   "whitespace only query",
			filter: AdminListFilter{Query: "   "},
			want:   AdminListFilter{Member: "all", Status: "all", Provider: "all", Limit: 20},
		},
		{
			name:   "query of exactly 64 characters",
			filter: AdminListFilter{Query: strings.Repeat("a", 64)},
			want:   AdminListFilter{Member: "all", Status: "all", Provider: "all", Query: strings.Repeat("a", 64), Limit: 20},
		},
		{
			name:   "query of exactly 64 multibyte characters",
			filter: AdminListFilter{Query: strings.Repeat("词", 64)},
			want:   AdminListFilter{Member: "all", Status: "all", Provider: "all", Query: strings.Repeat("词", 64), Limit: 20},
		},
		{
			name:   "limit and offset preserved",
			filter: AdminListFilter{Limit: 100, Offset: 40},
			want:   AdminListFilter{Member: "all", Status: "all", Provider: "all", Limit: 100, Offset: 40},
		},
	}
	for _, tc := range valid {
		t.Run(tc.name, func(t *testing.T) {
			got, err := NormalizeAdminListFilter(tc.filter)
			if err != nil {
				t.Fatalf("NormalizeAdminListFilter(%+v) unexpected error: %v", tc.filter, err)
			}
			if got != tc.want {
				t.Fatalf("NormalizeAdminListFilter(%+v) = %+v, want %+v", tc.filter, got, tc.want)
			}
		})
	}

	invalid := []struct {
		name   string
		filter AdminListFilter
	}{
		{name: "member not in enum", filter: AdminListFilter{Member: "maybe"}},
		{name: "status not in enum", filter: AdminListFilter{Status: "deleted"}},
		{name: "provider not in enum", filter: AdminListFilter{Provider: "twitter"}},
		{name: "query of 65 characters", filter: AdminListFilter{Query: strings.Repeat("a", 65)}},
		{name: "query of 65 multibyte characters", filter: AdminListFilter{Query: strings.Repeat("词", 65)}},
		{name: "limit over max", filter: AdminListFilter{Limit: 101}},
		{name: "negative limit", filter: AdminListFilter{Limit: -1}},
		{name: "negative offset", filter: AdminListFilter{Offset: -1}},
	}
	for _, tc := range invalid {
		t.Run(tc.name, func(t *testing.T) {
			got, err := NormalizeAdminListFilter(tc.filter)
			if !errors.Is(err, sharederror.ErrValidation) {
				t.Fatalf("NormalizeAdminListFilter(%+v) expected validation error, got %v", tc.filter, err)
			}
			if got != (AdminListFilter{}) {
				t.Fatalf("NormalizeAdminListFilter(%+v) = %+v on error, want the zero AdminListFilter", tc.filter, got)
			}
		})
	}
}

func TestMaskPhone(t *testing.T) {
	cases := []struct {
		name  string
		phone string
		want  string
	}{
		{name: "mobile number", phone: "13812345678", want: "138****5678"},
		{name: "country code and separators", phone: "+86 138 1234 5678", want: "861****5678"},
		{name: "exactly 8 digits", phone: "12345678", want: "123****5678"},
		{name: "7 digits", phone: "1234567", want: "****"},
		{name: "6 digits", phone: "123456", want: "****"},
		{name: "too short", phone: "123", want: "****"},
		{name: "empty", phone: "", want: ""},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := MaskPhone(tc.phone); got != tc.want {
				t.Fatalf("MaskPhone(%q) = %q, want %q", tc.phone, got, tc.want)
			}
		})
	}
}

func TestMaskEmail(t *testing.T) {
	cases := []struct {
		name  string
		email string
		want  string
	}{
		{name: "local part keeps first character", email: "alice@example.com", want: "a***@example.com"},
		{name: "local part of two characters", email: "ab@example.com", want: "a***@example.com"},
		{name: "single character local part", email: "a@example.com", want: "***@example.com"},
		{name: "multibyte local part keeps first character", email: "小明@example.com", want: "小***@example.com"},
		{name: "single multibyte character local part", email: "小@example.com", want: "***@example.com"},
		{name: "multiple at signs split at the last one", email: "alice@bob@example.com", want: "a***@example.com"},
		{name: "without at sign", email: "not-an-email", want: "****mail"},
		{name: "empty", email: "", want: ""},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := MaskEmail(tc.email); got != tc.want {
				t.Fatalf("MaskEmail(%q) = %q, want %q", tc.email, got, tc.want)
			}
		})
	}
}

func TestMaskOpaque(t *testing.T) {
	cases := []struct {
		name  string
		value string
		want  string
	}{
		{name: "keeps last four", value: "oX7abcd1234", want: "****1234"},
		{name: "exactly 5 characters", value: "abcde", want: "****bcde"},
		{name: "exactly 4 characters", value: "abcd", want: "****"},
		{name: "shorter than 4 characters", value: "ab", want: "****"},
		{name: "4 multibyte characters", value: "小明小红", want: "****"},
		{name: "empty", value: "", want: ""},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := MaskOpaque(tc.value); got != tc.want {
				t.Fatalf("MaskOpaque(%q) = %q, want %q", tc.value, got, tc.want)
			}
		})
	}
}

func TestMaskIdentity(t *testing.T) {
	cases := []struct {
		name     string
		provider string
		subject  string
		want     string
	}{
		{name: "phone", provider: "phone", subject: "+86 138 1234 5678", want: "861****5678"},
		{name: "email", provider: "email", subject: "alice@example.com", want: "a***@example.com"},
		{name: "wechat", provider: "wechat", subject: "wx-openid-c-0001", want: "****0001"},
		{name: "apple", provider: "apple", subject: "apple-sub-b-0001", want: "****0001"},
		{name: "google", provider: "google", subject: "google-sub-d-0001", want: "****0001"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := MaskIdentity(tc.provider, tc.subject); got != tc.want {
				t.Fatalf("MaskIdentity(%q, %q) = %q, want %q", tc.provider, tc.subject, got, tc.want)
			}
		})
	}
}

func TestContactMasked(t *testing.T) {
	cases := []struct {
		name  string
		phone string
		email string
		want  string
	}{
		{
			name:  "both prefers phone",
			phone: "13812345678",
			email: "alice@example.com",
			want:  "138****5678",
		},
		{
			name:  "only phone",
			phone: "13812345678",
			want:  "138****5678",
		},
		{
			name:  "only email",
			email: "alice@example.com",
			want:  "a***@example.com",
		},
		{
			name:  "phone without digits falls back to email",
			phone: "--",
			email: "alice@example.com",
			want:  "a***@example.com",
		},
		{
			name: "neither",
			want: "",
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := ContactMasked(tc.phone, tc.email); got != tc.want {
				t.Fatalf("ContactMasked(%q, %q) = %q, want %q", tc.phone, tc.email, got, tc.want)
			}
		})
	}
}
