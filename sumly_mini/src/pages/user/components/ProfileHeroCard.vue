<script setup lang="ts">
import GoldIcon from "@/components/GoldIcon/GoldIcon.vue";
/**
 * 暗黑金「个人攒金名片」Hero 卡展示组件。
 * 仅接收 props 并派发交互事件，不直接调用 API 或认证存储。
 */
import { evaluateMilestoneProgress } from "@/utils/holdings/vault";
import { computed } from "vue";
import type { AuthUser } from "@/types/auth";
import {
  accountMonogram,
  formatMaskedAccountIdentifier,
  formatProfileCount,
  formatProfileGrams,
  providerBadgeLabel,
  type AccountCloudBadge,
  type GoldProfileSummary,
} from "../helpers";

const props = defineProps<{
  user: AuthUser | null;
  summary: GoldProfileSummary;
  cloudBadge: AccountCloudBadge;
  hideAmounts: boolean;
}>();

const emit = defineEmits<{
  (e: "open-login"): void;
  (e: "tap-cloud"): void;
  (e: "open-guest-import"): void;
}>();

const displayName = computed(() => props.user?.nickname?.trim() || "记金用户");
const monogram = computed(() => accountMonogram(props.user?.nickname));
const providerLabel = computed(() => providerBadgeLabel(props.user?.provider));
const maskedIdentifier = computed(() => (props.user ? formatMaskedAccountIdentifier(props.user) : ""));
const gramsText = computed(() => formatProfileGrams(props.summary.activeGrams, props.hideAmounts));
const countText = computed(() => formatProfileCount(props.summary.activeCount, props.hideAmounts));
const goalText = computed(() => {
  if (props.hideAmounts) return "••••";
  const milestone = evaluateMilestoneProgress(props.summary.activeGrams);
  return String(milestone.next?.targetGrams ?? milestone.current?.targetGrams ?? "—") + " g";
});
const cloudIconLabel = computed(() => {
  switch (props.cloudBadge.tone) {
    case "synced":
      return "✓";
    case "syncing":
      return "↻";
    case "pending":
      return "↑";
    case "failed":
    case "conflict":
      return "!";
    default:
      return "○";
  }
});

function handleCloudTap() {
  if (props.cloudBadge.iconAction === "none") return;
  emit("tap-cloud");
}
</script>

<template>
  <view class="hero-card">
    <view v-if="props.user" class="hero-block">
      <view class="hero-top">
        <view class="avatar-circle">
          <text class="avatar-text">{{ monogram }}</text>
        </view>
        <view class="identity-col">
          <view class="identity-name-row">
            <text class="identity-name">{{ displayName }}</text>
            <view class="provider-pill">
              <text class="provider-pill-text">{{ providerLabel }}</text>
            </view>
          </view>
          <text class="identity-sub">{{ maskedIdentifier }}</text>
        </view>
        <view
          class="cloud-btn"
          :class="`cloud-btn-${props.cloudBadge.tone}`"
          hover-class="tap-hover"
          @tap="handleCloudTap"
        >
          <text class="cloud-btn-glyph">{{ cloudIconLabel }}</text>
          <view v-if="props.cloudBadge.conflictBadgeText" class="cloud-conflict-dot">
            <text class="cloud-conflict-text">{{ props.cloudBadge.conflictBadgeText }}</text>
          </view>
          <view v-else-if="props.cloudBadge.tone === 'failed'" class="cloud-warn-dot" />
        </view>
      </view>

      <view class="cloud-status-line">
        <view class="tone-dot" :class="`tone-dot-${props.cloudBadge.tone}`" />
        <text class="cloud-status-title">{{ props.cloudBadge.title }}</text>
        <text class="cloud-status-detail">{{ props.cloudBadge.detail }}</text>
      </view>

      <view
        v-if="props.cloudBadge.guestImportHint"
        class="guest-import-bar"
        hover-class="tap-hover"
        @tap="emit('open-guest-import')"
      >
        <text class="guest-import-text">{{ props.cloudBadge.guestImportHint }}</text>
        <text class="guest-import-action">去导入 ›</text>
      </view>
    </view>

    <view v-else class="hero-top" role="button" @tap="emit('open-login')">
      <view class="gold-bag-badge"
        ><view class="gold-bag-glyph"><GoldIcon name="layers" /></view
      ></view>
      <view class="identity-col">
        <text class="guest-headline">登录 / 注册</text>
        <text class="identity-sub">游客模式 · 当前账本不同步</text>
      </view>
      <text>›</text>
    </view>
    <view class="archive-section">
      <view class="archive-metrics">
        <view class="metric-cell">
          <text class="metric-value metric-value-gold">{{ gramsText }}</text>
          <text class="metric-label">黄金持有</text>
        </view>

        <view class="metric-cell">
          <text class="metric-value">{{ countText }}</text>
          <text class="metric-label">持仓笔数</text>
        </view>

        <view class="metric-cell">
          <text class="metric-value metric-value-soft">{{ goalText }}</text>
          <text class="metric-label">攒金目标</text>
        </view>
      </view>
    </view>
  </view>
</template>

<style scoped>
.hero-card {
  margin-bottom: var(--gold-space-40);
}
.hero-block {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-20);
}

.hero-top {
  display: flex;
  align-items: center;
  gap: var(--gold-space-24);
}

.avatar-circle,
.gold-bag-badge {
  width: 104rpx;
  height: 104rpx;
  border-radius: var(--gold-radius-round);
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--gold-cell);
  flex-shrink: 0;
}
.avatar-circle {
  background: var(--gold-accent);
}
.avatar-text,
.gold-bag-glyph {
  font-size: var(--gold-font-40);
  font-weight: var(--gold-weight-extrabold);
  line-height: var(--gold-leading-none);
}

.avatar-text {
  color: var(--gold-color-on-accent);
}

.gold-bag-glyph {
  color: var(--gold-color-accent);
}

.identity-col {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-8);
}

.identity-name-row {
  display: flex;
  align-items: center;
  gap: var(--gold-space-12);
  flex-wrap: wrap;
}

.identity-name {
  font-size: var(--gold-font-36);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-text-primary);
  line-height: var(--gold-leading-snug);
}

.guest-headline {
  font-size: var(--gold-font-34);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-text-primary);
  line-height: var(--gold-leading-snug);
}

.provider-pill {
  padding: var(--gold-space-4) var(--gold-space-14);
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-accent-bg);
  border: var(--gold-border-width) solid var(--gold-color-accent-border);
}

.provider-pill-text {
  font-size: var(--gold-font-22);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-accent-soft);
}

.identity-sub {
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-muted);
}

.cloud-btn {
  position: relative;
  width: 72rpx;
  height: 72rpx;
  border-radius: var(--gold-radius-round);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  border: var(--gold-border-width) solid var(--gold-color-border);
  background: var(--gold-color-surface-elevated);
}

.tap-hover {
  opacity: 0.78;
}

.cloud-btn-synced {
  background: var(--gold-color-down-bg);
  border-color: var(--gold-color-success);
  color: var(--gold-color-success);
}

.cloud-btn-syncing,
.cloud-btn-pending {
  background: var(--gold-color-accent-bg);
  border-color: var(--gold-color-accent-border);
  color: var(--gold-color-accent);
}

.cloud-btn-failed {
  background: var(--gold-color-warm-bg);
  border-color: var(--gold-color-temp-warm);
  color: var(--gold-color-temp-warm);
}

.cloud-btn-conflict {
  background: var(--gold-color-up-bg);
  border-color: var(--gold-color-danger);
  color: var(--gold-color-danger);
}

.cloud-btn-glyph {
  font-size: var(--gold-font-32);
  font-weight: var(--gold-weight-bold);
  line-height: var(--gold-leading-none);
}

.cloud-conflict-dot {
  position: absolute;
  top: -6rpx;
  right: -6rpx;
  min-width: 30rpx;
  height: 30rpx;
  padding: 0 var(--gold-space-6);
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-danger);
  display: flex;
  align-items: center;
  justify-content: center;
}

.cloud-conflict-text {
  font-size: var(--gold-font-20);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-text-primary);
  line-height: var(--gold-leading-none);
}

.cloud-warn-dot {
  position: absolute;
  top: 2rpx;
  right: 2rpx;
  width: 14rpx;
  height: 14rpx;
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-danger);
}

.cloud-status-line {
  display: flex;
  align-items: center;
  gap: var(--gold-space-10);
  padding: var(--gold-space-14) var(--gold-space-18);
  border-radius: var(--gold-radius-sm);
  background: var(--gold-color-bg);
  border: var(--gold-border-card);
}

.tone-dot {
  width: 14rpx;
  height: 14rpx;
  border-radius: var(--gold-radius-round);
  flex-shrink: 0;
}

.tone-dot-synced {
  background: var(--gold-color-success);
}
.tone-dot-syncing,
.tone-dot-pending {
  background: var(--gold-color-accent);
}
.tone-dot-failed {
  background: var(--gold-color-temp-warm);
}
.tone-dot-conflict {
  background: var(--gold-color-danger);
}
.tone-dot-guest {
  background: var(--gold-color-text-faint);
}

.cloud-status-title {
  font-size: var(--gold-font-24);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-text-primary);
  flex-shrink: 0;
}

.cloud-status-detail {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-muted);
  flex: 1;
  min-width: 0;
}

.guest-import-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--gold-space-12);
  padding: var(--gold-space-16) var(--gold-space-20);
  border-radius: var(--gold-radius-sm);
  background: var(--gold-color-accent-bg);
  border: var(--gold-border-width) solid var(--gold-color-accent-border);
}

.guest-import-text {
  font-size: var(--gold-font-26);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-accent-soft);
}

.guest-import-action {
  font-size: var(--gold-font-24);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-accent);
  flex-shrink: 0;
}

.archive-metrics {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: var(--gold-space-40);
  gap: var(--gold-space-16);
}
.metric-cell {
  display: flex;
  flex-direction: column;
  text-align: center;
  gap: var(--gold-space-6);
}
.metric-value {
  font-size: var(--gold-font-36);
  font-weight: var(--gold-weight-semibold);
  overflow-wrap: anywhere;
}
.metric-label {
  color: var(--gold-muted);
  font-size: var(--gold-font-22);
}
</style>
