<script setup lang="ts">
/**
 * 可折叠排障环境信息摘要卡片（仅含系统/版本/口径/同步状态，严禁任何持仓或金额隐私）。
 */
import { ref } from "vue";
import type { FeedbackDiagnosticContext } from "@/utils/feedback";

const props = defineProps<{
  context: FeedbackDiagnosticContext;
}>();

const expanded = ref(false);

function toggleExpanded() {
  expanded.value = !expanded.value;
}
</script>

<template>
  <view class="diag-card">
    <view class="diag-header" hover-class="diag-hover" @tap="toggleExpanded">
      <view class="diag-shield">
        <text class="diag-shield-glyph">盾</text>
      </view>
      <view class="diag-copy">
        <text class="diag-title">随附排障环境信息</text>
        <text class="diag-summary">{{ props.context.summaryLine }}</text>
      </view>
      <text class="diag-arrow">{{ expanded ? "▲" : "▼" }}</text>
    </view>

    <view v-if="expanded" class="diag-details">
      <view class="diag-row">
        <text class="diag-key">应用版本</text>
        <text class="diag-val">v{{ props.context.appVersion }} ({{ props.context.buildNumber }})</text>
      </view>
      <view class="diag-row">
        <text class="diag-key">运行环境</text>
        <text class="diag-val">{{ props.context.runtimeVersion }}</text>
      </view>
      <view class="diag-row">
        <text class="diag-key">设备型号</text>
        <text class="diag-val">{{ props.context.deviceModel }}</text>
      </view>
      <view class="diag-row">
        <text class="diag-key">行情口径</text>
        <text class="diag-val">{{ props.context.marketModeLabel }}</text>
      </view>
      <view class="diag-row">
        <text class="diag-key">账户模式</text>
        <text class="diag-val">{{ props.context.accountModeLabel }}</text>
      </view>
    </view>

    <view class="diag-privacy">
      <text class="diag-privacy-icon">✓</text>
      <text class="diag-privacy-text">
        仅用于定位问题，绝不上报您的克重、金额或任何持仓记录
      </text>
    </view>
  </view>
</template>

<style scoped>
.diag-card {
  background: var(--gold-component-card-bg);
  border: var(--gold-component-card-border);
  border-radius: var(--gold-component-card-radius);
  padding: var(--gold-space-24);
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-16);
}

.diag-header {
  display: flex;
  align-items: center;
  gap: var(--gold-space-16);
}

.diag-hover {
  opacity: 0.8;
}

.diag-shield {
  width: 56rpx;
  height: 56rpx;
  border-radius: var(--gold-radius-xs);
  background: var(--gold-color-accent-bg);
  border: var(--gold-border-width) solid var(--gold-color-accent-border);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.diag-shield-glyph {
  font-size: var(--gold-font-24);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-accent-soft);
  line-height: var(--gold-leading-none);
}

.diag-copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-4);
}

.diag-title {
  font-size: var(--gold-font-26);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-text-secondary);
}

.diag-summary {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-faint);
}

.diag-arrow {
  font-size: var(--gold-font-20);
  color: var(--gold-color-text-faint);
  flex-shrink: 0;
}

.diag-details {
  padding: var(--gold-space-16) var(--gold-space-20);
  border-radius: var(--gold-radius-sm);
  background: var(--gold-color-bg);
  border: var(--gold-border-card);
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-12);
}

.diag-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--gold-space-16);
}

.diag-key {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-faint);
  flex-shrink: 0;
}

.diag-val {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-secondary);
  text-align: right;
}

.diag-privacy {
  display: flex;
  align-items: flex-start;
  gap: var(--gold-space-8);
}

.diag-privacy-icon {
  font-size: var(--gold-font-22);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-success);
  flex-shrink: 0;
}

.diag-privacy-text {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-faint);
  line-height: var(--gold-leading-relaxed);
}
</style>
