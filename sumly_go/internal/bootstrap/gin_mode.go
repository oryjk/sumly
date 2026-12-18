package bootstrap

import "github.com/gin-gonic/gin"

// ConfigureGinMode 按运行环境设置 gin 模式：生产环境一律使用 release 模式，其他环境不改动，
// 沿用调用方或 GIN_MODE 环境变量已有的设置。
//
// 生产环境必须用 release 模式：debug 模式下 gin.Recovery 在 handler panic 时会把整个请求
// （请求行含查询串）写进日志，管理端按手机号、邮箱、openid 搜索的标识会随之进入日志；
// release 模式只记 panic 值与堆栈。必须在构造路由之前调用。
func ConfigureGinMode(env AppEnvironment) {
	if env == EnvironmentProduction {
		gin.SetMode(gin.ReleaseMode)
	}
}
