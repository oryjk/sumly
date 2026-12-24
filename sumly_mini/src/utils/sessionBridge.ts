/**
 * 会话访问与微信登录辅助。
 *
 * 请求层（src/utils/request.ts）已不再依赖本模块；
 * 本模块仅复用 src/stores/appSession.ts 的全局会话单例并提供微信小程序登录封装。
 */
import { loginWithSession } from "@/api/auth";
import { useAppSession, type SessionStore } from "@/stores/appSession";
import { setManualLogout } from "@/utils/authStorage";

/** 全局会话单例（委托至 appSession）。 */
export function getSession(): SessionStore {
  return useAppSession();
}

/** 微信登录：仅小程序编译环境可用 uni.login。 */
export function requestWechatCode(): Promise<string> {
  return new Promise((resolve, reject) => {
    uni.login({
      provider: "weixin",
      success: (result) => {
        if (!result.code) {
          reject(new Error("微信登录未返回 code"));
          return;
        }
        resolve(result.code);
      },
      fail: (error) => {
        reject(new Error(error.errMsg || "微信登录失败"));
      },
    });
  });
}

/** 微信登录并建立会话。 */
export async function loginWithWechat(): Promise<void> {
  const code = await requestWechatCode();
  const result = await loginWithSession(code);
  getSession().applyLoginResult(result);
}

export { setManualLogout };
