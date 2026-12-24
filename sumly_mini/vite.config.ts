import process from "node:process";
import { defineConfig, loadEnv } from "vite";
import uni from "@dcloudio/vite-plugin-uni";

// 发布入口（scripts/mini-release.mjs）会创建临时空目录并经 SUMLY_RELEASE_ENV_DIR 传入，
// 作为 Vite envDir，阻止自动读取 .env.local / .env.production.local 等本地覆盖层；
// 未设置时保持现有行为，日常 dev / H5 构建不受影响。
const releaseEnvDir = process.env.SUMLY_RELEASE_ENV_DIR;

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, releaseEnvDir || __dirname, "");
  return {
    base: env.VITE_PUBLIC_BASE || "/",
    ...(releaseEnvDir ? { envDir: releaseEnvDir } : {}),
    plugins: [uni()],
  };
});
