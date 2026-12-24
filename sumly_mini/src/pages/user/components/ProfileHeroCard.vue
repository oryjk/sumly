<script setup lang="ts">
import GoldIcon from "@/components/GoldIcon/GoldIcon.vue";
/**
 * 暗黑金「个人攒金名片」Hero 卡展示组件。
 * 仅接收 props 并派发交互事件，不直接调用 API 或认证存储。
 */
import { computed } from "vue";
import type { AuthUser } from "@/types/auth";
import {
  accountMonogram,
  formatCompanionDays,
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

const guestValueTags = ["云同步", "多设备", "防丢失"];

const displayName = computed(() => props.user?.nickname?.trim() || "记金用户");
const monogram = computed(() => accountMonogram(props.user?.nickname));
const providerLabel = computed(() => providerBadgeLabel(props.user?.provider));
const maskedIdentifier = computed(() =>
  props.user ? formatMaskedAccountIdentifier(props.user) : "",
);
const gramsText = computed(() => formatProfileGrams(props.summary.activeGrams, props.hideAmounts));
const countText = computed(() => formatProfileCount(props.summary.activeCount, props.hideAmounts));
const daysText = computed(() => formatCompanionDays(props.summary.companionDays));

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

    <view v-else class="hero-block">
      <view class="hero-top">
        <view class="gold-bag-badge">
          <view class="gold-bag-glyph"><GoldIcon name="holdings" /></view>
        </view>
        <view class="identity-col">
          <text class="guest-headline">让积累，有自己的名字</text>
          <view class="guest-status-row">
            <view class="tone-dot tone-dot-guest" />
            <text class="guest-mode-text">本地离线记账中</text>
          </view>
        </view>
      </view>

      <view class="value-tags">
        <view v-for="tag in guestValueTags" :key="tag" class="value-tag">
          <GoldIcon name="check" />
          <text class="value-tag-text">{{ tag }}</text>
        </view>
      </view>

      <button class="gold-primary-button login-cta" @tap="emit('open-login')">
        登录 / 注册
      </button>
    </view>

    <view class="hero-divider" />

    <view class="archive-section">
      <view class="archive-header">
        <view class="archive-title-wrap">
          <view class="archive-spark"><GoldIcon name="vault" /></view>
          <text class="archive-title">我的攒金档案</text>
        </view>
        <view
          class="milestone-pill"
          :class="{ 'milestone-pill-unlocked': props.summary.hasUnlockedMilestone }"
        >
          <text
            class="milestone-text"
            :class="{ 'milestone-text-unlocked': props.summary.hasUnlockedMilestone }"
          >
            {{ props.summary.milestoneTitle }}
          </text>
        </view>
      </view>

      <view class="archive-metrics">
        <view class="metric-cell">
          <text class="metric-value metric-value-gold">{{ gramsText }}</text>
          <text class="metric-label">累计有效克重</text>
        </view>
        <view class="metric-sep" />
        <view class="metric-cell">
          <text class="metric-value">{{ countText }}</text>
          <text class="metric-label">持仓笔数</text>
        </view>
        <view class="metric-sep" />
        <view class="metric-cell">
          <text class="metric-value metric-value-soft">{{ daysText }}</text>
          <text class="metric-label">陪伴天数</text>
        </view>
      </view>
    </view>
  </view>
</template>

<style scoped>
.hero-card {
  background: var(--gold-color-hero);
  border: var(--gold-border-width) solid var(--gold-color-accent-border);
  border-radius: var(--gold-component-card-radius);
  padding: var(--gold-space-32);
  margin-bottom: var(--gold-space-card-gap);
  box-shadow: var(--gold-shadow-card);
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
  width: 92rpx;
  height: 92rpx;
  border-radius: var(--gold-radius-round);
  border: var(--gold-border-width-strong) solid var(--gold-color-accent-border);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.avatar-circle {
  background: linear-gradient(135deg, var(--gold-color-accent-soft), var(--gold-color-accent));
}

.gold-bag-badge {
  background: var(--gold-color-accent-bg);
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

.tone-dot-synced { background: var(--gold-color-success); }
.tone-dot-syncing,
.tone-dot-pending { background: var(--gold-color-accent); }
.tone-dot-failed { background: var(--gold-color-temp-warm); }
.tone-dot-conflict { background: var(--gold-color-danger); }
.tone-dot-guest { background: var(--gold-color-text-faint); }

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

.guest-status-row {
  display: flex;
  align-items: center;
  gap: var(--gold-space-10);
}

.guest-mode-text {
  font-size: var(--gold-font-26);
  color: var(--gold-color-text-secondary);
}

.value-tags {
  display: flex;
  flex-wrap: wrap;
  gap: var(--gold-space-12);
}

.value-tag {
  font-size: var(--gold-font-24);
  color: var(--gold-color-accent);
  display: flex;
  align-items: center;
  gap: var(--gold-space-8);
  padding: var(--gold-space-8) var(--gold-space-18);
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-bg);
  border: var(--gold-border-card);
}

.value-tag-dot {
  width: 8rpx;
  height: 8rpx;
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-accent);
}

.value-tag-text {
  font-size: var(--gold-font-24);
  font-weight: var(--gold-weight-medium);
  color: var(--gold-color-accent-soft);
}

.login-cta {
  width: 100%;
}

.hero-divider {
  height: var(--gold-border-width);
  background: var(--gold-color-border);
  margin: var(--gold-space-24) 0;
}

.archive-section {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-18);
}

.archive-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--gold-space-12);
}

.archive-title-wrap {
  display: flex;
  align-items: center;
  gap: var(--gold-space-10);
}

.archive-spark {
  font-size: var(--gold-font-26);
  color: var(--gold-color-accent);
}

.archive-title {
  font-size: var(--gold-font-26);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-text-secondary);
}

.milestone-pill {
  padding: var(--gold-space-6) var(--gold-space-16);
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-surface-elevated);
  border: var(--gold-border-card);
}

.milestone-pill-unlocked {
  background: var(--gold-color-accent-bg);
  border-color: var(--gold-color-accent-border);
}

.milestone-text {
  font-size: var(--gold-font-22);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-text-secondary);
}

.milestone-text-unlocked {
  color: var(--gold-color-accent-soft);
}

.archive-metrics {
  display: flex;
  align-items: center;
  padding: var(--gold-space-20) var(--gold-space-8);
  border-radius: var(--gold-radius-sm);
  background: var(--gold-color-bg);
  border: var(--gold-border-card);
}

.metric-cell {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--gold-space-8);
  min-width: 0;
}

.metric-sep {
  width: var(--gold-border-width);
  height: 48rpx;
  background: var(--gold-color-border);
}

.metric-value {
  font-size: var(--gold-font-30);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-text-primary);
  line-height: var(--gold-leading-tight);
}

.metric-value-gold { color: var(--gold-color-accent); }
.metric-value-soft { color: var(--gold-color-accent-soft); }

.metric-label {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-muted);
}
</style>
