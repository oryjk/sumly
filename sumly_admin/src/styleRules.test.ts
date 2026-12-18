import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";

const ROOT = "src";
const TOKEN_FILES = new Set(["styles/tokens.css", "styles/foundation.css"]);
const UI_PREFIX = "components/ui/";

async function walk(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const rel = path.posix.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(rel)));
    else files.push(rel);
  }
  return files;
}

async function sourceFiles(): Promise<string[]> {
  const files = (await walk(ROOT)).filter(
    (file) => /\.(css|ts|tsx)$/.test(file) && !file.endsWith(".test.ts"),
  );
  return files.sort();
}

const COLOR_LITERAL = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(/;
const GRADIENT =
  /\b(?:linear|radial|conic)-gradient\(|\bbg-(?:gradient-to|linear-to|radial-to|conic-to)-/;
// 工具类必须是一个完整的类名标记：前面只能是空白或引号，不能是连字符，
// 否则 users-form-grid 这类语义化类名会被误判。
const UTILITY_IN_CLASS_NAME =
  /className="[^"]*(?<![\w-])(?:flex|grid|hidden|inline-flex|items-\S+|justify-\S+|gap-\S+|p[xytblr]?-\S+|m[xytblr]?-\S+|w-\S+|h-\S+|text-(?:xs|sm|base|lg|xl|center|left|right|muted-foreground|foreground|primary|destructive)\b|bg-\S+|border(?:-\S+)?|rounded(?:-\S+)?|shadow(?:-\S+)?)(?=[\s"])/;

test("color literals live only in token files", async () => {
  for (const file of await sourceFiles()) {
    if (TOKEN_FILES.has(file.slice(ROOT.length + 1))) continue;
    assert.doesNotMatch(await readFile(file, "utf8"), COLOR_LITERAL, file);
  }
});

test("no gradients anywhere", async () => {
  for (const file of await sourceFiles()) {
    assert.doesNotMatch(await readFile(file, "utf8"), GRADIENT, file);
  }
});

test("arbitrary color and pixel values are never used", async () => {
  for (const file of await sourceFiles()) {
    assert.doesNotMatch(await readFile(file, "utf8"), /-\[(?:#|[0-9.]+px\b)/, file);
  }
});

test("structural arbitrary values stay inside ui components", async () => {
  for (const file of await sourceFiles()) {
    if (file.endsWith(".css") || file.startsWith(`${ROOT}/${UI_PREFIX}`)) continue;
    assert.doesNotMatch(await readFile(file, "utf8"), /-\[/, file);
  }
});

test("page code uses semantic class names instead of tailwind utilities", async () => {
  for (const file of await sourceFiles()) {
    if (!file.endsWith(".tsx") || file.startsWith(`${ROOT}/${UI_PREFIX}`)) continue;
    assert.doesNotMatch(await readFile(file, "utf8"), UTILITY_IN_CLASS_NAME, file);
  }
});

test("non-token stylesheets use tokens instead of px literals", async () => {
  for (const file of await sourceFiles()) {
    if (!file.endsWith(".css") || TOKEN_FILES.has(file.slice(ROOT.length + 1))) continue;
    const lines = (await readFile(file, "utf8")).split("\n");
    lines.forEach((line, index) => {
      if (/@media/.test(line)) return;
      assert.doesNotMatch(line, /\b[0-9.]+px\b/, `${file}:${index + 1}`);
    });
  }
});

// 控制者补充：样式只能指向真实存在的组件，避免 data-slot 与外观规则再次对不上。
test("every data-slot painted by foundation.css is rendered by a ui component", async () => {
  const foundation = await readFile(`${ROOT}/styles/foundation.css`, "utf8");
  const painted = new Set(
    [...foundation.matchAll(/\[data-slot="([a-z0-9-]+)"\]/g)].map((match) => match[1]),
  );
  const rendered = new Set<string>();
  for (const file of (await sourceFiles()).filter((file) => file.startsWith(`${ROOT}/${UI_PREFIX}`))) {
    for (const match of (await readFile(file, "utf8")).matchAll(/\bdata-slot="([a-z0-9-]+)"/g)) {
      rendered.add(match[1]);
    }
  }
  for (const slot of painted) {
    assert.ok(rendered.has(slot), `foundation.css 画了 [data-slot="${slot}"]，但没有组件渲染它`);
  }
});

// 设计系统修正补充：styles.css 用 source(none) 关掉了自动扫描，Tailwind 只认 @source 登记的目录。
// 路径写错时构建既不报错也不警告，只是工具类全部消失，所以在这里检查每个目录确实存在并且里面有组件文件。
test("every @source directory in styles.css exists and holds component files", async () => {
  const entry = await readFile(`${ROOT}/styles.css`, "utf8");
  const sources = [...entry.matchAll(/@source\s+["']([^"']+)["']/g)].map((match) => match[1]);
  if (/@import\s+["']tailwindcss["']\s+source\(none\)/.test(entry)) {
    assert.ok(sources.length > 0, "styles.css 关掉了自动扫描，却没有登记任何 @source 目录");
  }
  for (const source of sources) {
    assert.doesNotMatch(source, /[*{]/, `@source "${source}" 是通配符，这条规则只检查目录`);
    // 与 Tailwind 的解析一致：路径相对 styles.css 所在的目录（src/）
    let files: string[] = [];
    try {
      files = await walk(path.resolve(ROOT, source));
    } catch {
      files = [];
    }
    assert.ok(files.length > 0, `@source "${source}" 指向的目录不存在或为空（路径相对 src/styles.css）`);
    assert.ok(files.some((file) => /\.tsx?$/.test(file)), `@source "${source}" 里没有组件文件`);
  }
});
