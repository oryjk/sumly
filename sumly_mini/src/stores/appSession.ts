/**
 * 会话 store。
 *
 * 核心是**代际（generation）**：每次登录、退出、换号都自增，
 * 异步响应落地前先比对代际，旧响应不得复活会话、清掉新凭据
 * 或改写其它账户的缓存。
 *
 * 受保护请求（performAuthorized / requestAuthorized）：
 * - 401 时只做一次刷新并重试，不无限重试；
 * - 并发 401 共享同一次 refreshAccess()；
 * - 刷新期间发生退出、换号或重新登录时，旧请求不得用新会话凭据重放。
 *
 * 存储失败不发布凭据——宁可让用户重试，也不能出现「界面显示已登录
 * 但刷新后掉线」。
 */
import { computed, ref, shallowRef } from "vue";
import { logoutSession, refreshSession } from "@/api/auth";
import type { AuthCredentials, AuthUser, DeletionIntent } from "@/types/auth";
import { isUnauthorizedError } from "@/utils/apiError";
import {
  clearCredentials,
  clearManualLogout,
  hasManualLogout,
  loadCredentials,
  saveCredentials,
} from "@/utils/authStorage";

/** 会话捕获：把某次请求绑定到发起时的账户与代际。 */
export interface SessionCapture {
  userID: number;
  generation: number;
}

/** store 依赖，便于测试注入确定实现。 */
export interface SessionStoreDeps {
  now: () => number;
  load: () => AuthCredentials | null;
  save: (credentials: AuthCredentials) => void;
  clear: () => void;
  refreshSession: (refreshToken: string) => Promise<AuthCredentials>;
  logoutRemote: (refreshToken: string) => Promise<void>;
}

interface RefreshTransition {
  fromGeneration: number;
  toGeneration: number;
  userID: number;
}

export function createSessionStore(deps: SessionStoreDeps) {
  const currentUser = shallowRef<AuthUser | null>(null);
  const accessToken = ref("");
  const refreshToken = ref("");
  const expiresAt = ref(0);
  const sessionGeneration = ref(0);
  const error = ref<string | null>(null);
  const loading = ref(false);
  /** 手动退出标记：阻止启动时静默恢复会话。 */
  const manualLogout = ref(false);

  /** 正在进行的刷新 Promise，保证并发 401 只刷新一次。 */
  let inflightRefresh: Promise<void> | null = null;
  /** 最近一次成功刷新带来的代际跃迁；手动登录/退出会清空它，避免把换号误判为续期。 */
  let lastRefreshTransition: RefreshTransition | null = null;

  const isLoggedIn = computed(() => currentUser.value !== null);

  /** 把后端登录响应转换为本地凭据。 */
  function toCredentials(result: {
    token: string;
    refresh_token: string;
    expires_in: number;
    user: AuthUser;
  }): AuthCredentials {
    return {
      accessToken: result.token,
      refreshToken: result.refresh_token,
      expiresAt: deps.now() + result.expires_in * 1000,
      user: result.user,
    };
  }

  /**
   * 内部凭据落盘与发布。
   * 落盘失败时抛错且不发布，避免界面显示已登录但刷新后掉线。
   */
  function commitCredentials(credentials: AuthCredentials, fromRefresh: boolean): void {
    const previousGeneration = sessionGeneration.value;
    deps.save(credentials);
    accessToken.value = credentials.accessToken;
    refreshToken.value = credentials.refreshToken;
    expiresAt.value = credentials.expiresAt;
    currentUser.value = credentials.user;
    manualLogout.value = false;
    sessionGeneration.value += 1;
    lastRefreshTransition = fromRefresh
      ? {
          fromGeneration: previousGeneration,
          toGeneration: sessionGeneration.value,
          userID: credentials.user.id,
        }
      : null;
    error.value = null;
  }

  /**
   * 应用凭据。落盘失败时抛错且不发布，
   * 避免界面显示已登录但刷新后掉线。
   */
  function applyCredentials(credentials: AuthCredentials): void {
    commitCredentials(credentials, false);
  }

  /** 应用后端登录响应。 */
  function applyLoginResult(result: {
    token: string;
    refresh_token: string;
    expires_in: number;
    user: AuthUser;
  }): void {
    applyCredentials(toCredentials(result));
  }

  /** 清除本地会话并自增代际，使所有在途请求失效。 */
  function clearSession(): void {
    deps.clear();
    accessToken.value = "";
    refreshToken.value = "";
    expiresAt.value = 0;
    currentUser.value = null;
    sessionGeneration.value += 1;
    inflightRefresh = null;
    lastRefreshTransition = null;
  }

  /** 捕获当前会话身份。 */
  function captureSession(): SessionCapture | null {
    const user = currentUser.value;
    if (!user) return null;
    return { userID: user.id, generation: sessionGeneration.value };
  }

  /** 捕获是否仍指向当前会话。 */
  function isCurrentSession(capture: SessionCapture | null): boolean {
    if (!capture) return false;
    const user = currentUser.value;
    if (!user) return false;
    return user.id === capture.userID && sessionGeneration.value === capture.generation;
  }

  /**
   * 刷新访问令牌。并发调用共享同一次请求。
   * 刷新期间若发生退出或换号，响应落地前会因代际不匹配而被丢弃。
   */
  function refreshAccess(): Promise<void> {
    if (inflightRefresh) return inflightRefresh;
    const generation = sessionGeneration.value;
    const token = refreshToken.value;
    if (!token) {
      clearSession();
      return Promise.resolve();
    }

    inflightRefresh = (async () => {
      try {
        const renewed = await deps.refreshSession(token);
        // 退出或换号后到达的响应不得复活会话
        if (generation !== sessionGeneration.value) return;
        commitCredentials(renewed, true);
      } catch (cause) {
        if (generation !== sessionGeneration.value) return;
        clearSession();
        error.value = cause instanceof Error ? cause.message : "登录已过期";
      } finally {
        inflightRefresh = null;
      }
    })();
    return inflightRefresh;
  }

  /** 判断某次旧代际请求是否已被当前账户的一次正常刷新续期，而非退出或换号。 */
  function isRenewedSameSession(capture: SessionCapture): boolean {
    const user = currentUser.value;
    if (!user || user.id !== capture.userID || !accessToken.value) {
      return false;
    }
    return (
      lastRefreshTransition !== null &&
      lastRefreshTransition.fromGeneration === capture.generation &&
      lastRefreshTransition.toGeneration === sessionGeneration.value &&
      lastRefreshTransition.userID === capture.userID
    );
  }

  /**
   * 执行需要登录态的受保护请求：
   * - 401 时触发一次 refreshAccess() 并在确认仍为同一账户续期后重试一次；
   * - 非 401 错误、未登录态、刷新失败、或期间发生退出/换号/重登，均不重试并原样抛错。
   */
  async function performAuthorized<T>(action: (token: string) => Promise<T>): Promise<T> {
    const capture = captureSession();
    const initialToken = accessToken.value;
    try {
      return await action(initialToken);
    } catch (cause) {
      if (!isUnauthorizedError(cause) || !capture) {
        throw cause;
      }
      // 请求在途期间若另一并发请求已为同一会话完成续期，则无需重复刷新
      if (!isRenewedSameSession(capture)) {
        if (!isCurrentSession(capture)) {
          throw cause;
        }
        await refreshAccess();
      }
      // 刷新失败、已退出、已换号或期间重登均不得用新凭据重放旧请求
      if (!isRenewedSameSession(capture)) {
        throw cause;
      }
      return action(accessToken.value);
    }
  }

  /** access 是否已过期或即将过期。 */
  function needsRefresh(skewMs = 30_000): boolean {
    if (!accessToken.value) return false;
    return deps.now() >= expiresAt.value - skewMs;
  }

  /** 启动时恢复会话。手动退出过则不恢复。 */
  function ensureSessionReady(force = false): boolean {
    if (currentUser.value) return true;
    if (manualLogout.value && !force) return false;
    const stored = deps.load();
    if (!stored) return false;
    accessToken.value = stored.accessToken;
    refreshToken.value = stored.refreshToken;
    expiresAt.value = stored.expiresAt;
    currentUser.value = stored.user;
    sessionGeneration.value += 1;
    lastRefreshTransition = null;
    return true;
  }

  /** 标记手动退出，阻止静默重登。 */
  function markManualLogout(): void {
    manualLogout.value = true;
  }

  function setManualLogout(value: boolean): void {
    manualLogout.value = value;
  }

  /** 退出：清本地并通知服务端吊销会话。 */
  async function logout(): Promise<void> {
    const token = refreshToken.value;
    const generation = sessionGeneration.value;
    try {
      if (token) {
        await deps.logoutRemote(token);
      }
    } catch {
      // 服务端吊销失败也要清本地，不能让用户困在已退出的界面
    }
    // 期间发生换号时不要清掉新会话
    if (generation === sessionGeneration.value) {
      manualLogout.value = true;
      clearSession();
    }
  }

  /** 发起删除意图，绑定当前账户与代际。 */
  function beginAccountDeletion(): DeletionIntent {
    const user = currentUser.value;
    if (!user) {
      throw new Error("未登录，无法注销");
    }
    return {
      userID: user.id,
      provider: user.provider,
      generation: sessionGeneration.value,
    };
  }

  /** 意图是否仍指向当前会话（防止重验成另一个用户后误删；允许同一账户在请求期间经 401 刷新续期）。 */
  function isDeletionIntentCurrent(intent: DeletionIntent): boolean {
    const user = currentUser.value;
    if (!user) return false;
    if (user.id !== intent.userID) return false;
    if (sessionGeneration.value === intent.generation) return true;
    return isRenewedSameSession({ userID: intent.userID, generation: intent.generation });
  }

  return {
    currentUser,
    accessToken,
    refreshToken,
    expiresAt,
    sessionGeneration,
    error,
    loading,
    manualLogout,
    isLoggedIn,
    applyCredentials,
    applyLoginResult,
    clearSession,
    captureSession,
    isCurrentSession,
    refreshAccess,
    performAuthorized,
    requestAuthorized: performAuthorized,
    needsRefresh,
    ensureSessionReady,
    markManualLogout,
    setManualLogout,
    logout,
    beginAccountDeletion,
    isDeletionIntentCurrent,
  };
}

export type SessionStore = ReturnType<typeof createSessionStore>;

let sharedSession: SessionStore | null = null;

function createDefaultSessionStore(): SessionStore {
  return createSessionStore({
    now: () => Date.now(),
    load: () => {
      if (hasManualLogout()) return null;
      return loadCredentials();
    },
    save: (credentials: AuthCredentials) => saveCredentials(credentials),
    clear: () => {
      clearCredentials();
      clearManualLogout();
    },
    refreshSession: async (token: string) => {
      const result = await refreshSession(token);
      return {
        accessToken: result.token,
        refreshToken: result.refresh_token,
        expiresAt: Date.now() + result.expires_in * 1000,
        user: result.user,
      };
    },
    logoutRemote: async (token: string) => {
      await logoutSession(token);
    },
  });
}

/** 全局会话单例。 */
export function useAppSession(): SessionStore {
  if (!sharedSession) {
    sharedSession = createDefaultSessionStore();
  }
  return sharedSession;
}

/** 使用全局会话执行受保护请求（401 刷新一次并重试 + 代际保护）。 */
export function performAuthorized<T>(action: (token: string) => Promise<T>): Promise<T> {
  return useAppSession().performAuthorized(action);
}

export const requestAuthorized = performAuthorized;
