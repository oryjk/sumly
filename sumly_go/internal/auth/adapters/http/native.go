package authhttp

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"gitee.com/oryjk/sumly/sumly_go/internal/auth/application"
	"gitee.com/oryjk/sumly/sumly_go/internal/auth/domain"
	"gitee.com/oryjk/sumly/sumly_go/internal/auth/ports"
	sharedhttp "gitee.com/oryjk/sumly/sumly_go/internal/shared/http"
	"github.com/gin-gonic/gin"
)

type NativeHandler struct {
	accounts      application.Accounts
	sessions      application.Sessions
	wechat        *application.WechatSessions
	chanlun       *ChanlunHandler
	recordChannel func(ctx context.Context, userID int64, rawChannel string) error
}

// NewNativeHandler 构造原生认证 handler。wechat 为 nil 时不注册微信会话路由。
func NewNativeHandler(a application.Accounts, s application.Sessions, wechat *application.WechatSessions) *NativeHandler {
	return &NativeHandler{accounts: a, sessions: s, wechat: wechat}
}

func (h *NativeHandler) EnableChanlunBridge(tickets ports.ChanlunTicketIssuer) {
	h.chanlun = NewChanlunHandler(h.sessions, tickets)
}

// SetClientChannelRecorder 注册可选回调，在登录/注册/刷新/me 成功拿到用户 ID 时记录 X-App-Channel。
// 回调失败仅记告警日志，绝不阻断认证响应。
func (h *NativeHandler) SetClientChannelRecorder(fn func(ctx context.Context, userID int64, rawChannel string) error) {
	h.recordChannel = fn
}

func (h *NativeHandler) recordClientChannelFromResponse(ctx context.Context, c *gin.Context, data any) {
	if h.recordChannel == nil {
		return
	}
	rawChannel := strings.TrimSpace(c.GetHeader("X-App-Channel"))
	if rawChannel == "" {
		return
	}
	userID := userIDFromAuthData(data)
	if userID <= 0 {
		return
	}
	if err := h.recordChannel(ctx, userID, rawChannel); err != nil {
		slog.Warn("record user client channel failed", "user_id", userID, "error", err)
	}
}

func userIDFromAuthData(data any) int64 {
	switch value := data.(type) {
	case domain.LoginResult:
		return value.User.ID
	case *domain.LoginResult:
		if value != nil {
			return value.User.ID
		}
	case domain.User:
		return value.ID
	case *domain.User:
		if value != nil {
			return value.ID
		}
	}
	return 0
}

type nativeRequest struct {
	Email         string `json:"email"`
	Password      string `json:"password"`
	NewPassword   string `json:"new_password"`
	Phone         string `json:"phone_number"`
	Code          string `json:"code"`
	Purpose       string `json:"purpose"`
	Refresh       string `json:"refresh_token"`
	Challenge     string `json:"challenge_id"`
	Identity      string `json:"identity_token"`
	Authorization string `json:"authorization_code"`
	Nickname      string `json:"nickname"`
	Confirmation  string `json:"confirmation"`
	JsCode        string `json:"js_code"`
}

type appleNotificationRequest struct {
	Payload string `json:"payload"`
}

func nativeError(c *gin.Context, e error) {
	status := 503
	message := "authentication temporarily unavailable"
	switch {
	case errors.Is(e, domain.ErrInvalid), errors.Is(e, domain.ErrLinkProof):
		status = 422
		message = e.Error()
	case errors.Is(e, domain.ErrCredentials):
		status = 401
		message = e.Error()
	case errors.Is(e, domain.ErrReauthenticate):
		status = 403
		message = e.Error()
	case errors.Is(e, domain.ErrConflict), errors.Is(e, domain.ErrAccountMismatch), errors.Is(e, domain.ErrAppleAccountMismatch):
		status = 409
		message = e.Error()
	case errors.Is(e, domain.ErrLimited):
		status = 429
		message = e.Error()
		c.Header("Retry-After", "60")
	}
	c.JSON(status, sharedhttp.Response[any]{Code: status, Message: message})
}
func (h *NativeHandler) RegisterRoutes(g *gin.RouterGroup) {
	if h.chanlun != nil {
		h.chanlun.RegisterRoutes(g)
	}
	g.GET("/auth/capabilities", func(c *gin.Context) { c.JSON(200, sharedhttp.Success(h.accounts.Capabilities())) })
	g.POST("/auth/apple/notifications", h.appleNotification)
	h.registerGoogleRoutes(g)
	h.registerAppleReauthenticationRoutes(g)
	for _, path := range []string{"apple/challenge", "apple/login", "phone/code", "phone/login", "email/code", "email/register", "email/login", "email/reset-password", "refresh", "logout"} {
		g.POST("/auth/"+path, h.endpoint(path))
	}
	// 微信统一会话：仅在配置了 appid 时注册，未配置时不暴露该能力。
	if h.wechat != nil && h.wechat.Enabled() {
		g.POST("/auth/wechat/session", h.endpoint("wechat/session"))
	}
	g.GET("/auth/me", h.endpoint("me"))
	g.DELETE("/auth/account", h.endpoint("account"))
}
func (h *NativeHandler) endpoint(path string) gin.HandlerFunc {
	return func(c *gin.Context) {
		ctx, cancel := context.WithTimeout(c.Request.Context(), 20*time.Second)
		defer cancel()
		var req nativeRequest
		token, hasToken := bearerToken(c.GetHeader("Authorization"))
		if (path == "me" || path == "account") && !hasToken {
			nativeError(c, domain.ErrCredentials)
			return
		}
		if c.Request.Method != "GET" {
			c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 32768)
			d := json.NewDecoder(c.Request.Body)
			d.DisallowUnknownFields()
			if e := d.Decode(&req); e != nil {
				nativeError(c, domain.ErrInvalid)
				return
			}
			if e := d.Decode(new(any)); e != io.EOF {
				nativeError(c, domain.ErrInvalid)
				return
			}
		}
		var data any = struct{}{}
		var e error
		ip := c.ClientIP()
		switch path {
		case "wechat/session":
			if h.wechat == nil {
				nativeError(c, domain.ErrUnavailable)
				return
			}
			data, e = h.wechat.Login(ctx, req.JsCode)
		case "apple/challenge":
			data, e = h.accounts.Challenge(ctx, ip)
		case "apple/login":
			data, e = h.accounts.AppleLogin(ctx, req.Challenge, req.Identity, req.Authorization, req.Nickname, ip)
		case "phone/code":
			e = h.accounts.Codes.Send(ctx, "phone", req.Phone, "login", ip)
			data = gin.H{"retry_after": 60, "expires_in": 300}
		case "email/code":
			e = h.accounts.Codes.Send(ctx, "email", req.Email, req.Purpose, ip)
			data = gin.H{"retry_after": 60, "expires_in": 300}
		case "phone/login":
			data, e = h.accounts.PhoneLogin(ctx, req.Phone, req.Code, ip)
		case "email/register":
			data, e = h.accounts.Register(ctx, req.Email, req.Password, req.Code, ip)
		case "email/login":
			data, e = h.accounts.EmailLogin(ctx, req.Email, req.Password, ip)
		case "email/reset-password":
			e = h.accounts.Reset(ctx, req.Email, req.NewPassword, req.Code, ip)
		case "refresh":
			if h.sessions.Store == nil {
				e = domain.ErrUnavailable
			} else {
				data, e = h.sessions.Refresh(ctx, req.Refresh)
			}
		case "logout":
			if h.sessions.Store == nil {
				e = domain.ErrUnavailable
			} else {
				e = h.sessions.Logout(ctx, req.Refresh)
			}
		case "me":
			if h.sessions.Store == nil {
				e = domain.ErrCredentials
			} else {
				data, e = h.sessions.Me(ctx, token)
			}
		case "account":
			if h.sessions.Store == nil {
				e = domain.ErrCredentials
			} else {
				e = h.sessions.Delete(ctx, token, req.Confirmation)
			}
		}
		if e != nil {
			nativeError(c, e)
			return
		}
		h.recordClientChannelFromResponse(ctx, c, data)
		c.JSON(200, sharedhttp.Success(data))
	}
}

func (h *NativeHandler) appleNotification(c *gin.Context) {
	ctx, cancel := context.WithTimeout(c.Request.Context(), 20*time.Second)
	defer cancel()
	c.Request.Body = http.MaxBytesReader(c.Writer, c.Request.Body, 32768)
	decoder := json.NewDecoder(c.Request.Body)
	decoder.DisallowUnknownFields()
	var req appleNotificationRequest
	if err := decoder.Decode(&req); err != nil {
		nativeError(c, domain.ErrInvalid)
		return
	}
	if err := decoder.Decode(new(any)); err != io.EOF {
		nativeError(c, domain.ErrInvalid)
		return
	}
	if req.Payload == "" || len(req.Payload) > 16384 {
		nativeError(c, domain.ErrInvalid)
		return
	}
	if err := h.accounts.HandleAppleNotification(ctx, req.Payload); err != nil {
		nativeError(c, err)
		return
	}
	c.Status(http.StatusOK)
}
