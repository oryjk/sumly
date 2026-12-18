import path from 'node:path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// 后端的默认监听地址（sumly_go 的 HTTP_ADDR 默认是 :18090）：本地没有另设 VITE_API_TARGET 时就代理到这里。
const DEFAULT_API_TARGET = 'http://127.0.0.1:18090';

function resolveApiProxy(rawTarget: string) {
  const fallback = DEFAULT_API_TARGET;
  const trimmed = rawTarget.trim() || fallback;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    parsed = new URL(fallback);
  }

  // Normalize optional deployment prefix (e.g. "/sumly" for https://oryjk.cn/sumly,
  // or "" for local Go server http://127.0.0.1:18090).
  const basePath = parsed.pathname.replace(/\/+$/, '').replace(/\/api(?:\/v1)?$/, '');

  return {
    target: parsed.origin,
    changeOrigin: true,
    rewrite: (path: string) => `${basePath}${path.replace(/^\/sumly/, '')}`,
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const apiTarget = env.VITE_API_TARGET || DEFAULT_API_TARGET;
  const proxy = {
    '/sumly/api': resolveApiProxy(apiTarget),
  };

  return {
    base: '/sumly/admin/',
    plugins: [react(), tailwindcss()],
    server: {
      port: 5173,
      host: true,
      proxy,
    },
    preview: {
      port: 4173,
      host: true,
      proxy,
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
  };
});
