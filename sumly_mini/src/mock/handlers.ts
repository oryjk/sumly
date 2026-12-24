import { isPreview } from "@/config/preview";
import { getMockUser, setMockNickname, type MockUser } from "@/mock/appData";
import { mockMarketSync, mockQuote, mockRealtime } from "@/mock/marketData";
import {
  BUILT_IN_KNOWLEDGE_ARTICLES,
  FALLBACK_KNOWLEDGE_LANG,
  FALLBACK_KNOWLEDGE_UPDATED_AT,
  FALLBACK_KNOWLEDGE_VERSION,
} from "@/utils/knowledge/fallback";
import type { MarketSeries } from "@/types/market";
import type { AuthProvider } from "@/types/auth";
import type { BackendApiResponse } from "@/types/backend";

type RequestMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

function appPath(url: string): string {
  // 不使用浏览器 URL API：mock 也要能在微信小程序运行时工作
  const withoutQuery = url.split("?")[0];
  const withoutOrigin = /^https?:\/\//i.test(withoutQuery)
    ? withoutQuery.replace(/^https?:\/\/[^/]+/i, "")
    : withoutQuery;
  const marker = "/api/v1/app";
  const index = withoutOrigin.indexOf(marker);
  if (index === -1) {
    return withoutOrigin;
  }
  return withoutOrigin.slice(index + marker.length);
}

function success<T>(data: T): BackendApiResponse<T> {
  return { code: 0, message: "ok", data };
}

function failure(message: string, code: number): BackendApiResponse<never> {
  return { code, message, data: null };
}

/** mock 会话状态：切换账号可验证跨账户隔离。 */
let mockProvider: AuthProvider = "wechat";
let mockSessionActive = false;
/** mock 审核态：默认已过审，允许 PUT 切换验证。 */
let mockMiniReviewing = false;

/** mock 持仓快照：按账户隔离，用于验证 CAS 与多账户隔离。 */
const mockSnapshots = new Map<string, { revision: string; document: unknown }>();
let mockRevision = 1;

function emptyMockDocument() {
  return { schemaVersion: 1, books: ["默认账本"], records: [] };
}

export function resetMockSession(): void {
  mockSessionActive = false;
  mockMiniReviewing = false;
}

let currentMockUserId = 1;

function mockUserId(): number {
  return currentMockUserId;
}

function asAuthUser(user: MockUser) {
  return {
    id: user.id,
    nickname: user.nickname,
    avatar_url: user.avatar_url,
    real_name: user.real_name,
    phone_number: user.phone_number,
    email: user.email,
    status: user.status,
    provider: mockProvider,
  };
}

function loginResult() {
  mockSessionActive = true;
  currentMockUserId = getMockUser().id;
  return success({
    token: "mock-access-token",
    refresh_token: "mock-refresh-token",
    expires_in: 900,
    user: asAuthUser(getMockUser()),
  });
}

export function tryMockHandler(method: RequestMethod, url: string, data: unknown): unknown | null {
  const path = appPath(url);
  const body = (data ?? {}) as Record<string, unknown>;

  // ---- 认证 ----
  if (path === "/auth/capabilities" && method === "GET") {
    return success({ apple: false, wechat: true, phone: true, email: true });
  }
  if (path === "/auth/wechat/session" && method === "POST") {
    if (typeof body.js_code !== "string" || !body.js_code.trim()) {
      return failure("微信登录 code 不能为空", 422);
    }
    mockProvider = "wechat";
    return loginResult();
  }
  if (path === "/auth/wechat/login" && method === "POST") {
    // 旧契约保持可用
    return success({ token: "mock-token", user: getMockUser() });
  }
  if (path === "/auth/phone/code" && method === "POST") {
    if (typeof body.phone_number !== "string") return failure("手机号无效", 422);
    return success({ retry_after: 60, expires_in: 300 });
  }
  if (path === "/auth/phone/login" && method === "POST") {
    if (typeof body.code !== "string" || body.code.length !== 6) {
      return failure("验证码无效", 401);
    }
    mockProvider = "phone";
    return loginResult();
  }
  if (path === "/auth/email/code" && method === "POST") {
    const purpose = body.purpose;
    if (purpose !== "register" && purpose !== "reset_password") {
      return failure("验证码用途无效", 422);
    }
    return success({ retry_after: 60, expires_in: 300 });
  }
  if (path === "/auth/email/register" && method === "POST") {
    if (typeof body.code !== "string" || body.code.length !== 6) {
      return failure("验证码无效", 401);
    }
    if (typeof body.password === "string" && body.password.length >= 8) {
      const nickname = typeof body.email === "string" ? body.email.split("@")[0] : "邮箱用户";
      setMockNickname(nickname || "邮箱用户");
    }
    mockProvider = "email";
    return loginResult();
  }
  if (path === "/auth/email/login" && method === "POST") {
    if (typeof body.password !== "string" || body.password.length < 8) {
      return failure("邮箱或密码不正确", 401);
    }
    mockProvider = "email";
    return loginResult();
  }
  if (path === "/auth/email/reset-password" && method === "POST") {
    if (typeof body.new_password !== "string" || body.new_password.length < 8) {
      return failure("密码不符合要求", 422);
    }
    return success({});
  }
  if (path === "/auth/refresh" && method === "POST") {
    if (!mockSessionActive) return failure("会话已失效", 401);
    return loginResult();
  }
  if (path === "/auth/logout" && method === "POST") {
    mockSessionActive = false;
    return success({});
  }
  if (path === "/auth/me" && method === "GET") {
    if (!mockSessionActive) return failure("未登录", 401);
    return success(asAuthUser(getMockUser()));
  }
  if (path === "/auth/account" && method === "DELETE") {
    if (body.confirmation !== "DELETE") return failure("需要确认", 422);
    mockSessionActive = false;
    return success({});
  }

  // ---- 旧用户接口（保留兼容） ----
  if (path === "/users/me" && method === "GET") {
    return success(getMockUser());
  }
  if (path === "/users/me" && method === "PATCH") {
    if (typeof body.nickname === "string" && body.nickname.trim()) {
      setMockNickname(body.nickname.trim());
    }
    return success(getMockUser());
  }

  // ---- 持仓提醒订阅消息 ----
  if (path === "/notifications/holding/capabilities" && method === "GET") {
    // mock 环境没有真实模板，如实报不可用——与生产未配置时行为一致
    return success({ available: false, template_id: null });
  }
  if (path === "/notifications/holding/grants" && method === "POST") {
    if (typeof body.js_code !== "string" || !body.js_code.trim()) {
      return failure("code 无效", 422);
    }
    if (typeof body.device_id !== "string" || !body.device_id) {
      return failure("设备标识无效", 422);
    }
    return success({ grant: "mock-notification-grant", expires_in: 900 });
  }
  if (path === "/notifications/holding/evaluate" && method === "POST") {
    if (typeof body.device_id !== "string" || typeof body.request_id !== "string") {
      return failure("参数无效", 422);
    }
    // mock 永远不声称已送达：状态未知，需按ID 查询恢复
    return success({ events: [] });
  }

  // ---- 持仓云同步 ----
  if (path === "/holdings" && method === "GET") {
    const key = `user:${mockUserId()}`;
    const snapshot = mockSnapshots.get(key);
    return success(snapshot ?? { revision: "0", document: emptyMockDocument() });
  }
  if (path === "/holdings" && method === "PUT") {
    const key = `user:${mockUserId()}`;
    const expected = Number(body.expectedRevision);
    const current = mockSnapshots.get(key);
    const currentRevision = current ? Number(current.revision) : 0;
    if (expected !== currentRevision) {
      return { code: 409, message: "revision 不匹配", data: null };
    }
    const next = {
      revision: String(currentRevision + 1),
      document: body.document ?? emptyMockDocument(),
    };
    mockSnapshots.set(key, next);
    mockRevision += 1;
    return success(next);
  }

  // ---- 小程序审核状态 ----
  if (path === "/mini-review/review-status" && method === "GET") {
    const query = url.split("?")[1] ?? "";
    const projectCode = queryValue(query, "project_code") || "sumly_mini";
    const version = queryValue(query, "version") || "0.1.0";
    return success({
      project_code: projectCode,
      version,
      version_code: 100,
      is_reviewing: mockMiniReviewing,
      status_text: mockMiniReviewing ? "正在审核" : "审核通过",
    });
  }
  if (path === "/mini-review/can-control" && method === "GET") {
    if (!mockSessionActive) return failure("未登录", 401);
    return success({ allowed: true });
  }
  if (path === "/mini-review/review-status" && method === "PUT") {
    if (!mockSessionActive) return failure("未登录", 401);
    if (typeof body.is_reviewing !== "boolean") {
      return failure("参数无效", 422);
    }
    const projectCode = typeof body.project_code === "string" && body.project_code.trim()
      ? body.project_code.trim()
      : "sumly_mini";
    const version = typeof body.version === "string" && body.version.trim()
      ? body.version.trim()
      : "0.1.0";
    mockMiniReviewing = body.is_reviewing;
    return success({
      project_code: projectCode,
      version,
      version_code: 100,
      is_reviewing: mockMiniReviewing,
      status_text: mockMiniReviewing ? "正在审核" : "审核通过",
    });
  }

  // ---- 行情 ----
  if (path === "/market/gold/quote" && method === "GET") {
    return success(mockQuote("xauusd"));
  }
  if (path === "/market/gold/realtime" && method === "GET") {
    return success(mockRealtime("xauusd"));
  }
  if (path === "/market/gold/instruments/au9999/quote" && method === "GET") {
    return success(mockQuote("au9999"));
  }
  if (path === "/market/gold/instruments/au9999/realtime" && method === "GET") {
    return success(mockRealtime("au9999"));
  }
  if (path === "/market/gold/sync" && method === "GET") {
    const query = url.split("?")[1] ?? "";
    const series = queryValue(query, "series") ?? "xauusd";
    const cursor = queryValue(query, "cursor");
    return success(mockMarketSync(series as MarketSeries, cursor ?? undefined));
  }
  if (
    (path === "/market/gold/instruments/au9999/technicals" ||
      path === "/market/gold/instruments/xauusd/technicals") &&
    method === "GET"
  ) {
    const isDomestic = path.includes("/au9999/");
    const base = isDomestic ? 968.42 : 4288.66;
    return success({
      instrument: isDomestic ? "au9999" : "xauusd",
      unit: isDomestic ? "CNY/g" : "USD/troy_oz",
      points: [
        {
          date: "2026-01-02",
          ma5: base * 0.996,
          ma10: base * 0.992,
          ma20: base * 0.985,
          boll: [base * 1.02, base * 0.99, base * 0.96],
          macd: [1.8, 1.2, 1.2],
          rsi: 56.4,
          kdj: [62.1, 58.3, 69.7],
        },
      ],
      regime: {
        state: "ranging",
        window_days: 20,
        as_of_date: "2026-01-02",
        adx14: 18.4,
        efficiency_ratio: 0.24,
        box_start_date: "2025-12-08",
        box_end_date: "2026-01-02",
        box_low: base * 0.97,
        box_high: base * 1.02,
        box_width_pct: 5.15,
        breakout_direction: "none",
        oscillator_suitability: "high",
      },
    });
  }

  // ---- 黄金课堂 ----
  if (path === "/knowledge/articles" && method === "GET") {
    return success({
      lang: FALLBACK_KNOWLEDGE_LANG,
      version: FALLBACK_KNOWLEDGE_VERSION,
      updated_at: FALLBACK_KNOWLEDGE_UPDATED_AT,
      articles: BUILT_IN_KNOWLEDGE_ARTICLES,
    });
  }

  // ---- 黄金温度计与宏观看板 ----
  if (path === "/macro/temperature" && method === "GET") {
    return success({
      as_of: "2026-01-02",
      model_version: "v2",
      degraded: false,
      missing_factors: [],
      score: 54.5,
      level: "neutral",
      level_label: "中性区间",
      change_1d: 1.2,
      change_5d: -2.4,
      volatility_alert: false,
      volatility_note: "",
      macro_regime: {
        score: 68.0,
        regime: "tailwind",
        label: "支撑偏强",
        summary: "实际利率下行与央行购金构成中长期支撑。",
        degraded: false,
        missing_pillars: [],
        stale_pillars: [],
        pillars: [
          { key: "us_debt", name: "美债规模压力", weight: 0.15, score: 78, available: true, stale: false, value: 36.2, unit: "万亿美元", as_of: "2026-01-02", note: "债务规模维持高位" },
          { key: "fiscal_burden", name: "美国财政负担", weight: 0.2, score: 72, available: true, stale: false, value: 18.5, unit: "%", as_of: "2025-12-31", note: "付息占比偏高" },
          { key: "central_bank", name: "央行净购金", weight: 0.25, score: 80, available: true, stale: false, value: 1020, unit: "吨", as_of: "2025-12-31", note: "全球央行维持净购金" },
          { key: "real_yield", name: "10Y 实际利率", weight: 0.15, score: 52, available: true, stale: false, value: 1.78, unit: "%", as_of: "2026-01-02", note: "高位震荡" },
          { key: "dollar_cycle", name: "美元信用周期", weight: 0.25, score: 58, available: true, stale: false, value: 103.2, unit: "点", as_of: "2026-01-02", note: "中性区间" },
        ],
      },
      action_guide: {
        signal: "neutral",
        title: "均衡观察",
        summary: "短期热度居中，长期宏观背景偏强。",
        dca_multiplier: 1.0,
        dca_label: "常规节奏",
        ma200_deviation_pct: 8.2,
        ma200_note: "高于 200 日均线 8.2%",
        domestic_premium_pct: 0.4,
        domestic_premium_note: "沪伦价差处于常规区间",
        disclaimer: "以上内容为客观数据展示与历史统计，不构成投资建议。",
      },
      dimensions: [
        { key: "momentum", name: "价格动量", weight: 0.25, score: 58, available: true, status: "ok", summary: "短中期趋势温和", metrics: { rsi14: 56.4 } },
        { key: "volatility", name: "波动与拥挤度", weight: 0.2, score: 50, available: true, status: "ok", summary: "波动率适中", metrics: { hv20: 14.2 } },
      ],
    });
  }
  if (path === "/macro/temperature/history" && method === "GET") {
    const query = url.split("?")[1] ?? "";
    const range = queryValue(query, "range") || "1y";
    return success({
      range,
      model_version: "v2",
      // 独立演示账本使用相对日期，避免各月的温度视图固定在旧样本月份。
      points: isPreview ? Array.from({ length: 90 }, (_, i) => {
        const days = 89 - i;
        return {
          date: new Date(Date.now() - days * 86400000).toISOString().slice(0, 10),
          score: [54.5, 53.3, 51.8, 52.1, 55.8, 56.9, 57.2][days % 7],
          level: "neutral",
          gold_price_usd: null,
        };
      }) : [
        { date: "2025-12-01", score: 51.0, level: "neutral", gold_price_usd: 4180.0 },
        { date: "2026-01-02", score: 54.5, level: "neutral", gold_price_usd: 4288.66 },
      ],
    });
  }
  if (path === "/macro/treasury" && method === "GET") {
    return success({
      as_of: "2026-01-02",
      summary: {
        total_debt_trillion_usd: 36.2,
        debt_change_yoy_trillion: 2.1,
        debt_to_gdp_pct: 122.4,
        interest_to_revenue_pct: 18.5,
        fiscal_stress_score: 76.0,
        fiscal_level: "high",
        real_yield_level: "moderate",
        yield_10y_nominal_pct: 4.18,
        yield_2y_nominal_pct: 3.92,
        spread_10y_2y_pct: 0.26,
        yield_10y_real_pct: 1.78,
        breakeven_10y_pct: 2.4,
        tlt_price: 92.4,
        gold_impact_note: "美债规模与付息压力高位运行，对黄金中长期形成支撑。",
      },
      cards: [],
      debt_series: [
        { date: "2025-07-01", value: 35.4 },
        { date: "2026-01-02", value: 36.2 },
      ],
      real_yield_series: [
        { date: "2025-07-01", value: 1.92 },
        { date: "2026-01-02", value: 1.78 },
      ],
      nominal_yield_series: [
        { date: "2025-07-01", value: 4.35 },
        { date: "2026-01-02", value: 4.18 },
      ],
    });
  }
  if (path === "/macro/indicators" && method === "GET") {
    return success({
      sections: [
        {
          id: "rates",
          kind: "percentile",
          score: 62,
          level: "warm",
          name_zh: "利率与美债",
          description: "美债收益率与实际利率环境",
          indicators: [
            {
              series_id: "DFII10",
              name_zh: "美国 10 年期实际利率",
              section: "rates",
              unit: "%",
              frequency: "daily",
              source: "FRED",
              gold_relation: "inverse",
              plain_note: "实际利率下行通常利好无息资产黄金。",
              latest_date: "2026-01-02",
              latest_value: 1.78,
              change_5d: -0.04,
              change_20d: -0.11,
              change_3m: -0.18,
              change_yoy: -0.25,
              percentile_3y: 58,
              sparkline: [1.95, 1.88, 1.82, 1.78],
            },
          ],
        },
      ],
    });
  }
  if (path.startsWith("/macro/indicators/") && method === "GET") {
    const seriesId = decodeURIComponent(path.slice("/macro/indicators/".length));
    const query = url.split("?")[1] ?? "";
    const range = queryValue(query, "range") || "3y";
    return success({
      series_id: seriesId,
      name_zh: seriesId === "DFII10" ? "美国 10 年期实际利率" : seriesId,
      section: "rates",
      unit: "%",
      frequency: "daily",
      source: "FRED",
      gold_relation: "inverse",
      plain_note: "历史数据仅作客观观测参考。",
      latest_date: "2026-01-02",
      latest_value: 1.78,
      change_5d: -0.04,
      change_20d: -0.11,
      change_3m: -0.18,
      change_yoy: -0.25,
      percentile_3y: 58,
      sparkline: [1.95, 1.88, 1.82, 1.78],
      range,
      percentiles: [{ window: "3y", percentile: 58, observation_count: 750 }],
      last_synced_at: "2026-01-02T08:00:00Z",
      sync_status: "ok",
      observations: [
        { date: "2025-12-01", value: 1.9 },
        { date: "2026-01-02", value: 1.78 },
      ],
    });
  }
  if (path === "/macro/cot/gold" && method === "GET") {
    const query = url.split("?")[1] ?? "";
    const range = queryValue(query, "range") || "3y";
    return success({
      series_id: "GOLD_COT",
      range,
      latest: {
        date: "2025-12-30",
        mm_long: 245000,
        mm_short: 42000,
        mm_net: 203000,
        swap_long: 61000,
        swap_short: 270000,
        swap_net: -209000,
        open_interest: 512000,
        mm_net_ratio_pct: 39.6,
      },
      summary: {
        mm_net_change_1w: 4200,
        mm_net_tonnes: 631.4,
        mm_net_ratio_percentile_3y: 62.5,
        percentile_window: "3y",
        percentile_value: 62.5,
        percentile_obs_count: 156,
        crowding_level: "neutral",
      },
      points: [
        {
          date: "2025-12-23",
          mm_long: 240000,
          mm_short: 41200,
          mm_net: 198800,
          swap_long: 60500,
          swap_short: 266000,
          swap_net: -205500,
          open_interest: 505000,
          mm_net_ratio_pct: 39.3,
        },
        {
          date: "2025-12-30",
          mm_long: 245000,
          mm_short: 42000,
          mm_net: 203000,
          swap_long: 61000,
          swap_short: 270000,
          swap_net: -209000,
          open_interest: 512000,
          mm_net_ratio_pct: 39.6,
        },
      ],
    });
  }

  // ---- 远程配置、埋点与意见反馈 ----
  if (path === "/config" && method === "GET") {
    return success({
      membership_paywall: {
        macro_requires_membership: false,
        chanlun_requires_membership: false,
        pro_features_gate_enabled: false,
        onboarding_paywall_enabled: false,
        membership_entry_visible: true,
        free_access_notice: "",
      },
      updated_at: "2026-01-02T08:00:00Z",
    });
  }
  if (path === "/events" && method === "POST") {
    return success({ accepted: true });
  }
  if (path === "/feedback" && method === "POST") {
    if (typeof body.content !== "string" || !body.content.trim()) {
      return failure("反馈内容不能为空", 422);
    }
    return success({
      id: Date.now(),
      category: typeof body.category === "string" ? body.category : "other",
      content: body.content.trim(),
      contact: typeof body.contact === "string" ? body.contact : "",
      attachments: [],
      status: "new",
      admin_reply: "",
      replied_at: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
  }
  if (path === "/feedback/mine" && method === "GET") {
    return success({ items: [] });
  }
  return null;
}

/** 从 query 串中取值，不依赖 URLSearchParams 以兼容小程序运行时。 */
function queryValue(query: string, key: string): string | null {
  for (const pair of query.split("&")) {
    if (!pair) continue;
    const separator = pair.indexOf("=");
    const name = separator === -1 ? pair : pair.slice(0, separator);
    if (name !== key) continue;
    const raw = separator === -1 ? "" : pair.slice(separator + 1);
    return decodeURIComponent(raw);
  }
  return null;
}
