<script setup lang="ts">
/**
 * GoldMarkdown —— 零 DOM、小程序安全的轻量 Markdown 渲染组件。
 *
 * 消费 `parseMarkdown` 输出的 Block/Span AST，仅使用原生 `<view>` / `<text>` 与 `--gold-*` 令牌渲染，
 * 支持标题（`##`/`###`）、段落、无序/有序列表、引用块、分割线，以及行内 `**加粗**`、`*斜体*` 与 `` `行内代码` ``。
 */
import { computed } from "vue";
import {
  parseMarkdown,
  type MarkdownBlock,
  type MarkdownSpanType,
} from "@/utils/knowledge/markdown";

const props = withDefaults(
  defineProps<{
    content: string;
    tone?: "primary" | "secondary";
    size?: "md" | "sm";
    compact?: boolean;
  }>(),
  {
    tone: "primary",
    size: "md",
    compact: false,
  },
);

const blocks = computed<MarkdownBlock[]>(() => parseMarkdown(props.content ?? ""));

const rootClasses = computed(() => [
  "gold-md",
  props.tone === "secondary" ? "gold-md--secondary" : "gold-md--primary",
  props.size === "sm" ? "gold-md--sm" : "gold-md--md",
  props.compact ? "gold-md--compact" : "",
]);

function headingClass(level: number): string {
  if (level <= 1) return "md-h1";
  if (level === 2) return "md-h2";
  return "md-h3";
}

function spanClass(type: MarkdownSpanType): string {
  switch (type) {
    case "strong":
      return "md-strong";
    case "code":
      return "md-code";
    case "emphasis":
      return "md-em";
    default:
      return "md-text";
  }
}
</script>

<template>
  <view v-if="blocks.length > 0" :class="rootClasses">
    <block v-for="(block, blockIdx) in blocks" :key="blockIdx">
      <!-- 标题 -->
      <view v-if="block.type === 'heading'" class="md-heading" :class="headingClass(block.level)">
        <text
          v-for="(span, spanIdx) in block.spans"
          :key="spanIdx"
          :class="spanClass(span.type)"
        >{{ span.text }}</text>
      </view>

      <!-- 段落 -->
      <view v-else-if="block.type === 'paragraph'" class="md-paragraph">
        <text
          v-for="(span, spanIdx) in block.spans"
          :key="spanIdx"
          :class="spanClass(span.type)"
        >{{ span.text }}</text>
      </view>

      <!-- 无序列表 -->
      <view v-else-if="block.type === 'bullet_list'" class="md-list">
        <view v-for="(item, itemIdx) in block.items" :key="itemIdx" class="md-list-row">
          <text class="md-bullet">•</text>
          <view class="md-list-body">
            <text
              v-for="(span, spanIdx) in item"
              :key="spanIdx"
              :class="spanClass(span.type)"
            >{{ span.text }}</text>
          </view>
        </view>
      </view>

      <!-- 有序列表 -->
      <view v-else-if="block.type === 'ordered_list'" class="md-list">
        <view v-for="(item, itemIdx) in block.items" :key="itemIdx" class="md-list-row">
          <text class="md-order-num">{{ item.number }}.</text>
          <view class="md-list-body">
            <text
              v-for="(span, spanIdx) in item.spans"
              :key="spanIdx"
              :class="spanClass(span.type)"
            >{{ span.text }}</text>
          </view>
        </view>
      </view>

      <!-- 引用块（内部为扁平叶块，避免 mp-weixin 递归组件限制） -->
      <view v-else-if="block.type === 'blockquote'" class="md-quote">
        <view class="md-quote-bar" />
        <view class="md-quote-body">
          <block v-for="(nested, nestedIdx) in block.blocks" :key="nestedIdx">
            <view
              v-if="nested.type === 'heading'"
              class="md-heading"
              :class="headingClass(nested.level)"
            >
              <text
                v-for="(span, spanIdx) in nested.spans"
                :key="spanIdx"
                :class="spanClass(span.type)"
              >{{ span.text }}</text>
            </view>

            <view v-else-if="nested.type === 'paragraph'" class="md-paragraph">
              <text
                v-for="(span, spanIdx) in nested.spans"
                :key="spanIdx"
                :class="spanClass(span.type)"
              >{{ span.text }}</text>
            </view>

            <view v-else-if="nested.type === 'bullet_list'" class="md-list">
              <view v-for="(item, itemIdx) in nested.items" :key="itemIdx" class="md-list-row">
                <text class="md-bullet">•</text>
                <view class="md-list-body">
                  <text
                    v-for="(span, spanIdx) in item"
                    :key="spanIdx"
                    :class="spanClass(span.type)"
                  >{{ span.text }}</text>
                </view>
              </view>
            </view>

            <view v-else-if="nested.type === 'ordered_list'" class="md-list">
              <view v-for="(item, itemIdx) in nested.items" :key="itemIdx" class="md-list-row">
                <text class="md-order-num">{{ item.number }}.</text>
                <view class="md-list-body">
                  <text
                    v-for="(span, spanIdx) in item.spans"
                    :key="spanIdx"
                    :class="spanClass(span.type)"
                  >{{ span.text }}</text>
                </view>
              </view>
            </view>

            <view v-else-if="nested.type === 'thematic_break'" class="md-hr" />
          </block>
        </view>
      </view>

      <!-- 分割线 -->
      <view v-else-if="block.type === 'thematic_break'" class="md-hr" />
    </block>
  </view>
</template>

<style scoped>
.gold-md {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: var(--gold-space-16);
  width: 100%;
  word-break: break-word;
}

.gold-md--compact {
  gap: var(--gold-space-12);
}

.gold-md--primary {
  color: var(--gold-color-text-primary);
}

.gold-md--secondary {
  color: var(--gold-color-text-secondary);
}

.gold-md--md {
  font-size: var(--gold-font-28);
  line-height: var(--gold-leading-loose);
}

.gold-md--sm {
  font-size: var(--gold-font-26);
  line-height: var(--gold-leading-relaxed);
}

.md-heading {
  color: var(--gold-color-text-primary);
  font-weight: var(--gold-weight-bold);
  line-height: var(--gold-leading-snug);
}

.md-h1 {
  font-size: var(--gold-font-36);
}

.md-h2 {
  font-size: var(--gold-font-32);
  padding-top: var(--gold-space-4);
}

.md-h3 {
  font-size: var(--gold-font-30);
}

.md-paragraph {
  white-space: pre-wrap;
}

.md-list {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-10);
}

.md-list-row {
  display: flex;
  flex-direction: row;
  align-items: flex-start;
  gap: var(--gold-space-12);
}

.md-bullet {
  flex-shrink: 0;
  color: var(--gold-color-accent-soft);
  font-weight: var(--gold-weight-bold);
  min-width: 24rpx;
  text-align: center;
}

.md-order-num {
  flex-shrink: 0;
  color: var(--gold-color-accent-soft);
  font-weight: var(--gold-weight-semibold);
  font-variant-numeric: tabular-nums;
  min-width: 36rpx;
}

.md-list-body {
  flex: 1;
  min-width: 0;
  white-space: pre-wrap;
}

.md-quote {
  display: flex;
  flex-direction: row;
  align-items: stretch;
  gap: var(--gold-space-16);
  padding: var(--gold-space-16) var(--gold-space-20);
  background: var(--gold-color-accent-bg);
  border-radius: var(--gold-radius-xs);
}

.md-quote-bar {
  flex-shrink: 0;
  width: 6rpx;
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-accent);
}

.md-quote-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-10);
}

.md-hr {
  width: 100%;
  height: var(--gold-border-width);
  background: var(--gold-color-border);
  margin: var(--gold-space-4) 0;
}

.md-strong {
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-accent-soft);
}

.md-em {
  font-style: italic;
}

.md-code {
  font-family: Menlo, Monaco, Consolas, monospace;
  color: var(--gold-color-accent-soft);
  background: var(--gold-color-accent-bg);
  border-radius: var(--gold-radius-2xs);
  padding: var(--gold-space-2) var(--gold-space-8);
}
</style>
