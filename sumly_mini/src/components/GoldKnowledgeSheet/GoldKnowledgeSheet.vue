<script setup lang="ts">
/**
 * GoldKnowledgeSheet —— 跨页通用 `?` 科普底部弹窗组件（对齐 iOS 1.0.11 `GoldKnowledgeSheet`）。
 *
 * 工程边界：
 * - 纯展示组件，仅通过 props 接收数据、emits 发出意图（`close` / `open-hub`）；
 * - 不写 `page-meta`（由父页面控制底层锁滚），遮罩层用 `@touchmove.stop.prevent`，内容区用 `<scroll-view scroll-y>` + `@touchmove.stop`。
 */
import { computed } from "vue";
import GoldMarkdown from "@/components/GoldMarkdown/GoldMarkdown.vue";
import type {
  KnowledgeArticle,
  KnowledgeBandTone,
  KnowledgePointAccent,
} from "@/types/knowledge";
import { knowledgeCategoryLabel } from "@/utils/knowledge/catalog";
import { DEFAULT_KNOWLEDGE_DISCLAIMER } from "@/utils/knowledge/fallback";

const props = withDefaults(
  defineProps<{
    visible: boolean;
    article: KnowledgeArticle | null;
    dynamicExample?: string | null;
    currentBandId?: string | null;
    disclaimer?: string;
  }>(),
  {
    dynamicExample: null,
    currentBandId: null,
    disclaimer: "",
  },
);

const emit = defineEmits<{
  (e: "close"): void;
  (e: "open-hub"): void;
}>();

const resolvedExample = computed(() => {
  const custom = props.dynamicExample?.trim();
  if (custom) return custom;
  return props.article?.default_example_md ?? "";
});

const hasDynamicExample = computed(() => Boolean(props.dynamicExample?.trim()));

const resolvedDisclaimer = computed(() => {
  const custom = props.disclaimer?.trim();
  return custom || DEFAULT_KNOWLEDGE_DISCLAIMER;
});

const categoryLabel = computed(() =>
  props.article ? knowledgeCategoryLabel(props.article.category) : "",
);

function accentClass(accent: KnowledgePointAccent): string {
  return `point-dot--${accent}`;
}

function bandToneClass(tone: KnowledgeBandTone): string {
  return `band-item--${tone}`;
}

function isCurrentBand(bandId: string): boolean {
  return Boolean(props.currentBandId && props.currentBandId === bandId);
}

function handleClose(): void {
  emit("close");
}

function handleOpenHub(): void {
  emit("open-hub");
}
</script>

<template>
  <view
    v-if="visible && article"
    class="sheet-mask"
    @tap="handleClose"
    @touchmove.stop.prevent
  >
    <view class="sheet-panel" @tap.stop @touchmove.stop>
      <view class="sheet-handle-wrap">
        <view class="sheet-handle" />
      </view>

      <view class="sheet-header">
        <view class="sheet-title-wrap">
          <text class="sheet-title">{{ article.title }}</text>
          <text v-if="categoryLabel" class="sheet-category-pill">{{ categoryLabel }}</text>
        </view>
        <view class="sheet-done-btn" hover-class="sheet-done-btn--hover" @tap="handleClose">
          <text class="sheet-done-text">完成</text>
        </view>
      </view>

      <scroll-view scroll-y class="sheet-scroll" :show-scrollbar="false" @touchmove.stop>
        <view class="sheet-body">
          <!-- 1. 概念讲解 -->
          <view class="sheet-card">
            <view class="section-head">
              <text class="section-marker">◆</text>
              <text class="section-title">{{ article.what_title }}</text>
            </view>
            <GoldMarkdown :content="article.what_it_is_md" />
          </view>

          <!-- 2. 实时/默认举例 -->
          <view class="sheet-card">
            <view class="section-head section-head--between">
              <view class="section-head-left">
                <text class="section-marker">✦</text>
                <text class="section-title">{{ article.example_title }}</text>
              </view>
              <text v-if="hasDynamicExample" class="example-badge example-badge--live">实时测算</text>
              <text v-else-if="article.example_badge" class="example-badge">{{ article.example_badge }}</text>
            </view>
            <view class="example-box">
              <GoldMarkdown :content="resolvedExample" />
            </view>
          </view>

          <!-- 3. 核心要点 -->
          <view v-if="article.points.length > 0" class="sheet-card">
            <view v-if="article.points_title" class="section-head">
              <text class="section-marker">●</text>
              <text class="section-title">{{ article.points_title }}</text>
            </view>
            <view class="points-list">
              <view v-for="point in article.points" :key="point.id" class="point-row">
                <view class="point-dot" :class="accentClass(point.accent)" />
                <view class="point-content">
                  <text class="point-title">{{ point.title }}</text>
                  <GoldMarkdown :content="point.detail_md" tone="secondary" compact />
                </view>
              </view>
            </view>
          </view>

          <!-- 4. 分档参考 -->
          <view v-if="article.bands.length > 0" class="sheet-card">
            <view v-if="article.bands_title" class="section-head">
              <text class="section-marker">◈</text>
              <text class="section-title">{{ article.bands_title }}</text>
            </view>
            <GoldMarkdown v-if="article.bands_intro_md" :content="article.bands_intro_md" />
            <view class="bands-list">
              <view
                v-for="band in article.bands"
                :key="band.id"
                class="band-item"
                :class="[bandToneClass(band.tone), isCurrentBand(band.id) ? 'band-item--active' : '']"
              >
                <text class="band-range">{{ band.range }}</text>
                <view class="band-content">
                  <view class="band-head">
                    <text class="band-title">{{ band.title }}</text>
                    <text v-if="isCurrentBand(band.id)" class="band-current-tag">当前</text>
                  </view>
                  <GoldMarkdown
                    v-if="band.note_md"
                    :content="band.note_md"
                    tone="secondary"
                    size="sm"
                    compact
                  />
                </view>
              </view>
            </view>
          </view>

          <!-- 5. 免责声明 -->
          <view class="disclaimer-row">
            <text class="disclaimer-icon">i</text>
            <text class="disclaimer-text">{{ resolvedDisclaimer }}</text>
          </view>

          <!-- 6. 进入黄金课堂入口 -->
          <view class="hub-entry-card" hover-class="hub-entry-card--hover" @tap="handleOpenHub">
            <view class="hub-entry-badge">
              <text class="hub-entry-badge-text">课</text>
            </view>
            <view class="hub-entry-copy">
              <text class="hub-entry-title">进入黄金课堂，搜索更多知识</text>
              <text class="hub-entry-subtitle">涵盖行情基础、技术指标、宏观利率与持仓记账</text>
            </view>
            <text class="hub-entry-arrow">›</text>
          </view>
        </view>
      </scroll-view>
    </view>
  </view>
</template>

<style scoped>
.sheet-mask {
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  left: 0;
  z-index: 900;
  background: var(--gold-color-overlay);
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
}

.sheet-panel {
  width: 100%;
  max-height: 86vh;
  background: var(--gold-color-bg);
  border-top: var(--gold-border-card);
  border-top-left-radius: var(--gold-radius-xl);
  border-top-right-radius: var(--gold-radius-xl);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-shadow: var(--gold-shadow-floating);
}

.sheet-handle-wrap {
  display: flex;
  justify-content: center;
  padding-top: var(--gold-space-14);
  padding-bottom: var(--gold-space-6);
}

.sheet-handle {
  width: 72rpx;
  height: 8rpx;
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-border);
}

.sheet-header {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  gap: var(--gold-space-16);
  padding: var(--gold-space-12) var(--gold-space-32) var(--gold-space-20);
  border-bottom: var(--gold-border-divider);
}

.sheet-title-wrap {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: row;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--gold-space-12);
}

.sheet-title {
  font-size: var(--gold-font-32);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-text-primary);
  line-height: var(--gold-leading-snug);
}

.sheet-category-pill {
  font-size: var(--gold-font-22);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-accent-soft);
  background: var(--gold-color-accent-bg);
  border-radius: var(--gold-radius-round);
  padding: var(--gold-space-4) var(--gold-space-14);
}

.sheet-done-btn {
  flex-shrink: 0;
  padding: var(--gold-space-8) var(--gold-space-12);
  border-radius: var(--gold-radius-xs);
}

.sheet-done-btn--hover {
  opacity: 0.7;
}

.sheet-done-text {
  font-size: var(--gold-font-30);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-accent);
}

.sheet-scroll {
  flex: 1;
  height: 70vh;
}

.sheet-body {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-20);
  padding: var(--gold-space-24) var(--gold-space-32) calc(var(--gold-space-48) + env(safe-area-inset-bottom, 0px));
}

.sheet-card {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-16);
  background: var(--gold-component-card-bg);
  border: var(--gold-component-card-border);
  border-radius: var(--gold-component-card-radius);
  padding: var(--gold-space-28);
}

.section-head {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: var(--gold-space-10);
}

.section-head--between {
  justify-content: space-between;
}

.section-head-left {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: var(--gold-space-10);
  flex: 1;
  min-width: 0;
}

.section-marker {
  font-size: var(--gold-font-22);
  color: var(--gold-color-accent);
}

.section-title {
  font-size: var(--gold-font-30);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-accent);
  line-height: var(--gold-leading-snug);
}

.example-badge {
  flex-shrink: 0;
  font-size: var(--gold-font-22);
  font-weight: var(--gold-weight-semibold);
  font-variant-numeric: tabular-nums;
  color: var(--gold-color-accent-soft);
  background: var(--gold-color-accent-bg);
  border-radius: var(--gold-radius-round);
  padding: var(--gold-space-6) var(--gold-space-16);
}

.example-badge--live {
  border: var(--gold-border-width) solid var(--gold-color-accent-border);
  color: var(--gold-color-accent);
}

.example-box {
  background: var(--gold-color-surface-elevated);
  border-radius: var(--gold-radius-sm);
  padding: var(--gold-space-20);
}

.points-list {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-20);
}

.point-row {
  display: flex;
  flex-direction: row;
  align-items: flex-start;
  gap: var(--gold-space-16);
}

.point-dot {
  flex-shrink: 0;
  width: 14rpx;
  height: 14rpx;
  border-radius: var(--gold-radius-round);
  margin-top: var(--gold-space-12);
}

.point-dot--gold {
  background: var(--gold-color-accent);
}

.point-dot--up {
  background: var(--gold-color-up);
}

.point-dot--down {
  background: var(--gold-color-down);
}

.point-dot--secondary {
  background: var(--gold-color-chart-secondary);
}

.point-dot--tertiary {
  background: var(--gold-color-chart-tertiary);
}

.point-content {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-8);
}

.point-title {
  font-size: var(--gold-font-28);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-text-primary);
  line-height: var(--gold-leading-normal);
}

.bands-list {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-14);
}

.band-item {
  --band-accent: var(--gold-color-temp-neutral);
  --band-active-bg: var(--gold-color-accent-bg);
  --band-active-border: var(--gold-color-accent-border);
  display: flex;
  flex-direction: row;
  align-items: flex-start;
  gap: var(--gold-space-16);
  padding: var(--gold-space-16) var(--gold-space-20);
  border-radius: var(--gold-radius-xs);
  background: var(--gold-color-surface-elevated);
  border: var(--gold-border-subtle);
}

.band-item--cool {
  --band-accent: var(--gold-color-temp-cool);
  --band-active-bg: var(--gold-color-down-bg);
  --band-active-border: var(--gold-color-temp-cool);
}

.band-item--neutral {
  --band-accent: var(--gold-color-temp-neutral);
  --band-active-bg: var(--gold-color-accent-bg);
  --band-active-border: var(--gold-color-accent-border);
}

.band-item--warm {
  --band-accent: var(--gold-color-temp-warm);
  --band-active-bg: var(--gold-color-warm-bg);
  --band-active-border: var(--gold-color-temp-warm);
}

.band-item--hot {
  --band-accent: var(--gold-color-temp-hot);
  --band-active-bg: var(--gold-color-up-bg);
  --band-active-border: var(--gold-color-temp-hot);
}

.band-item--active {
  background: var(--band-active-bg);
  border-color: var(--band-active-border);
}

.band-range {
  flex-shrink: 0;
  min-width: 112rpx;
  font-size: var(--gold-font-24);
  font-weight: var(--gold-weight-semibold);
  font-variant-numeric: tabular-nums;
  line-height: var(--gold-leading-normal);
  color: var(--band-accent);
}

.band-content {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-6);
}

.band-head {
  display: flex;
  flex-direction: row;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--gold-space-10);
}

.band-title {
  font-size: var(--gold-font-28);
  font-weight: var(--gold-weight-semibold);
  line-height: var(--gold-leading-normal);
  color: var(--band-accent);
}

.band-current-tag {
  font-size: var(--gold-font-20);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-on-accent);
  background: var(--band-accent);
  border-radius: var(--gold-radius-round);
  padding: var(--gold-space-2) var(--gold-space-12);
}

.disclaimer-row {
  display: flex;
  flex-direction: row;
  align-items: flex-start;
  gap: var(--gold-space-12);
  padding: 0 var(--gold-space-8);
}

.disclaimer-icon {
  flex-shrink: 0;
  width: 28rpx;
  height: 28rpx;
  line-height: 28rpx;
  text-align: center;
  border-radius: var(--gold-radius-round);
  border: var(--gold-border-card);
  font-size: var(--gold-font-20);
  color: var(--gold-color-text-muted);
  margin-top: var(--gold-space-4);
}

.disclaimer-text {
  flex: 1;
  font-size: var(--gold-font-24);
  line-height: var(--gold-leading-relaxed);
  color: var(--gold-color-text-muted);
}

.hub-entry-card {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: var(--gold-space-20);
  background: var(--gold-component-card-bg);
  border: var(--gold-border-width) solid var(--gold-color-accent-border);
  border-radius: var(--gold-component-card-radius);
  padding: var(--gold-space-24) var(--gold-space-28);
}

.hub-entry-card--hover {
  opacity: 0.82;
}

.hub-entry-badge {
  flex-shrink: 0;
  width: 68rpx;
  height: 68rpx;
  border-radius: var(--gold-radius-sm);
  background: var(--gold-color-accent-bg);
  display: flex;
  align-items: center;
  justify-content: center;
}

.hub-entry-badge-text {
  font-size: var(--gold-font-30);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-accent);
}

.hub-entry-copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-6);
}

.hub-entry-title {
  font-size: var(--gold-font-28);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-text-primary);
}

.hub-entry-subtitle {
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-muted);
}

.hub-entry-arrow {
  flex-shrink: 0;
  font-size: var(--gold-font-36);
  color: var(--gold-color-accent-soft);
}
</style>
