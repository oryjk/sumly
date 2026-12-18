package bootstrap

import (
	"testing"

	"github.com/gin-gonic/gin"
)

// pinGinTestMode 把 gin 的全局模式设为 test，并在测试结束时恢复成 test。
// ConfigureGinMode 的测试会改这个全局状态：不用 t.Parallel，避免影响同包的其他测试。
func pinGinTestMode(t *testing.T) {
	t.Helper()
	gin.SetMode(gin.TestMode)
	t.Cleanup(func() { gin.SetMode(gin.TestMode) })
}

// TestConfigureGinModeUsesReleaseModeInProduction 生产环境必须切到 release 模式：
// debug 模式下 gin.Recovery 在 panic 时会把整个请求（含查询串）写进日志。
func TestConfigureGinModeUsesReleaseModeInProduction(t *testing.T) {
	pinGinTestMode(t)

	ConfigureGinMode(EnvironmentProduction)

	if mode := gin.Mode(); mode != gin.ReleaseMode {
		t.Fatalf("gin mode after ConfigureGinMode(%q) = %q, want %q", EnvironmentProduction, mode, gin.ReleaseMode)
	}
}

// TestConfigureGinModeLeavesOtherEnvironmentsUntouched 非生产环境不改动当前模式，
// 沿用调用方或 GIN_MODE 已有的设置：既不强制 test，也不强制 debug。
func TestConfigureGinModeLeavesOtherEnvironmentsUntouched(t *testing.T) {
	pinGinTestMode(t)

	for _, env := range []AppEnvironment{EnvironmentDevelopment, EnvironmentTest} {
		for _, preset := range []string{gin.TestMode, gin.DebugMode} {
			t.Run(string(env)+"/keeps_"+preset, func(t *testing.T) {
				gin.SetMode(preset)

				ConfigureGinMode(env)

				if mode := gin.Mode(); mode != preset {
					t.Fatalf("gin mode after ConfigureGinMode(%q) = %q, want it left at %q", env, mode, preset)
				}
			})
		}
	}
}
