/**
 * 零 DOM、跨端安全（微信小程序 / H5）轻量 Markdown 解析器。
 *
 * 对齐 iOS `SumlyMarkdownParser`：
 * - 块级：标题（`#`–`######`，重点样式化 `##`/`###`）、段落（保留段内单换行适配中文短句）、
 *   无序列表（`-` / `*` / `+` / `•`）、有序列表（`1.` / `1)` / `①`–`⑳`）、引用块（`>`）、分割线；
 * - 行内：`**加粗**`、`__加粗__`（词边界）、`*斜体*`、`` `行内代码` ``、反斜杠转义；
 * - 未闭合定界符按原文安全输出，绝不抛错、不依赖任何浏览器 DOM API。
 */

export type MarkdownSpanType = "text" | "strong" | "code" | "emphasis";

export interface MarkdownSpan {
  type: MarkdownSpanType;
  text: string;
}

export interface MarkdownOrderedItem {
  number: string;
  spans: MarkdownSpan[];
}

export type MarkdownLeafBlock =
  | { type: "heading"; level: 1 | 2 | 3 | 4 | 5 | 6; text: string; spans: MarkdownSpan[] }
  | { type: "paragraph"; text: string; spans: MarkdownSpan[] }
  | { type: "bullet_list"; items: MarkdownSpan[][] }
  | { type: "ordered_list"; items: MarkdownOrderedItem[] }
  | { type: "thematic_break" };

export type MarkdownBlock =
  | MarkdownLeafBlock
  | { type: "blockquote"; blocks: MarkdownLeafBlock[] };

const ESCAPABLE_CHARS = new Set("\\`*_[]()#+-.!|>~");

function isWordChar(ch: string): boolean {
  return /[A-Za-z0-9]/.test(ch);
}

function isWordBoundaryBefore(chars: readonly string[], index: number): boolean {
  return index === 0 || !isWordChar(chars[index - 1]);
}

function isWordBoundaryAfter(chars: readonly string[], index: number): boolean {
  return index >= chars.length || !isWordChar(chars[index]);
}

function parseHeadingLine(trimmed: string): { level: 1 | 2 | 3 | 4 | 5 | 6; text: string } | null {
  let hashes = 0;
  while (hashes < trimmed.length && trimmed[hashes] === "#") {
    hashes += 1;
  }
  if (hashes < 1 || hashes > 6) return null;
  if (trimmed[hashes] !== " ") return null;
  let text = trimmed.slice(hashes + 1).trim();
  while (text.endsWith("#")) {
    text = text.slice(0, -1).trimEnd();
  }
  text = text.trim();
  if (!text) return null;
  return { level: hashes as 1 | 2 | 3 | 4 | 5 | 6, text };
}

function isThematicBreakLine(trimmed: string): boolean {
  const compact = trimmed.replace(/ /g, "");
  if (compact.length < 3) return false;
  const marker = compact[0];
  if (marker !== "-" && marker !== "*" && marker !== "_") return false;
  for (let i = 1; i < compact.length; i += 1) {
    if (compact[i] !== marker) return false;
  }
  return true;
}

/** 解析无序列表行：`- ` / `* ` / `+ ` 或旧式 `•`。 */
export function parseBulletLine(trimmed: string): string | null {
  if (!trimmed) return null;
  const first = trimmed[0];
  if (first === "•") {
    const text = trimmed.slice(1).trim();
    return text || null;
  }
  if (first !== "-" && first !== "*" && first !== "+") return null;
  if (trimmed[1] !== " ") return null;
  const text = trimmed.slice(2).trim();
  return text || null;
}

/** 解析有序列表行：`1. ` / `1) ` 或旧式圆圈序号 `①`–`⑳`。 */
export function parseOrderedLine(trimmed: string): { number: string; text: string } | null {
  if (!trimmed) return null;
  const firstCode = trimmed.codePointAt(0);
  if (firstCode !== undefined && firstCode >= 0x2460 && firstCode <= 0x2473) {
    const text = trimmed.slice(1).trim();
    if (!text) return null;
    return { number: String(firstCode - 0x2460 + 1), text };
  }
  const match = /^(\d{1,3})[.)] +(.+)$/.exec(trimmed);
  if (!match) return null;
  const text = match[2].trim();
  if (!text) return null;
  return { number: match[1], text };
}

function nextNonEmptyLine(lines: readonly string[], afterIndex: number): string | null {
  for (let i = afterIndex + 1; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (trimmed) return trimmed;
  }
  return null;
}

function isContinuationLine(rawLine: string): boolean {
  return rawLine.startsWith("  ") || rawLine.startsWith("\t");
}

function findExactRun(
  chars: readonly string[],
  marker: string,
  length: number,
  start: number,
): number {
  let i = start;
  while (i <= chars.length - length) {
    if (chars[i] === "\\" && marker !== "`") {
      i += 2;
      continue;
    }
    let matched = true;
    for (let offset = 0; offset < length; offset += 1) {
      if (chars[i + offset] !== marker) {
        matched = false;
        break;
      }
    }
    if (matched) {
      const after = i + length;
      if (marker === "`" && after < chars.length && chars[after] === "`") {
        let skip = after;
        while (skip < chars.length && chars[skip] === "`") skip += 1;
        i = skip;
        continue;
      }
      if (marker === "_" && !isWordBoundaryAfter(chars, after)) {
        i += 1;
        continue;
      }
      if (marker !== "`" && i > start && chars[i - 1] === " ") {
        i += 1;
        continue;
      }
      return i;
    }
    i += 1;
  }
  return -1;
}

function findSingleDelimiter(chars: readonly string[], marker: string, start: number): number {
  let i = start;
  while (i < chars.length) {
    if (chars[i] === "\\") {
      i += 2;
      continue;
    }
    if (chars[i] === marker) {
      if (i + 1 < chars.length && chars[i + 1] === marker) {
        i += 2;
        continue;
      }
      if (marker === "_" && !isWordBoundaryAfter(chars, i + 1)) {
        i += 1;
        continue;
      }
      if (i > start && chars[i - 1] !== " ") {
        return i;
      }
    }
    i += 1;
  }
  return -1;
}

function mergeSpans(spans: readonly MarkdownSpan[]): MarkdownSpan[] {
  const merged: MarkdownSpan[] = [];
  for (const span of spans) {
    if (!span.text) continue;
    const prev = merged[merged.length - 1];
    if (prev && prev.type === span.type) {
      prev.text += span.text;
    } else {
      merged.push({ type: span.type, text: span.text });
    }
  }
  return merged;
}

/**
 * 解析行内 Markdown 为扁平 Span 列表（mp-weixin `<text>` 友好，无需递归组件）。
 */
export function parseInlineMarkdown(raw: string): MarkdownSpan[] {
  if (!raw) return [];
  const chars = Array.from(raw);
  const out: MarkdownSpan[] = [];
  let buffer = "";
  let i = 0;

  function flushText(): void {
    if (!buffer) return;
    out.push({ type: "text", text: buffer });
    buffer = "";
  }

  while (i < chars.length) {
    const ch = chars[i];

    // 反斜杠转义
    if (ch === "\\" && i + 1 < chars.length && ESCAPABLE_CHARS.has(chars[i + 1])) {
      buffer += chars[i + 1];
      i += 2;
      continue;
    }

    // 行内代码 `code`（支持多反引号）
    if (ch === "`") {
      let ticks = 0;
      while (i + ticks < chars.length && chars[i + ticks] === "`") {
        ticks += 1;
      }
      const close = findExactRun(chars, "`", ticks, i + ticks);
      if (close !== -1) {
        flushText();
        const codeText = chars.slice(i + ticks, close).join("").trim();
        out.push({ type: "code", text: codeText });
        i = close + ticks;
        continue;
      }
      buffer += "`".repeat(ticks);
      i += ticks;
      continue;
    }

    // 加粗 **text** 或 __text__
    if (
      (ch === "*" || ch === "_") &&
      i + 1 < chars.length &&
      chars[i + 1] === ch &&
      i + 2 < chars.length &&
      chars[i + 2] !== " " &&
      (ch === "*" || isWordBoundaryBefore(chars, i))
    ) {
      const close = findExactRun(chars, ch, 2, i + 2);
      if (close > i + 2) {
        flushText();
        const inner = chars.slice(i + 2, close).join("");
        const nested = parseInlineMarkdown(inner);
        for (const span of nested) {
          out.push(span.type === "code" ? span : { type: "strong", text: span.text });
        }
        i = close + 2;
        continue;
      }
    }

    // 斜体 *text* 或 _text_
    if (
      (ch === "*" || ch === "_") &&
      i + 1 < chars.length &&
      chars[i + 1] !== ch &&
      chars[i + 1] !== " " &&
      (ch === "*" || isWordBoundaryBefore(chars, i))
    ) {
      const close = findSingleDelimiter(chars, ch, i + 1);
      if (close > i + 1) {
        flushText();
        const inner = chars.slice(i + 1, close).join("");
        const nested = parseInlineMarkdown(inner);
        for (const span of nested) {
          out.push(span.type === "text" ? { type: "emphasis", text: span.text } : span);
        }
        i = close + 1;
        continue;
      }
    }

    buffer += ch;
    i += 1;
  }

  flushText();
  return mergeSpans(out);
}

function flattenToLeafBlocks(blocks: readonly MarkdownBlock[]): MarkdownLeafBlock[] {
  const leaves: MarkdownLeafBlock[] = [];
  for (const block of blocks) {
    if (block.type === "blockquote") {
      leaves.push(...block.blocks);
    } else {
      leaves.push(block);
    }
  }
  return leaves;
}

/**
 * 将 Markdown 字符串解析为结构化块级 AST。
 */
export function parseMarkdown(raw: string): MarkdownBlock[] {
  if (!raw) return [];
  const normalized = raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = normalized.split("\n");
  const result: MarkdownBlock[] = [];
  let paragraphLines: string[] = [];
  let index = 0;

  function flushParagraph(): void {
    if (paragraphLines.length === 0) return;
    const text = paragraphLines.join("\n");
    result.push({
      type: "paragraph",
      text,
      spans: parseInlineMarkdown(text),
    });
    paragraphLines = [];
  }

  while (index < lines.length) {
    const rawLine = lines[index];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      flushParagraph();
      index += 1;
      continue;
    }

    const heading = parseHeadingLine(trimmed);
    if (heading) {
      flushParagraph();
      result.push({
        type: "heading",
        level: heading.level,
        text: heading.text,
        spans: parseInlineMarkdown(heading.text),
      });
      index += 1;
      continue;
    }

    if (isThematicBreakLine(trimmed)) {
      flushParagraph();
      result.push({ type: "thematic_break" });
      index += 1;
      continue;
    }

    // 引用块 >
    if (trimmed.startsWith(">")) {
      flushParagraph();
      const quotedLines: string[] = [];
      while (index < lines.length) {
        const candidate = lines[index].trim();
        if (!candidate.startsWith(">")) break;
        let content = candidate.slice(1);
        if (content.startsWith(" ")) content = content.slice(1);
        quotedLines.push(content);
        index += 1;
      }
      const nested = flattenToLeafBlocks(parseMarkdown(quotedLines.join("\n")));
      if (nested.length > 0) {
        result.push({ type: "blockquote", blocks: nested });
      }
      continue;
    }

    // 无序列表
    if (parseBulletLine(trimmed) !== null) {
      flushParagraph();
      const rawItems: string[] = [];
      while (index < lines.length) {
        const candidate = lines[index].trim();
        const bullet = parseBulletLine(candidate);
        if (bullet !== null) {
          rawItems.push(bullet);
          index += 1;
        } else if (!candidate) {
          const next = nextNonEmptyLine(lines, index);
          if (next && parseBulletLine(next) !== null) {
            index += 1;
          } else {
            break;
          }
        } else if (isContinuationLine(lines[index]) && rawItems.length > 0) {
          rawItems[rawItems.length - 1] += `\n${candidate}`;
          index += 1;
        } else {
          break;
        }
      }
      result.push({
        type: "bullet_list",
        items: rawItems.map((item) => parseInlineMarkdown(item)),
      });
      continue;
    }

    // 有序列表
    if (parseOrderedLine(trimmed) !== null) {
      flushParagraph();
      const rawItems: { number: string; text: string }[] = [];
      while (index < lines.length) {
        const candidate = lines[index].trim();
        const ordered = parseOrderedLine(candidate);
        if (ordered !== null) {
          rawItems.push(ordered);
          index += 1;
        } else if (!candidate) {
          const next = nextNonEmptyLine(lines, index);
          if (next && parseOrderedLine(next) !== null) {
            index += 1;
          } else {
            break;
          }
        } else if (isContinuationLine(lines[index]) && rawItems.length > 0) {
          const last = rawItems[rawItems.length - 1];
          last.text += `\n${candidate}`;
          index += 1;
        } else {
          break;
        }
      }
      result.push({
        type: "ordered_list",
        items: rawItems.map((item) => ({
          number: item.number,
          spans: parseInlineMarkdown(item.text),
        })),
      });
      continue;
    }

    paragraphLines.push(trimmed);
    index += 1;
  }

  flushParagraph();
  return result;
}

function spansToPlainText(spans: readonly MarkdownSpan[]): string {
  return spans.map((span) => span.text).join("");
}

function leafBlockToPlainText(block: MarkdownLeafBlock): string {
  switch (block.type) {
    case "heading":
    case "paragraph":
      return spansToPlainText(block.spans);
    case "bullet_list":
      return block.items.map(spansToPlainText).join("\n");
    case "ordered_list":
      return block.items.map((item) => `${item.number}. ${spansToPlainText(item.spans)}`).join("\n");
    case "thematic_break":
      return "";
  }
}

/** 提取去除 Markdown 标记后的纯文本，供搜索索引与无障碍读取使用。 */
export function markdownToPlainText(raw: string): string {
  return parseMarkdown(raw)
    .map((block) => {
      if (block.type === "blockquote") {
        return block.blocks.map(leafBlockToPlainText).join("\n");
      }
      return leafBlockToPlainText(block);
    })
    .filter(Boolean)
    .join("\n");
}
