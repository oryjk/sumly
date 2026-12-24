<script setup lang="ts">
/**
 * TechnicalToolbar —— 走势图控制工具条：
 * - 第一行：线性/对数坐标切换、持仓叠加显隐开关、复位按钮；
 * - 日线模式第二行：主图单选 MA/BOLL、副图多选（最多 2 个）MACD/RSI/KDJ、箱体线开关、指标科普入口与加载/重试提示。
 */
import { computed } from "vue";
import type { TechnicalKind } from "@/types/market";
import type { PriceScaleKind } from "@/utils/market/scale";
import {
  MAIN_TECHNICAL_KINDS,
  MAX_TECHNICAL_PANELS,
  PANEL_TECHNICAL_KINDS,
  TECHNICAL_SPECS,
  technicalSelectionCount,
  type TechnicalSelection,
} from "@/utils/market/technicals";

const props = withDefaults(
  defineProps<{
    daily: boolean;
    scaleKind: PriceScaleKind;
    selection: TechnicalSelection;
    canShowBox?: boolean;
    showRegimeBox?: boolean;
    hasHoldings?: boolean;
    showHoldingOverlay?: boolean;
    canReset?: boolean;
    loading?: boolean;
    error?: string | null;
  }>(),
  {
    canShowBox: false,
    showRegimeBox: true,
    hasHoldings: false,
    showHoldingOverlay: true,
    canReset: false,
    loading: false,
    error: null,
  },
);

const emit = defineEmits<{
  (e: "update-scale", scale: PriceScaleKind): void;
  (e: "toggle-technical", kind: TechnicalKind): void;
  (e: "toggle-regime-box"): void;
  (e: "toggle-holding-overlay"): void;
  (e: "reset-viewport"): void;
  (e: "retry-technicals"): void;
  (e: "open-knowledge", articleId: string): void;
}>();

const selectedCount = computed(() => technicalSelectionCount(props.selection));

const activeGuideArticleId = computed(() => {
  const kind = props.selection.panels[0] ?? props.selection.main;
  return kind ? TECHNICAL_SPECS[kind].knowledgeId : null;
});

function isPanelDisabled(kind: TechnicalKind): boolean {
  return (
    !props.selection.panels.includes(kind) &&
    props.selection.panels.length >= MAX_TECHNICAL_PANELS
  );
}

function onTapPanel(kind: TechnicalKind) {
  if (isPanelDisabled(kind)) return;
  emit("toggle-technical", kind);
}
</script>

<template>
  <view class="tech-toolbar">
    <view class="toolbar-row">
      <view class="scale-group">
        <view
          class="scale-item"
          :class="{ 'scale-item-active': scaleKind === 'linear' }"
          @tap="emit('update-scale', 'linear')"
        >
          <text class="scale-text">线性</text>
        </view>
        <view
          class="scale-item"
          :class="{ 'scale-item-active': scaleKind === 'logarithmic' }"
          @tap="emit('update-scale', 'logarithmic')"
        >
          <text class="scale-text">对数</text>
        </view>
      </view>

      <view class="toolbar-actions">
        <view
          v-if="hasHoldings"
          class="tool-chip"
          :class="{ 'tool-chip-active': showHoldingOverlay }"
          @tap="emit('toggle-holding-overlay')"
        >
          <text class="tool-chip-text">持仓</text>
        </view>

        <view
          v-if="daily && canShowBox"
          class="tool-chip"
          :class="{ 'tool-chip-active': showRegimeBox }"
          @tap="emit('toggle-regime-box')"
        >
          <text class="tool-chip-text">箱体线</text>
        </view>

        <view
          v-if="canReset"
          class="tool-chip"
          @tap="emit('reset-viewport')"
        >
          <text class="tool-chip-text">复位</text>
        </view>
      </view>
    </view>

    <view v-if="daily" class="toolbar-row toolbar-indicators">
      <scroll-view scroll-x class="indicator-scroll" :show-scrollbar="false">
        <view class="indicator-inner">
          <view
            v-for="kind in MAIN_TECHNICAL_KINDS"
            :key="kind"
            class="ind-chip"
            :class="{ 'ind-chip-active': selection.main === kind }"
            @tap="emit('toggle-technical', kind)"
          >
            <text class="ind-chip-text">{{ kind }}</text>
          </view>

          <view class="ind-divider" />

          <view
            v-for="kind in PANEL_TECHNICAL_KINDS"
            :key="kind"
            class="ind-chip"
            :class="{
              'ind-chip-active': selection.panels.includes(kind),
              'ind-chip-disabled': isPanelDisabled(kind),
            }"
            @tap="onTapPanel(kind)"
          >
            <text class="ind-chip-text">{{ kind }}</text>
          </view>
        </view>
      </scroll-view>

      <view v-if="selectedCount > 0" class="indicator-status">
        <text v-if="loading" class="status-hint">加载中</text>
        <text
          v-else-if="error"
          class="status-retry"
          @tap="emit('retry-technicals')"
        >
          重试
        </text>
        <view
          v-if="activeGuideArticleId"
          class="guide-dot"
          hover-class="guide-dot-hover"
          @tap="emit('open-knowledge', activeGuideArticleId)"
        >
          <text class="guide-dot-text">?</text>
        </view>
      </view>
    </view>
  </view>
</template>

<style scoped>
.tech-toolbar {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-12);
  margin-bottom: var(--gold-space-12);
}

.toolbar-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--gold-space-12);
}

.scale-group {
  display: inline-flex;
  align-items: center;
  gap: var(--gold-space-4);
  padding: var(--gold-space-4);
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-bg);
  border: var(--gold-border-card);
  flex-shrink: 0;
}

.scale-item {
  padding: var(--gold-space-8) var(--gold-space-16);
  border-radius: var(--gold-radius-round);
  color: var(--gold-color-text-muted);
}

.scale-item-active {
  background: var(--gold-color-accent);
  color: var(--gold-color-on-accent);
}

.scale-text {
  font-size: var(--gold-font-22);
  font-weight: var(--gold-weight-semibold);
  line-height: var(--gold-leading-none);
}

.toolbar-actions {
  display: flex;
  align-items: center;
  gap: var(--gold-space-10);
}

.tool-chip {
  padding: var(--gold-space-8) var(--gold-space-18);
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-bg);
  border: var(--gold-border-card);
  color: var(--gold-color-accent-soft);
}

.tool-chip-active {
  background: var(--gold-color-accent);
  border-color: var(--gold-color-accent);
  color: var(--gold-color-on-accent);
}

.tool-chip-text {
  font-size: var(--gold-font-22);
  font-weight: var(--gold-weight-semibold);
  line-height: var(--gold-leading-none);
}

.toolbar-indicators {
  gap: var(--gold-space-10);
}

.indicator-scroll {
  flex: 1;
  min-width: 0;
  white-space: nowrap;
}

.indicator-inner {
  display: inline-flex;
  align-items: center;
  gap: var(--gold-space-8);
}

.ind-chip {
  padding: var(--gold-space-8) var(--gold-space-18);
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-bg);
  border: var(--gold-border-card);
  color: var(--gold-color-text-secondary);
}

.ind-chip-active {
  background: var(--gold-color-accent-bg);
  border-color: var(--gold-color-accent-border);
  color: var(--gold-color-accent);
}

.ind-chip-disabled {
  opacity: 0.42;
}

.ind-chip-text {
  font-size: var(--gold-font-22);
  font-weight: var(--gold-weight-semibold);
  line-height: var(--gold-leading-none);
}

.ind-divider {
  width: 2rpx;
  height: 24rpx;
  background: var(--gold-color-border);
  flex-shrink: 0;
}

.indicator-status {
  display: flex;
  align-items: center;
  gap: var(--gold-space-10);
  flex-shrink: 0;
}

.status-hint {
  font-size: var(--gold-font-20);
  color: var(--gold-color-text-muted);
}

.status-retry {
  font-size: var(--gold-font-22);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-accent-soft);
}

.guide-dot {
  width: 34rpx;
  height: 34rpx;
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-surface-elevated);
  border: var(--gold-border-card);
  display: flex;
  align-items: center;
  justify-content: center;
}

.guide-dot-hover {
  opacity: 0.72;
}

.guide-dot-text {
  font-size: var(--gold-font-20);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-text-secondary);
  line-height: var(--gold-leading-none);
}
</style>
