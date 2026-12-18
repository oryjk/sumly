import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertCircle, LogOut, RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

// 出错卡片：样式与会话校验页共用 shell.css 里的 session-check-* 类名。
// onLogout 有值时卡片上多一个「退出登录」，给外面没有顶栏的那一层用。
function ErrorCard({ onLogout }: { onLogout?: () => void }) {
  return (
    <div className="auth-page session-check-page" role="alert">
      <div className="auth-panel">
        <Card className="session-check-card">
          <span className="session-check-mark" data-state="error" aria-hidden="true">
            <AlertCircle />
          </span>
          <h1 className="session-check-title">页面出错了</h1>
          <p className="session-check-message">请重新加载页面；如果反复出现，请退出登录后再试</p>
          <div className="session-check-actions">
            <Button variant="primary" onClick={() => window.location.reload()}>
              <RefreshCw />
              重新加载
            </Button>
            {onLogout ? (
              <Button variant="secondary" onClick={onLogout}>
                <LogOut />
                退出登录
              </Button>
            ) : null}
          </div>
        </Card>
      </div>
    </div>
  );
}

// 渲染出错时的兜底：子树里任何组件抛错，都换成出错卡片而不是白屏。用在两处：壳子的内容区
// （顶栏还在，可以返回或退出登录）与 main.tsx 的最外层（没有顶栏，调用方传 onLogout，卡片上才有「退出登录」）。
// 换页面后要让内容区恢复时，由调用方给边界换一个 key，它就从初始状态重新挂载。
export class ErrorBoundary extends Component<
  { children: ReactNode; onLogout?: () => void },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  // 开发时把被捕获的错误打到控制台，方便定位。只在开发模式下输出：生产构建里
  // import.meta.env.DEV 是 false，这一整段会被去掉，线上控制台不会多出输出。
  componentDidCatch(error: unknown, info: ErrorInfo) {
    if (import.meta.env.DEV) {
      console.error("页面渲染出错", error, info.componentStack);
    }
  }

  render() {
    return this.state.hasError ? (
      <ErrorCard onLogout={this.props.onLogout} />
    ) : (
      this.props.children
    );
  }
}
