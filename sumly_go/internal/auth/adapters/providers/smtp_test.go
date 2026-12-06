package providers

import (
	"io"
	"mime"
	"net/mail"
	"strings"
	"testing"
)

func TestFormatVerificationEmailChineseTemplates(t *testing.T) {
	dec := new(mime.WordDecoder)
	cases := []struct {
		purpose     string
		wantSubject string
		wantAction  string
	}{
		{purpose: "register", wantSubject: "【记金】注册验证码", wantAction: "注册记金账户"},
		{purpose: "reset_password", wantSubject: "【记金】重设密码验证码", wantAction: "重设记金账户密码"},
		{purpose: "link", wantSubject: "【记金】绑定邮箱验证码", wantAction: "绑定记金账户邮箱"},
		{purpose: "other", wantSubject: "【记金】邮箱验证码", wantAction: "验证记金账户邮箱"},
	}

	for _, tc := range cases {
		t.Run(tc.purpose, func(t *testing.T) {
			raw := formatVerificationEmail("support@mail.oryjk.cn", "user@example.com", "861096", tc.purpose)
			msg, err := mail.ReadMessage(strings.NewReader(raw))
			if err != nil {
				t.Fatalf("parse email: %v", err)
			}

			fromAddr, err := mail.ParseAddress(msg.Header.Get("From"))
			if err != nil {
				t.Fatalf("parse From header: %v", err)
			}
			if fromAddr.Name != "记金" || fromAddr.Address != "support@mail.oryjk.cn" {
				t.Fatalf("unexpected From address: %+v", fromAddr)
			}

			gotSubject, err := dec.DecodeHeader(msg.Header.Get("Subject"))
			if err != nil {
				t.Fatalf("decode Subject header: %v", err)
			}
			if gotSubject != tc.wantSubject {
				t.Fatalf("Subject = %q, want %q", gotSubject, tc.wantSubject)
			}

			bodyBytes, err := io.ReadAll(msg.Body)
			if err != nil {
				t.Fatalf("read body: %v", err)
			}
			body := string(bodyBytes)
			if !strings.Contains(body, tc.wantAction) {
				t.Fatalf("body missing action %q: %s", tc.wantAction, body)
			}
			if !strings.Contains(body, "861096") || !strings.Contains(body, "5 分钟内有效") {
				t.Fatalf("body missing code or expiry: %s", body)
			}
		})
	}
}
