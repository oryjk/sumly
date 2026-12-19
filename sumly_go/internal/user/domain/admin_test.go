package domain

import (
	"errors"
	"strings"
	"testing"
	"unicode/utf8"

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
			want:   AdminListFilter{Member: "all", Status: "all", Provider: "all", UserType: "all", Channel: "all", Holdings: "all", Sort: "created_desc", Limit: 20},
		},
		{
			name:   "member normalized",
			filter: AdminListFilter{Member: " GRANTED "},
			want:   AdminListFilter{Member: "granted", Status: "all", Provider: "all", UserType: "all", Channel: "all", Holdings: "all", Sort: "created_desc", Limit: 20},
		},
		{
			name:   "status and provider normalized",
			filter: AdminListFilter{Status: " Active ", Provider: " WeChat "},
			want:   AdminListFilter{Member: "all", Status: "active", Provider: "wechat", UserType: "all", Channel: "all", Holdings: "all", Sort: "created_desc", Limit: 20},
		},
		{
			name:   "new filters and sort normalized",
			filter: AdminListFilter{UserType: " REAL ", Channel: " AppStore ", Holdings: " YES ", Sort: " Active_Desc "},
			want:   AdminListFilter{Member: "all", Status: "all", Provider: "all", UserType: "real", Channel: "appstore", Holdings: "yes", Sort: "active_desc", Limit: 20},
		},
		{
			name:   "channel unknown holdings no and sort holdings_desc",
			filter: AdminListFilter{UserType: "internal", Channel: "unknown", Holdings: "no", Sort: "holdings_desc"},
			want:   AdminListFilter{Member: "all", Status: "all", Provider: "all", UserType: "internal", Channel: "unknown", Holdings: "no", Sort: "holdings_desc", Limit: 20},
		},
		{
			name:   "query trimmed",
			filter: AdminListFilter{Query: "  阿甲  "},
			want:   AdminListFilter{Member: "all", Status: "all", Provider: "all", UserType: "all", Channel: "all", Holdings: "all", Sort: "created_desc", Query: "阿甲", Limit: 20},
		},
		{
			name:   "whitespace only query",
			filter: AdminListFilter{Query: "   "},
			want:   AdminListFilter{Member: "all", Status: "all", Provider: "all", UserType: "all", Channel: "all", Holdings: "all", Sort: "created_desc", Limit: 20},
		},
		{
			name:   "query of exactly 64 characters",
			filter: AdminListFilter{Query: strings.Repeat("a", 64)},
			want:   AdminListFilter{Member: "all", Status: "all", Provider: "all", UserType: "all", Channel: "all", Holdings: "all", Sort: "created_desc", Query: strings.Repeat("a", 64), Limit: 20},
		},
		{
			name:   "query of exactly 64 multibyte characters",
			filter: AdminListFilter{Query: strings.Repeat("词", 64)},
			want:   AdminListFilter{Member: "all", Status: "all", Provider: "all", UserType: "all", Channel: "all", Holdings: "all", Sort: "created_desc", Query: strings.Repeat("词", 64), Limit: 20},
		},
		{
			name:   "limit and offset preserved",
			filter: AdminListFilter{Limit: 100, Offset: 40},
			want:   AdminListFilter{Member: "all", Status: "all", Provider: "all", UserType: "all", Channel: "all", Holdings: "all", Sort: "created_desc", Limit: 100, Offset: 40},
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
		{name: "user_type not in enum", filter: AdminListFilter{UserType: "vip"}},
		{name: "channel not in enum", filter: AdminListFilter{Channel: "web"}},
		{name: "holdings not in enum", filter: AdminListFilter{Holdings: "maybe"}},
		{name: "sort not in enum", filter: AdminListFilter{Sort: "random"}},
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

// 数据库拒绝无法编码的字符串（SQLSTATE 22021，落到接口上是 500），这类搜索词必须在进仓库之前
// 拦下为校验错误；搜索词可能是完整的手机号或 openid，文案里不能回显它。
func TestNormalizeAdminListFilterRejectsUnencodableQueryWithoutEchoingIt(t *testing.T) {
	cases := []struct {
		name  string
		query string
	}{
		{name: "NUL byte", query: "138\x0000000001"},
		{name: "invalid UTF-8 byte", query: "138\xff00000001"},
		{name: "truncated multibyte character", query: "阿\xE9"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got, err := NormalizeAdminListFilter(AdminListFilter{Query: tc.query})
			if !errors.Is(err, sharederror.ErrValidation) {
				t.Fatalf("NormalizeAdminListFilter(%q) expected validation error, got %v", tc.query, err)
			}
			if got != (AdminListFilter{}) {
				t.Fatalf("NormalizeAdminListFilter(%q) = %+v on error, want the zero AdminListFilter", tc.query, got)
			}
			if message := err.Error(); strings.Contains(message, "138") || strings.Contains(message, "00000001") ||
				strings.Contains(message, "阿") || strings.ContainsRune(message, 0) || !utf8.ValidString(message) {
				t.Fatalf("error message %q echoes the rejected query", message)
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
		// 认证模块把手机身份的 subject 规范成 +86 加 11 位，这是库里的真实形状。
		{name: "country code and separators", phone: "+86 138 1234 5678", want: "138****5678"},
		{name: "normalized E.164 subject", phone: "+8613800000001", want: "138****0001"},
		{name: "13 digits without the 86 country code", phone: "1234567890123", want: "123****0123"},
		{name: "12 digits starting with 86 are not a country code", phone: "861234567890", want: "861****7890"},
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
		{name: "phone", provider: "phone", subject: "+86 138 1234 5678", want: "138****5678"},
		{name: "phone with a normalized E.164 subject", provider: "phone", subject: "+8613800000001", want: "138****0001"},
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
			name:  "phone with the country code",
			phone: "+8613812345678",
			email: "alice@example.com",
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

func TestParseClientChannel(t *testing.T) {
	valid := []struct {
		raw  string
		want ClientChannel
	}{
		{"appstore", ClientChannelAppStore},
		{"  AppStore \t", ClientChannelAppStore},
		{"testflight", ClientChannelTestFlight},
		{"TESTFLIGHT", ClientChannelTestFlight},
		{"debug", ClientChannelDebug},
		{" Debug ", ClientChannelDebug},
	}
	for _, tc := range valid {
		got, ok := ParseClientChannel(tc.raw)
		if !ok || got != tc.want {
			t.Fatalf("ParseClientChannel(%q) = (%q, %v), want (%q, true)", tc.raw, got, ok, tc.want)
		}
	}
	for _, raw := range []string{"", "   ", "unknown", "beta", "enterprise", "app_store", "debug\x00"} {
		if got, ok := ParseClientChannel(raw); ok || got != "" {
			t.Fatalf("ParseClientChannel(%q) = (%q, %v), want (\"\", false)", raw, got, ok)
		}
	}
}

func TestResolveUserTypePriority(t *testing.T) {
	normal := UserTypeNormal
	internal := UserTypeInternal
	chDebug := ClientChannelDebug
	chAppStore := ClientChannelAppStore

	cases := []struct {
		name         string
		manual       *UserType
		openID       string
		firstChannel *ClientChannel
		wantType     UserType
		wantSource   UserTypeSource
	}{
		{
			name:         "manual overrides dev openid and debug channel",
			manual:       &normal,
			openID:       "dev-alice",
			firstChannel: &chDebug,
			wantType:     UserTypeNormal,
			wantSource:   UserTypeSourceManual,
		},
		{
			name:         "manual internal",
			manual:       &internal,
			openID:       "native-1",
			firstChannel: &chAppStore,
			wantType:     UserTypeInternal,
			wantSource:   UserTypeSourceManual,
		},
		{
			name:         "dev openid beats debug channel",
			openID:       "dev-local-1",
			firstChannel: &chDebug,
			wantType:     UserTypeTest,
			wantSource:   UserTypeSourceAutoDev,
		},
		{
			name:         "debug first channel classifies as test auto_debug",
			openID:       "native-2",
			firstChannel: &chDebug,
			wantType:     UserTypeTest,
			wantSource:   UserTypeSourceAutoDebug,
		},
		{
			name:         "appstore channel defaults to normal",
			openID:       "native-3",
			firstChannel: &chAppStore,
			wantType:     UserTypeNormal,
			wantSource:   UserTypeSourceDefault,
		},
		{
			name:       "no signals defaults to normal",
			openID:     "wx-openid-1",
			wantType:   UserTypeNormal,
			wantSource: UserTypeSourceDefault,
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			gotType, gotSource := ResolveUserType(tc.manual, tc.openID, tc.firstChannel)
			if gotType != tc.wantType || gotSource != tc.wantSource {
				t.Fatalf("ResolveUserType() = (%s, %s), want (%s, %s)", gotType, gotSource, tc.wantType, tc.wantSource)
			}
		})
	}
}

func TestNormalizeAdminProfileAndStatusValidation(t *testing.T) {
	for _, tc := range []struct {
		raw  string
		want UserType
	}{
		{"normal", UserTypeNormal},
		{" INTERNAL ", UserTypeInternal},
		{"Test", UserTypeTest},
	} {
		got, err := NormalizeAdminUserType(tc.raw)
		if err != nil || got != tc.want {
			t.Fatalf("NormalizeAdminUserType(%q) = (%q, %v), want (%q, nil)", tc.raw, got, err, tc.want)
		}
	}
	for _, raw := range []string{"", "real", "all", "vip"} {
		if _, err := NormalizeAdminUserType(raw); !errors.Is(err, sharederror.ErrValidation) {
			t.Fatalf("NormalizeAdminUserType(%q) expected validation error, got %v", raw, err)
		}
	}

	if got, err := NormalizeAdminNote("  " + strings.Repeat("备", 200) + "  "); err != nil || utf8.RuneCountInString(got) != 200 {
		t.Fatalf("NormalizeAdminNote(200 runes) = (%d runes, %v)", utf8.RuneCountInString(got), err)
	}
	if got, err := NormalizeAdminNote("   "); err != nil || got != "" {
		t.Fatalf("NormalizeAdminNote(blank) = (%q, %v), want empty string", got, err)
	}
	for _, bad := range []string{strings.Repeat("备", 201), "bad\x00note", "bad\xffutf8"} {
		if _, err := NormalizeAdminNote(bad); !errors.Is(err, sharederror.ErrValidation) {
			t.Fatalf("NormalizeAdminNote(%q) expected validation error, got %v", bad, err)
		}
	}

	status, reason, err := NormalizeAdminStatusChange(" FROZEN ", "  风控冻结  ")
	if err != nil || status != StatusFrozen || reason != "风控冻结" {
		t.Fatalf("NormalizeAdminStatusChange() = (%q, %q, %v)", status, reason, err)
	}
	if _, _, err := NormalizeAdminStatusChange("active", strings.Repeat("因", 200)); err != nil {
		t.Fatalf("NormalizeAdminStatusChange(200 runes) unexpected error: %v", err)
	}
	for _, tc := range []struct {
		status string
		reason string
	}{
		{"deleted", "原因"},
		{"frozen", ""},
		{"frozen", "   "},
		{"frozen", strings.Repeat("因", 201)},
		{"active", "bad\x00reason"},
		{"active", "bad\xffutf8"},
	} {
		if _, _, err := NormalizeAdminStatusChange(tc.status, tc.reason); !errors.Is(err, sharederror.ErrValidation) {
			t.Fatalf("NormalizeAdminStatusChange(%q, %q) expected validation error, got %v", tc.status, tc.reason, err)
		}
	}
}

func TestTruncateContentPreview(t *testing.T) {
	if got := TruncateContentPreview("  短反馈  ", 120); got != "短反馈" {
		t.Fatalf("TruncateContentPreview(short) = %q", got)
	}
	long := strings.Repeat("金", 150)
	got := TruncateContentPreview(long, 120)
	if utf8.RuneCountInString(got) != 120 || got != strings.Repeat("金", 120) {
		t.Fatalf("TruncateContentPreview(long) len = %d", utf8.RuneCountInString(got))
	}
}
