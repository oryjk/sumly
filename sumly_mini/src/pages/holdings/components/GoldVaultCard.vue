<script setup lang="ts">
/**
 * 我的攒金盒与 6 档里程碑卡片（对齐 iOS 1.0.11 GoldVaultCard.swift）。
 * 纯展示组件：通过 props 接收当前账本记录与隐私遮罩状态，通过 emit 触发新增入库。
 */
import { computed } from "vue";
import {
  GOLD_MILESTONES,
  isMilestoneUnlocked,
  summarizeGoldVault,
  vaultCategoryBadges,
  vaultMilestoneHeadline,
  vaultProgressPercentText,
  vaultTotalGramsText,
  visibleTrayTokens,
  type VaultAssetKind,
} from "@/utils/holdings/vault";
import type { HoldingRecord } from "@/types/holdings";

const props = defineProps<{
  records: HoldingRecord[];
  hideAmounts: boolean;
}>();

const emit = defineEmits<{
  (e: "add"): void;
}>();

const summary = computed(() => summarizeGoldVault(props.records));
const tray = computed(() => visibleTrayTokens(summary.value, 7));
const badges = computed(() => vaultCategoryBadges(summary.value, props.hideAmounts));
const totalText = computed(() => vaultTotalGramsText(summary.value, props.hideAmounts));
const headline = computed(() => vaultMilestoneHeadline(summary.value, props.hideAmounts));
const percentText = computed(() => vaultProgressPercentText(summary.value, props.hideAmounts));
const progressWidth = computed(() => {
  if (props.hideAmounts) return "0%";
  const pct = Math.round(summary.value.milestone.progressRatio * 100);
  if (pct <= 0) return "0%";
  return `${Math.max(4, Math.min(100, pct))}%`;
});

const TOKEN_GLYPHS: Record<VaultAssetKind, string> = {
  bar: "▬",
  bean: "●",
  jewelry: "❖",
  accumulation: "▤",
  other: "◆",
};

function tokenGlyph(kind: VaultAssetKind): string {
  return TOKEN_GLYPHS[kind];
}
</script>

<template>
  <view class="gold-card vault-card">
    <view class="vault-header">
      <view class="vault-title-group">
        <text class="vault-icon">✦</text>
        <text class="vault-title">我的攒金盒</text>
        <text
          v-if="summary.milestone.current && !hideAmounts"
          class="vault-tier-pill"
        >
          {{ summary.milestone.current.title }}
        </text>
        <text
          v-else-if="hideAmounts && !summary.isEmpty"
          class="vault-privacy-pill"
        >
          隐私保护
        </text>
      </view>
      <text class="vault-total">{{ totalText }}</text>
    </view>

    <view class="vault-tray">
      <view v-if="summary.isEmpty" class="vault-empty-row">
        <view class="vault-empty-copy">
          <text class="vault-empty-text">存入第一颗金豆或金条，点亮专属攒金盒</text>
        </view>
        <view class="vault-empty-cta" hover-class="vault-cta-hover" @tap="emit('add')">
          <text class="vault-empty-cta-text">记入第一笔黄金</text>
        </view>
      </view>

      <view v-else-if="hideAmounts" class="vault-privacy-row">
        <text class="vault-privacy-text">隐私模式已开启 · 已隐藏藏品数量与克重</text>
      </view>

      <view v-else class="vault-tokens-row">
        <view
          v-for="token in tray.tokens"
          :key="token.id"
          class="vault-token"
          :class="`vault-token-${token.kind}`"
        >
          <text class="vault-token-glyph">{{ tokenGlyph(token.kind) }}</text>
        </view>
        <view v-if="tray.overflowCount > 0" class="vault-overflow">
          <text class="vault-overflow-text">+{{ tray.overflowCount }}</text>
        </view>
      </view>
    </view>

    <scroll-view v-if="badges.length > 0" scroll-x class="vault-badges-scroll" :show-scrollbar="false">
      <view class="vault-badges-row">
        <view v-for="badge in badges" :key="badge.id" class="vault-badge">
          <text class="vault-badge-dot">{{ tokenGlyph(badge.kind) }}</text>
          <text class="vault-badge-text">{{ badge.text }}</text>
        </view>
      </view>
    </scroll-view>

    <view class="vault-milestone">
      <view class="vault-milestone-head">
        <text class="vault-milestone-headline">{{ headline }}</text>
        <text class="vault-milestone-percent">{{ percentText }}</text>
      </view>

      <view class="vault-progress-track">
        <view class="vault-progress-fill" :style="{ width: progressWidth }" />
      </view>

      <view class="vault-ladder">
        <view
          v-for="tier in GOLD_MILESTONES"
          :key="tier.id"
          class="vault-ladder-step"
          :class="{
            'vault-ladder-unlocked': !hideAmounts && isMilestoneUnlocked(summary.milestone, tier),
            'vault-ladder-next': !hideAmounts && summary.milestone.next?.id === tier.id,
          }"
        >
          <text class="vault-ladder-label">{{ tier.shortLabel }}</text>
        </view>
      </view>
    </view>
  </view>
</template>

<style scoped>
.vault-card {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-20);
}

.vault-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--gold-space-12);
}

.vault-title-group {
  display: flex;
  align-items: center;
  gap: var(--gold-space-10);
  flex: 1;
  min-width: 0;
}

.vault-icon {
  font-size: var(--gold-font-26);
  color: var(--gold-color-accent);
  line-height: var(--gold-leading-none);
}

.vault-title {
  font-size: var(--gold-font-30);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-text-primary);
}

.vault-tier-pill {
  padding: var(--gold-space-4) var(--gold-space-14);
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-accent-soft);
  color: var(--gold-color-on-accent);
  font-size: var(--gold-font-20);
  font-weight: var(--gold-weight-bold);
  line-height: var(--gold-leading-snug);
}

.vault-privacy-pill {
  padding: var(--gold-space-4) var(--gold-space-14);
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-surface-elevated);
  border: var(--gold-border-card);
  color: var(--gold-color-accent-soft);
  font-size: var(--gold-font-20);
  font-weight: var(--gold-weight-semibold);
}

.vault-total {
  font-size: var(--gold-font-30);
  font-weight: var(--gold-weight-extrabold);
  color: var(--gold-color-accent);
  flex-shrink: 0;
}

.vault-tray {
  background: var(--gold-color-bg);
  border: var(--gold-border-card);
  border-radius: var(--gold-radius-sm);
  padding: var(--gold-space-20);
}

.vault-empty-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--gold-space-16);
}

.vault-empty-copy {
  flex: 1;
  min-width: 0;
}

.vault-empty-text {
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-muted);
  line-height: var(--gold-leading-normal);
}

.vault-empty-cta {
  flex-shrink: 0;
  padding: var(--gold-space-10) var(--gold-space-20);
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-accent);
}

.vault-cta-hover {
  opacity: 0.85;
}

.vault-empty-cta-text {
  font-size: var(--gold-font-22);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-on-accent);
}

.vault-privacy-row {
  display: flex;
  align-items: center;
  padding: var(--gold-space-6) 0;
}

.vault-privacy-text {
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-muted);
}

.vault-tokens-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--gold-space-12);
}

.vault-token {
  width: 56rpx;
  height: 56rpx;
  border-radius: var(--gold-radius-xs);
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--gold-color-accent-bg);
  border: var(--gold-border-width) solid var(--gold-color-accent-border);
}

.vault-token-bar {
  background: var(--gold-color-accent-bg);
}

.vault-token-bean {
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-warm-bg);
}

.vault-token-jewelry {
  background: var(--gold-color-up-bg);
}

.vault-token-accumulation {
  background: var(--gold-color-freezing-bg);
}

.vault-token-other {
  background: var(--gold-color-surface-elevated);
}

.vault-token-glyph {
  font-size: var(--gold-font-26);
  color: var(--gold-color-accent);
  line-height: var(--gold-leading-none);
}

.vault-overflow {
  padding: var(--gold-space-8) var(--gold-space-16);
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-surface);
  border: var(--gold-border-width) solid var(--gold-color-accent-border);
}

.vault-overflow-text {
  font-size: var(--gold-font-22);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-accent-soft);
}

.vault-badges-scroll {
  width: 100%;
  white-space: nowrap;
}

.vault-badges-row {
  display: inline-flex;
  align-items: center;
  gap: var(--gold-space-10);
}

.vault-badge {
  display: inline-flex;
  align-items: center;
  gap: var(--gold-space-8);
  padding: var(--gold-space-8) var(--gold-space-16);
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-surface-elevated);
  border: var(--gold-border-card);
}

.vault-badge-dot {
  font-size: var(--gold-font-20);
  color: var(--gold-color-accent);
}

.vault-badge-text {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-primary);
  font-weight: var(--gold-weight-medium);
}

.vault-milestone {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-12);
}

.vault-milestone-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--gold-space-12);
}

.vault-milestone-headline {
  font-size: var(--gold-font-24);
  font-weight: var(--gold-weight-medium);
  color: var(--gold-color-accent-soft);
  flex: 1;
}

.vault-milestone-percent {
  font-size: var(--gold-font-24);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-accent);
}

.vault-progress-track {
  width: 100%;
  height: 12rpx;
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-bg);
  overflow: hidden;
}

.vault-progress-fill {
  height: 100%;
  border-radius: var(--gold-radius-round);
  background: linear-gradient(90deg, var(--gold-color-temp-warm), var(--gold-color-accent), var(--gold-color-accent-soft));
  transition: opacity 0.2s ease;
}

.vault-ladder {
  display: flex;
  align-items: center;
  gap: var(--gold-space-8);
}

.vault-ladder-step {
  flex: 1;
  text-align: center;
  padding: var(--gold-space-8) 0;
  border-radius: var(--gold-radius-2xs);
  background: var(--gold-color-bg);
  border: var(--gold-border-card);
}

.vault-ladder-unlocked {
  background: var(--gold-color-accent-bg);
  border-color: var(--gold-color-accent-border);
}

.vault-ladder-next {
  border-color: var(--gold-color-accent-border);
}

.vault-ladder-label {
  font-size: var(--gold-font-20);
  font-weight: var(--gold-weight-medium);
  color: var(--gold-color-text-faint);
}

.vault-ladder-unlocked .vault-ladder-label {
  color: var(--gold-color-accent-soft);
  font-weight: var(--gold-weight-bold);
}

.vault-ladder-next .vault-ladder-label {
  color: var(--gold-color-text-primary);
}
</style>
