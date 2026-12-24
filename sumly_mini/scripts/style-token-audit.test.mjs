import { describe, expect, test } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

// 全局样式与跨端架构规范机器审计（随 `bun test` 自动执行）：
// 1. 字号、内边距、间距、圆角这四类属性只引用 token，不直接写数字：
//    - 数值和通用 token 完全一致的（如 16rpx → var(--gold-space-16)）新文件一律不许写死；
//    - 存量页面/组件的硬编码值按文件登记在 LEGACY_OFF_SCALE（只许减不许增）；
//    - calc(... env(safe-area-inset-*) ...) 与 0 不检查。
// 2. 禁止在 .vue <style> 中直接引用第一层原始变量 `--gold-primitive-*`。
// 3. 禁止在 .vue <style> 中使用 `[disabled]` 属性选择器（触发微信 WXSS 警告，应改用修饰 class）。
// 4. 禁止在 src/ 运行时代码中使用浏览器 DOM / Web Storage API。
// 5. 单个 .vue 文件不超过 600 行（存量超标文件登记在 LEGACY_OVERSIZED_VUE，只许减不许增）。
// 6. 展示组件（src/components/**、src/pages/**/components/**）禁止直接调用 uni.showModal（存量登记在 LEGACY_MODAL_COMPONENTS，只许减不许增）。
const SRC = fileURLToPath(new URL("../src", import.meta.url));
const GOLD_TOKENS_PATH = join(SRC, "styles/gold-tokens.css");
const UNI_CSS_PATH = join(SRC, "uni.css");

// 若 gold-tokens.css 尚未合入，回退到默认 --gold-* 刻度定义，确保审计单测独立可跑。
const FALLBACK_TOKENS = `
page {
  --gold-primitive-space-4: 4rpx;
  --gold-primitive-space-8: 8rpx;
  --gold-primitive-space-12: 12rpx;
  --gold-primitive-space-16: 16rpx;
  --gold-primitive-space-20: 20rpx;
  --gold-primitive-space-24: 24rpx;
  --gold-primitive-space-28: 28rpx;
  --gold-primitive-space-32: 32rpx;
  --gold-primitive-space-40: 40rpx;
  --gold-primitive-space-48: 48rpx;
  --gold-primitive-font-22: 22rpx;
  --gold-primitive-font-24: 24rpx;
  --gold-primitive-font-26: 26rpx;
  --gold-primitive-font-28: 28rpx;
  --gold-primitive-font-30: 30rpx;
  --gold-primitive-font-32: 32rpx;
  --gold-primitive-font-36: 36rpx;
  --gold-primitive-font-40: 40rpx;
  --gold-primitive-radius-xs: 6rpx;
  --gold-primitive-radius-sm: 12rpx;
  --gold-primitive-radius-md: 16rpx;
  --gold-primitive-radius-lg: 20rpx;
  --gold-primitive-radius-xl: 24rpx;
  --gold-primitive-radius-round: 999rpx;
  --gold-space-4: var(--gold-primitive-space-4);
  --gold-space-8: var(--gold-primitive-space-8);
  --gold-space-12: var(--gold-primitive-space-12);
  --gold-space-16: var(--gold-primitive-space-16);
  --gold-space-20: var(--gold-primitive-space-20);
  --gold-space-24: var(--gold-primitive-space-24);
  --gold-space-28: var(--gold-primitive-space-28);
  --gold-space-32: var(--gold-primitive-space-32);
  --gold-space-40: var(--gold-primitive-space-40);
  --gold-space-48: var(--gold-primitive-space-48);
  --gold-font-22: var(--gold-primitive-font-22);
  --gold-font-24: var(--gold-primitive-font-24);
  --gold-font-26: var(--gold-primitive-font-26);
  --gold-font-28: var(--gold-primitive-font-28);
  --gold-font-30: var(--gold-primitive-font-30);
  --gold-font-32: var(--gold-primitive-font-32);
  --gold-font-36: var(--gold-primitive-font-36);
  --gold-font-40: var(--gold-primitive-font-40);
  --gold-radius-xs: var(--gold-primitive-radius-xs);
  --gold-radius-sm: var(--gold-primitive-radius-sm);
  --gold-radius-md: var(--gold-primitive-radius-md);
  --gold-radius-lg: var(--gold-primitive-radius-lg);
  --gold-radius-xl: var(--gold-primitive-radius-xl);
  --gold-radius-round: var(--gold-primitive-radius-round);
}
`;

const TOKENS = existsSync(GOLD_TOKENS_PATH) ? readFileSync(GOLD_TOKENS_PATH, "utf8") : FALLBACK_TOKENS;

const AUDITED_PROPERTY =
  /^(font-size|gap|row-gap|column-gap|padding(-(top|right|bottom|left))?|border(-(top|bottom)-(left|right))?-radius)$/;
const LITERAL = /(?<![\w.-])(\d+(?:\.\d+)?)(rpx|px)\b/g;
const SCALE_RADIUS = ["xs", "sm", "md", "lg", "xl", "round"];
const MAX_VUE_LINES = 600;
const FORBIDDEN_DOM_API_RE =
  /\b(document\.(createElement|getElementById|querySelector|querySelectorAll|body|head)|localStorage\.|sessionStorage\.|new\s+Image\s*\()/g;

/** 存量超过 600 行的 .vue 文件行数上限（只许减不许增，新文件不得超过 600 行）。 */
const LEGACY_OVERSIZED_VUE = {};

/** 存量未迁移为 token 的字号/内边距/gap/圆角硬编码数量上限（按文件登记，只许减不许增；新文件必须为 0）。 */
const LEGACY_OFF_SCALE = {
  "components/GoldInput/GoldInput.vue": 2,
  "components/GoldTabBar/GoldTabBar.vue": 3,
  "pages/holdings/calculator.vue": 13,
  "pages/holdings/calendar.vue": 17,
  "pages/holdings/components/DisposeHolding.vue": 10,
  "pages/holdings/components/HoldingAlerts.vue": 16,
  "pages/holdings/components/HoldingCard.vue": 13,
  "pages/holdings/components/ProfitBreakdown.vue": 12,
  "pages/holdings/components/PurchaseFields.vue": 12,
  "pages/holdings/components/RecoveryFields.vue": 7,
  "pages/holdings/detail.vue": 7,
  "pages/holdings/edit.vue": 16,
  "pages/holdings/index.vue": 21,
  "pages/home/components/GoldChart.vue": 5,
  "pages/home/components/QuoteHeader.vue": 11,
  "pages/home/index.vue": 13,
  "pages/user/components/AccountActions.vue": 2,
  "pages/user/components/AuthenticationForm.vue": 11,
  "pages/user/components/SyncStatus.vue": 7,
  "pages/user/index.vue": 1,
};

/** 存量在展示组件里直接调用 uni.showModal 的文件（只许减不许增，清理后移除）。 */
const LEGACY_MODAL_COMPONENTS = new Set(["pages/user/components/AccountActions.vue"]);

/** gold-tokens.css 里通用刻度 token 的取值：rpx 数值 → token 名。 */
export function scaleTokens(tokens) {
  const primitive = (name) => tokens.match(new RegExp(`--gold-primitive-${name}:\\s*([\\d.]+)rpx`))?.[1];
  const direct = (name) => tokens.match(new RegExp(`--gold-${name}:\\s*([\\d.]+)rpx`))?.[1];
  const table = (kind, names) => {
    const out = new Map();
    for (const name of names) {
      let value;
      if (new RegExp(`--gold-${kind}-${name}:\\s*var\\(--gold-primitive-${kind}-${name}\\)`).test(tokens)) {
        value = primitive(`${kind}-${name}`);
      } else {
        value = direct(`${kind}-${name}`);
      }
      if (value !== undefined && !out.has(value)) out.set(value, `--gold-${kind}-${name}`);
    }
    return out;
  };
  const numbered = (kind) => [...tokens.matchAll(new RegExp(`--gold-${kind}-(\\d+):`, "g"))].map((m) => m[1]);
  return {
    space: new Map([...table("space", numbered("space"))].filter(([value, name]) => name === `--gold-space-${value}`)),
    font: new Map([...table("font", numbered("font"))].filter(([value, name]) => name === `--gold-font-${value}`)),
    radius: table("radius", SCALE_RADIUS),
  };
}

export function extractStyleContent(source) {
  return [...source.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)]
    .map((m) => m[1])
    .join("\n")
    .replace(/\/\*[\s\S]*?\*\//g, "");
}

/** 找出 <style> 中这四类属性里写死的数字；返回 { onScale, offScale } 两类。 */
export function findLiteralSizes(source, scale) {
  const style = extractStyleContent(source);
  const onScale = [];
  const offScale = [];
  for (const [, property, value] of style.matchAll(/(?<![\w-])([\w-]+)\s*:\s*([^;{}]+);/g)) {
    if (!AUDITED_PROPERTY.test(property) || value.includes("env(")) continue;
    const table = property === "font-size" ? scale.font : property.endsWith("radius") ? scale.radius : scale.space;
    for (const [literal, number, unit] of value.matchAll(LITERAL)) {
      if (Number(number) === 0) continue;
      const entry = `${property}: ${literal}`;
      if (unit === "rpx" && table.has(number)) onScale.push(`${entry} → var(${table.get(number)})`);
      else offScale.push(entry);
    }
  }
  return { onScale, offScale };
}

export function findStyleRuleViolations(source) {
  const style = extractStyleContent(source);
  return {
    primitiveRefs: [...style.matchAll(/--gold-primitive-[\w-]+/g)].map((m) => m[0]),
    disabledSelectors: [...style.matchAll(/\[disabled[^\]]*\]/g)].map((m) => m[0]),
  };
}

function listFiles(dir, extRe) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const filePath = join(dir, entry.name);
    if (entry.isDirectory()) return listFiles(filePath, extRe);
    return extRe.test(entry.name) && !entry.name.endsWith(".test.ts") ? [filePath] : [];
  });
}

const scale = scaleTokens(TOKENS);

describe("style token audit helpers", () => {
  test("reads the general scale from gold-tokens", () => {
    expect(scale.space.get("16")).toBe("--gold-space-16");
    expect(scale.font.get("28")).toBe("--gold-font-28");
    expect(scale.radius.get("16")).toBe("--gold-radius-sm");
    expect(scale.radius.get("20")).toBe("--gold-radius-md");
    expect(scale.radius.has("15")).toBe(false);
  });

  test("splits literals into on-scale and off-scale, skipping comments, zero and safe-area calc", () => {
    const source = `<template/><style>
/* padding: 16rpx; */
.a { padding: 16rpx 25rpx; font-size: 28rpx; border-radius: 15rpx; gap: 0; }
.b { padding-bottom: calc(28rpx + env(safe-area-inset-bottom)); margin: 16rpx; width: 16rpx; }
.c { padding: var(--gold-space-16); font-size: 12px; }
</style>`;
    const { onScale, offScale } = findLiteralSizes(source, scale);
    expect(onScale).toEqual(["padding: 16rpx → var(--gold-space-16)", "font-size: 28rpx → var(--gold-font-28)"]);
    expect(offScale).toEqual(["padding: 25rpx", "border-radius: 15rpx", "font-size: 12px"]);
  });

  test("detects --gold-primitive-* and [disabled] selectors in <style> while ignoring comments", () => {
    const source = `<template/><style>
/* .btn[disabled] { color: var(--gold-primitive-ink); } */
.btn[disabled] { background: var(--gold-primitive-gold); }
</style>`;
    expect(findStyleRuleViolations(source)).toEqual({
      primitiveRefs: ["--gold-primitive-gold"],
      disabledSelectors: ["[disabled]"],
    });
  });
});

describe("mini-program style token & architecture audit", () => {
  const files = listFiles(SRC, /\.vue$/)
    .filter((filePath) => {
      const name = relative(SRC, filePath).replaceAll("\\", "/");
      return name.startsWith("pages/") || name.startsWith("components/");
    })
    .map((filePath) => {
      const raw = readFileSync(filePath, "utf8");
      return {
        name: relative(SRC, filePath).replaceAll("\\", "/"),
        raw,
        lineCount: raw.split("\n").length,
        ...findLiteralSizes(raw, scale),
        ...findStyleRuleViolations(raw),
      };
    });

  test("hardcoded font-size / padding / gap / border-radius stay within legacy ceilings (new files must be 0)", () => {
    const violations = files
      .map((file) => {
        const total = file.onScale.length + file.offScale.length;
        const limit = LEGACY_OFF_SCALE[file.name] ?? 0;
        return total > limit ? `${file.name}: ${total} hardcoded size literals > ceiling ${limit}` : null;
      })
      .filter(Boolean);
    expect(violations).toEqual([]);
  });

  for (const violation of ["primitiveRefs", "disabledSelectors"]) {
    test(`no ${violation} in Vue styles`, () => {
      expect(files.flatMap((file) => file[violation].map((entry) => `${file.name} ${entry}`))).toEqual([]);
    });
  }

  test("shared design tokens have no duplicate declarations across shared CSS files", () => {
    const cssFiles = [GOLD_TOKENS_PATH, UNI_CSS_PATH].filter((p) => existsSync(p));
    expect(cssFiles.length).toBeGreaterThan(0);
    const allNames = [];
    for (const cssPath of cssFiles) {
      const css = readFileSync(cssPath, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
      const globals = [
        ...css.matchAll(/(?:^|})\s*(?:(?:page|:root)\s*,\s*)*(?:page|:root)\s*\{([^}]*)/g),
      ].map((match) => match[1]);
      const names = [...globals.join("\n").matchAll(/(--gold-[\w-]+)\s*:/g)].map((match) => match[1]);
      allNames.push(...names);
    }
    expect(allNames.length).toBeGreaterThan(0);
    expect(allNames.filter((name, index) => allNames.indexOf(name) !== index)).toEqual([]);
  });

  test(".vue files do not exceed the 600-line split threshold (or legacy ceiling)", () => {
    const oversized = files
      .filter((file) => file.lineCount > (LEGACY_OVERSIZED_VUE[file.name] ?? MAX_VUE_LINES))
      .map(
        (file) => `${file.name}: ${file.lineCount} lines > ${LEGACY_OVERSIZED_VUE[file.name] ?? MAX_VUE_LINES}`,
      );
    expect(oversized).toEqual([]);
  });

  test("display components do not call uni.showModal directly (excluding legacy allowlist)", () => {
    const modalInComponents = files
      .filter((file) => file.name.startsWith("components/") || file.name.includes("/components/"))
      .filter((file) => !LEGACY_MODAL_COMPONENTS.has(file.name))
      .filter((file) => /\buni\.showModal\b/.test(file.raw))
      .map((file) => file.name);
    expect(modalInComponents).toEqual([]);
  });

  test("runtime code does not use forbidden browser DOM or Web Storage APIs", () => {
    const runtimeFiles = listFiles(SRC, /\.(vue|ts)$/);
    const domViolations = runtimeFiles.flatMap((filePath) => {
      const name = relative(SRC, filePath).replaceAll("\\", "/");
      const raw = readFileSync(filePath, "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
      return [...raw.matchAll(FORBIDDEN_DOM_API_RE)].map((m) => `${name}: ${m[0]}`);
    });
    expect(domViolations).toEqual([]);
  });
});
