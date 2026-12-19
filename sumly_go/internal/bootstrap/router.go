package bootstrap

import (
	"fmt"
	"net/http"
	"time"

	analyticshttp "gitee.com/oryjk/sumly/sumly_go/internal/analytics/adapters/http"
	appconfighttp "gitee.com/oryjk/sumly/sumly_go/internal/appconfig/adapters/http"
	feedbackhttp "gitee.com/oryjk/sumly/sumly_go/internal/feedback/adapters/http"
	macrohttp "gitee.com/oryjk/sumly/sumly_go/internal/macro/adapters/http"
	macroports "gitee.com/oryjk/sumly/sumly_go/internal/macro/ports"
	membershiphttp "gitee.com/oryjk/sumly/sumly_go/internal/membership/adapters/http"
	membershipports "gitee.com/oryjk/sumly/sumly_go/internal/membership/ports"
	sharedhttp "gitee.com/oryjk/sumly/sumly_go/internal/shared/http"
	userhttp "gitee.com/oryjk/sumly/sumly_go/internal/user/adapters/http"
	"github.com/gin-gonic/gin"
)

func NewRouter(dependencies Dependencies) *gin.Engine {
	router := gin.New()
	if err := router.SetTrustedProxies(dependencies.TrustedProxies); err != nil {
		panic("invalid trusted proxy configuration")
	}
	router.Use(gin.LoggerWithFormatter(accessLogFormatter), gin.Recovery())
	router.Use(localDevelopmentCORS())
	router.GET("/health", func(c *gin.Context) {
		c.JSON(http.StatusOK, sharedhttp.Success(gin.H{"status": "ok"}))
	})
	registerOpenAPI(router)

	v1 := router.Group("/api/v1")
	app := v1.Group("/app")
	if dependencies.NativeAuth != nil {
		dependencies.NativeAuth.RegisterRoutes(app)
	}
	if dependencies.UserAuth != nil {
		dependencies.UserAuth.RegisterPublicRoutes(app)
	}
	if dependencies.GoldInstruments != nil {
		dependencies.GoldInstruments.RegisterPublicRoutes(app)
	}
	if dependencies.GoldSync != nil {
		dependencies.GoldSync.RegisterPublicRoutes(app)
	}
	if dependencies.GoldHistory != nil {
		dependencies.GoldHistory.RegisterPublicRoutes(app)
	}
	if dependencies.GoldMarket != nil {
		dependencies.GoldMarket.RegisterPublicRoutes(app)
	}
	if dependencies.Macro != nil {
		dependencies.Macro.RegisterPublicRoutes(app)
		dependencies.Macro.RegisterInternalRoutes(v1.Group("/internal"))
	}
	admin := v1.Group("/admin")
	if dependencies.MacroAdmin != nil {
		macroAdminCfg := macrohttp.AdminRouteConfig{}
		if dependencies.AppConfig != nil {
			macroAdminCfg = macrohttp.AdminRouteConfig{
				AuthMiddleware:         dependencies.AppConfig.AdminAuthMiddleware(),
				RequirePasswordChanged: dependencies.AppConfig.RequirePasswordChangedMiddleware(),
				AdminFromContext:       macroAdminActorFromContext,
			}
		}
		dependencies.MacroAdmin.RegisterAdminRoutes(admin, macroAdminCfg)
	}
	if dependencies.AppConfig != nil {
		dependencies.AppConfig.RegisterPublicRoutes(app)
		dependencies.AppConfig.RegisterAdminRoutes(admin)
	}
	if dependencies.Feedback != nil {
		dependencies.Feedback.RegisterAppRoutes(app)
		var adminCfg feedbackhttp.AdminRouteConfig
		if dependencies.AppConfig != nil {
			adminCfg = feedbackhttp.AdminRouteConfig{
				AuthMiddleware:         dependencies.AppConfig.AdminAuthMiddleware(),
				RequirePasswordChanged: dependencies.AppConfig.RequirePasswordChangedMiddleware(),
				OperatorFromContext:    appconfighttp.AdminUsernameFromContext,
			}
		}
		dependencies.Feedback.RegisterAdminRoutes(admin, adminCfg)
	}
	if dependencies.AdminUsers != nil {
		usersCfg := userhttp.AdminRouteConfig{}
		if dependencies.AppConfig != nil {
			usersCfg.AuthMiddleware = dependencies.AppConfig.AdminAuthMiddleware()
		}
		dependencies.AdminUsers.RegisterAdminRoutes(admin, usersCfg)
	}
	if dependencies.Membership != nil {
		grantCfg := membershiphttp.AdminRouteConfig{}
		if dependencies.AppConfig != nil {
			grantCfg = membershiphttp.AdminRouteConfig{
				AuthMiddleware:         dependencies.AppConfig.AdminAuthMiddleware(),
				RequirePasswordChanged: dependencies.AppConfig.RequirePasswordChangedMiddleware(),
				AdminFromContext:       adminActorFromContext,
			}
		}
		dependencies.Membership.RegisterAdminRoutes(admin, grantCfg)
	}
	if dependencies.Analytics != nil {
		dependencies.Analytics.RegisterPublicRoutes(app)
		var adminCfg analyticshttp.AdminRouteConfig
		if dependencies.AppConfig != nil {
			adminCfg = analyticshttp.AdminRouteConfig{
				AuthMiddleware:         dependencies.AppConfig.AdminAuthMiddleware(),
				RequirePasswordChanged: dependencies.AppConfig.RequirePasswordChangedMiddleware(),
			}
		}
		dependencies.Analytics.RegisterAdminRoutes(admin, adminCfg)
	}
	if dependencies.Notifications != nil {
		dependencies.Notifications.RegisterRoutes(app)
	}
	if dependencies.AuthMiddleware != nil {
		userRoutes := app.Group("")
		userRoutes.Use(dependencies.AuthMiddleware.RequireUser())
		if dependencies.ActiveUsers != nil {
			userRoutes.Use(dependencies.AuthMiddleware.RequireActiveUser(dependencies.ActiveUsers))
		}
		if dependencies.Holdings != nil {
			dependencies.Holdings.RegisterAppRoutes(userRoutes)
		}
		if dependencies.AppUsers != nil {
			dependencies.AppUsers.RegisterAppRoutes(userRoutes)
		}
	}
	if dependencies.AdminStaticDir != "" {
		appconfighttp.RegisterStaticRoutes(router, dependencies.AdminStaticDir)
	}
	return router
}

// accessLogFormatter 是访问日志的格式化函数：字段与格式同 gin 默认日志（gin.Logger），
// 唯一区别是路径不带查询串。管理端按完整手机号、邮箱、openid 搜索时这些标识出现在查询串里，
// 不得进入日志。gin 传给格式化函数的 Path 已经拼上了 "?查询串"，所以这里改取请求本身的
// URL.Path。该规则对所有路由生效。
func accessLogFormatter(p gin.LogFormatterParams) string {
	var statusColor, methodColor, resetColor string
	if p.IsOutputColor() {
		statusColor = p.StatusCodeColor()
		methodColor = p.MethodColor()
		resetColor = p.ResetColor()
	}

	if p.Latency > time.Minute {
		p.Latency = p.Latency.Truncate(time.Second)
	}
	// Logger 中间件总会带上 Request；万一缺失就输出空串，不回退到带查询串的 Path。
	requestPath := ""
	if p.Request != nil && p.Request.URL != nil {
		requestPath = p.Request.URL.Path
	}
	return fmt.Sprintf("[GIN] %v |%s %3d %s| %13v | %15s |%s %-7s %s %#v\n%s",
		p.TimeStamp.Format("2006/01/02 - 15:04:05"),
		statusColor, p.StatusCode, resetColor,
		p.Latency,
		p.ClientIP,
		methodColor, p.Method, resetColor,
		requestPath,
		p.ErrorMessage,
	)
}

// adminActorFromContext 把鉴权中间件写入的管理员身份转换成会员模块的操作人。
func adminActorFromContext(c *gin.Context) (membershipports.Actor, bool) {
	identity, ok := appconfighttp.AdminIdentityFromContext(c)
	if !ok {
		return membershipports.Actor{}, false
	}
	return membershipports.Actor{AdminUserID: identity.UserID, Username: identity.Username}, true
}

func macroAdminActorFromContext(c *gin.Context) (macroports.AdminActor, bool) {
	identity, ok := appconfighttp.AdminIdentityFromContext(c)
	if !ok {
		return macroports.AdminActor{}, false
	}
	return macroports.AdminActor{AdminUserID: identity.UserID, Username: identity.Username}, true
}
