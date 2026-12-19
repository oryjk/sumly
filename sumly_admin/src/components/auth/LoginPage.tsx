import { useState, type FormEvent } from "react";
import { ChevronDown, ChevronUp, Loader2, Server, ShieldCheck } from "lucide-react";

import { loginAdmin } from "@/api/auth";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { AdminApiError } from "@/lib/apiClient";
import {
  DEFAULT_API_BASE,
  getSavedApiBase,
  validateApiBase,
  type AdminSession,
} from "@/lib/authSession";

import { FormAlert } from "@/components/ui/form-alert";
import { PasswordField } from "./AuthFormParts";

interface LoginPageProps {
  onAuthenticated: (session: AdminSession) => void;
}

function loginErrorTitle(status: number | null): string {
  if (status === 503) {
    return "管理认证服务未就绪（HTTP 503）";
  }
  if (status === 401) {
    return "账号或密码校验未通过（HTTP 401）";
  }
  return "无法完成登录";
}

export function LoginPage({ onAuthenticated }: LoginPageProps) {
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [apiBase, setApiBase] = useState(() => getSavedApiBase());
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errorStatus, setErrorStatus] = useState<number | null>(null);

  const apiBaseValidation = validateApiBase(apiBase);
  const apiBaseError = apiBaseValidation.ok ? undefined : apiBaseValidation.error;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const apiBaseResult = validateApiBase(apiBase);
    if (!apiBaseResult.ok) {
      setShowAdvanced(true);
      setErrorMessage(apiBaseResult.error);
      setErrorStatus(null);
      return;
    }

    const trimmedUsername = username.trim();
    if (!trimmedUsername) {
      setErrorMessage("请输入管理员账号");
      setErrorStatus(null);
      return;
    }
    if (!password) {
      setErrorMessage("请输入登录密码");
      setErrorStatus(null);
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);
    setErrorStatus(null);

    try {
      const result = await loginAdmin(apiBaseResult.value, {
        username: trimmedUsername,
        password,
      });

      onAuthenticated({
        token: result.token,
        username: result.username,
        mustChangePassword: result.must_change_password,
        apiBase: apiBaseResult.value,
      });
    } catch (error) {
      if (error instanceof AdminApiError) {
        setErrorMessage(error.message);
        setErrorStatus(error.status || null);
      } else {
        setErrorMessage("登录失败，请检查网络连接后重试");
        setErrorStatus(null);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-panel">
        <header className="auth-brand">
          <div className="auth-brand-mark" aria-hidden="true">
            <ShieldCheck />
          </div>
          <h1 className="auth-title">记金管理后台</h1>
          <p className="auth-subtitle">使用管理员账号登录</p>
        </header>

        <Card className="auth-card">
          <form className="auth-form" onSubmit={handleSubmit}>
            <FormField label="管理员账号" htmlFor="admin-username-input">
              <Input
                id="admin-username-input"
                type="text"
                autoComplete="username"
                maxLength={64}
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                placeholder="请输入管理员账号（默认 admin）"
                disabled={submitting}
              />
            </FormField>

            <FormField label="登录密码" htmlFor="admin-password-input">
              <PasswordField
                id="admin-password-input"
                name="密码"
                autoComplete="current-password"
                autoFocus
                value={password}
                onChange={setPassword}
                show={showPassword}
                onToggle={() => setShowPassword((previous) => !previous)}
                placeholder="请输入管理员密码"
                disabled={submitting}
              />
            </FormField>

            <div className="login-advanced">
              <button
                type="button"
                className="login-advanced-toggle"
                aria-expanded={showAdvanced}
                aria-controls={showAdvanced ? "admin-api-base-panel" : undefined}
                onClick={() => setShowAdvanced((previous) => !previous)}
              >
                <Server className="login-advanced-icon" />
                <span className="login-advanced-toggle-label">高级设置 · API 地址</span>
                <code
                  className="login-advanced-current"
                  data-invalid={!apiBaseValidation.ok ? "true" : undefined}
                >
                  {apiBaseValidation.ok ? apiBaseValidation.value : "地址格式无效"}
                </code>
                {showAdvanced ? (
                  <ChevronUp className="login-advanced-chevron" />
                ) : (
                  <ChevronDown className="login-advanced-chevron" />
                )}
              </button>

              {showAdvanced ? (
                <div className="login-advanced-body" id="admin-api-base-panel">
                  <FormField
                    label={`自定义管理接口前缀（默认同源 ${DEFAULT_API_BASE}）`}
                    htmlFor="admin-api-base-input"
                    error={apiBaseError}
                  >
                    <Input
                      id="admin-api-base-input"
                      className="login-advanced-input"
                      type="text"
                      value={apiBase}
                      onChange={(event) => setApiBase(event.target.value)}
                      placeholder={DEFAULT_API_BASE}
                      spellCheck={false}
                      disabled={submitting}
                    />
                  </FormField>
                  <div className="login-advanced-meta">
                    {apiBaseValidation.ok ? (
                      <code className="login-advanced-endpoint">
                        POST {apiBaseValidation.value}/admin/auth/login
                      </code>
                    ) : (
                      <span className="login-advanced-endpoint">
                        请修正 API 地址后再登录
                      </span>
                    )}
                    {apiBase !== DEFAULT_API_BASE ? (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => setApiBase(DEFAULT_API_BASE)}
                      >
                        恢复默认
                      </Button>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </div>

            {errorMessage ? (
              <FormAlert title={loginErrorTitle(errorStatus)} message={errorMessage} />
            ) : null}

            <Button
              type="submit"
              variant="primary"
              size="lg"
              className="auth-submit"
              disabled={submitting}
            >
              {submitting ? (
                <>
                  <Loader2 className="icon-spin" />
                  正在登录管理后台...
                </>
              ) : (
                "登录管理后台"
              )}
            </Button>
          </form>
        </Card>

        <p className="login-footnote">
          会话令牌仅保存在当前浏览器标签页的 <code>sessionStorage</code>
          中；首次使用初始密码登录后将引导设置永久密码。
        </p>
      </div>
    </div>
  );
}
