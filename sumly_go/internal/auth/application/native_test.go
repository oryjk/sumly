package application

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"testing"
	"time"

	"gitee.com/oryjk/sumly/sumly_go/internal/auth/adapters/credentials"
	"gitee.com/oryjk/sumly/sumly_go/internal/auth/domain"
	"gitee.com/oryjk/sumly/sumly_go/internal/auth/ports"
)

type failingStore struct {
	ports.NativeStore
	quotaErr  error
	put       bool
	activated bool
}

func (f *failingStore) TakeQuota(context.Context, []domain.Quota) error { return f.quotaErr }
func (f *failingStore) PutCode(context.Context, string, string, time.Time) error {
	f.put = true
	return nil
}
func (f *failingStore) ActivateCode(context.Context, string, string) error {
	f.activated = true
	return nil
}

type sender struct {
	enabled bool
	err     error
}

func (s sender) Enabled() bool                                      { return s.enabled }
func (s sender) Send(context.Context, string, string, string) error { return s.err }
func TestCodeDeliveryFailsClosed(t *testing.T) {
	c, _ := credentials.New(strings.Repeat("s", 32))
	ctx := context.Background()
	for _, tc := range []struct {
		name  string
		s     sender
		quota error
		want  error
		put   bool
	}{
		{"disabled", sender{}, nil, domain.ErrUnavailable, false},
		{"quota unavailable", sender{enabled: true}, domain.ErrUnavailable, domain.ErrUnavailable, false},
		{"delivery failed", sender{true, errors.New("provider failed")}, nil, domain.ErrUnavailable, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			store := &failingStore{quotaErr: tc.quota}
			codes := Codes{Store: store, Crypto: c, Phone: tc.s}
			e := codes.Send(ctx, "phone", "13800138000", "login", "127.0.0.1")
			if !errors.Is(e, tc.want) || store.put != tc.put || store.activated {
				t.Fatalf("delivery not fail closed: %v", e)
			}
		})
	}
}

type deletionTokens struct{ ports.NativeTokens }

func (deletionTokens) ParseNative(context.Context, string) (string, error) { return "sid", nil }

type deletionStore struct {
	ports.NativeStore
	user         domain.User
	appleID      domain.Identity
	appleErr     error
	deleted      bool
	deleteRevoke func(context.Context, []byte) error
	events       *[]string
}

func (d *deletionStore) Session(context.Context, string) (domain.Session, domain.User, error) {
	u := d.user
	if u.ID == 0 {
		u = domain.User{ID: 1, Provider: "apple"}
	}
	return domain.Session{ID: "sid", UserID: u.ID, Provider: u.Provider, AuthenticatedAt: time.Now()}, u, nil
}
func (d *deletionStore) FindIdentityByUser(_ context.Context, _ int64, provider string) (domain.Identity, error) {
	if d.events != nil {
		*d.events = append(*d.events, "find_identity:"+provider)
	}
	if d.appleErr != nil {
		return domain.Identity{}, d.appleErr
	}
	if len(d.appleID.AppleRefresh) == 0 && d.appleID.Subject == "" {
		return domain.Identity{Subject: "apple-sub", AppleRefresh: []byte("encrypted")}, nil
	}
	return d.appleID, nil
}
func (d *deletionStore) Delete(_ context.Context, _ string, revoke func(context.Context, []byte) error) error {
	if d.events != nil {
		*d.events = append(*d.events, "store_delete")
	}
	d.deleteRevoke = revoke
	d.deleted = true
	return nil
}

type deletionCrypto struct {
	ports.Cryptography
	openErr error
}

func (c deletionCrypto) Open(b []byte) (string, error) {
	if c.openErr != nil {
		return "", c.openErr
	}
	if len(b) == 0 {
		return "", domain.ErrCredentials
	}
	return "refresh", nil
}

type deletionApple struct {
	ports.AppleGateway
	disabled bool
	fail     bool
	revoked  *int
	events   *[]string
}

func (a deletionApple) Enabled() bool { return !a.disabled }
func (a deletionApple) Revoke(context.Context, string) error {
	if a.revoked != nil {
		*a.revoked++
	}
	if a.events != nil {
		*a.events = append(*a.events, "apple_revoke")
	}
	if a.fail {
		return domain.ErrUnavailable
	}
	return nil
}

func TestDeletionRevokesOutsideTransactionAndFailsClosed(t *testing.T) {
	t.Run("revokes Apple before Store.Delete on success", func(t *testing.T) {
		var events []string
		revoked := 0
		store := &deletionStore{events: &events}
		s := Sessions{
			Store:  store,
			Tokens: deletionTokens{},
			Crypto: deletionCrypto{},
			Apple:  deletionApple{revoked: &revoked, events: &events},
		}
		if err := s.Delete(context.Background(), "token", "DELETE"); err != nil {
			t.Fatalf("Delete failed: %v", err)
		}
		if !store.deleted || revoked != 1 || store.deleteRevoke != nil {
			t.Fatalf("unexpected state: deleted=%v revoked=%d callbackNil=%v", store.deleted, revoked, store.deleteRevoke == nil)
		}
		gotOrder := strings.Join(events, "->")
		if gotOrder != "find_identity:apple->apple_revoke->store_delete" {
			t.Fatalf("call order = %q, want find_identity:apple->apple_revoke->store_delete", gotOrder)
		}
	})

	t.Run("fails closed without deleting when Apple revoke fails", func(t *testing.T) {
		var events []string
		revoked := 0
		store := &deletionStore{events: &events}
		s := Sessions{
			Store:  store,
			Tokens: deletionTokens{},
			Crypto: deletionCrypto{},
			Apple:  deletionApple{fail: true, revoked: &revoked, events: &events},
		}
		if err := s.Delete(context.Background(), "token", "DELETE"); !errors.Is(err, domain.ErrUnavailable) {
			t.Fatalf("err = %v, want ErrUnavailable", err)
		}
		if store.deleted || revoked != 1 {
			t.Fatalf("fail-closed violated: deleted=%v revoked=%d", store.deleted, revoked)
		}
	})

	t.Run("fails closed when Apple gateway disabled or refresh decrypt fails", func(t *testing.T) {
		for _, tc := range []struct {
			name   string
			apple  ports.AppleGateway
			crypto ports.Cryptography
		}{
			{"apple disabled", deletionApple{disabled: true}, deletionCrypto{}},
			{"apple nil", nil, deletionCrypto{}},
			{"decrypt error", deletionApple{}, deletionCrypto{openErr: errors.New("corrupt")}},
		} {
			t.Run(tc.name, func(t *testing.T) {
				store := &deletionStore{}
				s := Sessions{Store: store, Tokens: deletionTokens{}, Crypto: tc.crypto, Apple: tc.apple}
				if err := s.Delete(context.Background(), "token", "DELETE"); !errors.Is(err, domain.ErrUnavailable) {
					t.Fatalf("err = %v, want ErrUnavailable", err)
				}
				if store.deleted {
					t.Fatal("account was deleted despite revocation precondition failure")
				}
			})
		}
	})

	t.Run("skips Apple revoke for non-Apple user without Apple identity", func(t *testing.T) {
		revoked := 0
		store := &deletionStore{
			user:     domain.User{ID: 2, Provider: "email"},
			appleErr: domain.ErrCredentials,
		}
		s := Sessions{Store: store, Tokens: deletionTokens{}, Crypto: deletionCrypto{}, Apple: deletionApple{revoked: &revoked}}
		if err := s.Delete(context.Background(), "token", "DELETE"); err != nil {
			t.Fatalf("Delete failed: %v", err)
		}
		if !store.deleted || revoked != 0 {
			t.Fatalf("deleted=%v revoked=%d, want true and 0", store.deleted, revoked)
		}
	})

	t.Run("linked email revokes Apple when refresh token exists and skips after consent-revoked", func(t *testing.T) {
		revoked := 0
		storeWithToken := &deletionStore{
			user:    domain.User{ID: 3, Provider: "email"},
			appleID: domain.Identity{Subject: "apple-linked", AppleRefresh: []byte("encrypted")},
		}
		s1 := Sessions{Store: storeWithToken, Tokens: deletionTokens{}, Crypto: deletionCrypto{}, Apple: deletionApple{revoked: &revoked}}
		if err := s1.Delete(context.Background(), "token", "DELETE"); err != nil {
			t.Fatalf("Delete linked email with active Apple token failed: %v", err)
		}
		if !storeWithToken.deleted || revoked != 1 {
			t.Fatalf("deleted=%v revoked=%d, want true and 1", storeWithToken.deleted, revoked)
		}

		revoked = 0
		storeCleared := &deletionStore{
			user:    domain.User{ID: 3, Provider: "email"},
			appleID: domain.Identity{Subject: "apple-linked", AppleRefresh: nil},
		}
		s2 := Sessions{Store: storeCleared, Tokens: deletionTokens{}, Crypto: deletionCrypto{}, Apple: deletionApple{fail: true, revoked: &revoked}}
		if err := s2.Delete(context.Background(), "token", "DELETE"); err != nil {
			t.Fatalf("Delete linked email after consent-revoked failed: %v", err)
		}
		if !storeCleared.deleted || revoked != 0 {
			t.Fatalf("deleted=%v revoked=%d, want true and 0", storeCleared.deleted, revoked)
		}
	})
}

type challengeStore struct {
	ports.NativeStore
	counts map[string]int
}

func (s *challengeStore) TakeQuota(_ context.Context, qs []domain.Quota) error {
	for _, q := range qs {
		if s.counts[q.Key] >= q.Limit {
			return domain.ErrLimited
		}
	}
	for _, q := range qs {
		s.counts[q.Key]++
	}
	return nil
}
func (*challengeStore) NewChallenge(context.Context, string, string, time.Time) error { return nil }
func TestAppleChallengeLimitsDoNotShareIdentityBudgetAcrossUsers(t *testing.T) {
	crypto, _ := credentials.New(strings.Repeat("s", 32))
	store := &challengeStore{counts: map[string]int{}}
	a := Accounts{Store: store, Crypto: crypto, Apple: deletionApple{}}
	for i := 0; i < 21; i++ {
		if _, e := a.Challenge(context.Background(), fmt.Sprintf("192.0.2.%d", i)); e != nil {
			t.Fatal("independent user denied", i, e)
		}
	}
}

type appleOutageStore struct{ ports.NativeStore }

func (appleOutageStore) TakeQuota(context.Context, []domain.Quota) error          { return nil }
func (appleOutageStore) ConsumeChallenge(context.Context, string) (string, error) { return "hash", nil }

type appleOutage struct{ ports.AppleGateway }

func (appleOutage) Enabled() bool { return true }
func (appleOutage) Verify(context.Context, string, string, string) (ports.AppleIdentity, error) {
	return ports.AppleIdentity{}, domain.ErrUnavailable
}
func TestAppleOutageDoesNotClaimInvalidCredentials(t *testing.T) {
	crypto, _ := credentials.New(strings.Repeat("s", 32))
	a := Accounts{Store: appleOutageStore{}, Crypto: crypto, Apple: appleOutage{}}
	if _, e := a.AppleLogin(context.Background(), "id", "token", "code", "", "ip"); !errors.Is(e, domain.ErrUnavailable) {
		t.Fatal(e)
	}
}
