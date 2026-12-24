<script setup lang="ts">
import GoldIcon from "@/components/GoldIcon/GoldIcon.vue";
/**
 * 账户页权益卡与「偏好与工具」分组卡片展示组件。
 *
 * 仅接收 props 并派发事件，不直接调用 API、导航或认证存储；
 * 严格遵循审核态显隐开关，不渲染任何 Apple IAP 或微信虚拟支付入口。
 */
import type {
  AccountCloudBadge,
  MembershipEntitlementPresentation,
} from "../helpers";

const props = defineProps<{
  showMembershipSection: boolean;
  showFreeAccessNotice: boolean;
  membershipCard: MembershipEntitlementPresentation;
  hideAmounts: boolean;
  settingsAttention: AccountCloudBadge["settingsAttention"];
}>();

const emit = defineEmits<{
  (e: "toggle-privacy", value: boolean): void;
  (e: "open-knowledge"): void;
  (e: "open-feedback"): void;
  (e: "open-settings"): void;
}>();

function onSwitchPrivacy(event: unknown) {
  const checked = Boolean((event as { detail?: { value?: boolean } })?.detail?.value);
  emit("toggle-privacy", checked);
}
</script>

<template>
  <view class="account-sections">
    <view v-if="props.showMembershipSection" class="entitlement-card">
      <view class="entitlement-top">
        <view class="entitlement-badge-icon">
          <GoldIcon name="crown" />
        </view>
        <view class="entitlement-copy">
          <text class="entitlement-title">{{ props.membershipCard.title }}</text>
          <text class="entitlement-sub">{{ props.membershipCard.subtitle }}</text>
        </view>
        <view
          class="entitlement-pill"
          :class="{ 'entitlement-pill-active': props.membershipCard.isActive }"
        >
          <text
            class="entitlement-pill-text"
            :class="{ 'entitlement-pill-text-active': props.membershipCard.isActive }"
          >
            {{ props.membershipCard.badgeText }}
          </text>
        </view>
      </view>
      <text
        v-if="
          props.showFreeAccessNotice &&
          props.membershipCard.noticeText &&
          props.membershipCard.isActive
        "
        class="entitlement-notice"
      >
        {{ props.membershipCard.noticeText }}
      </text>
    </view>

    <view class="section-block">
      <text class="section-label">偏好与工具</text>
      <view class="menu-card">
        <view class="menu-row">
          <view class="row-icon-box">
            <GoldIcon :name="props.hideAmounts ? 'hidden' : 'eye'" />
          </view>
          <view class="row-text-col">
            <text class="row-title">隐私遮罩</text>
            <text class="row-sub">隐藏全应用金额与持仓克重</text>
          </view>
          <switch :checked="props.hideAmounts" color="#f2c512" @change="onSwitchPrivacy" />
        </view>

        <view class="menu-divider" />

        <view class="menu-row" hover-class="row-hover" @tap="emit('open-knowledge')">
          <view class="row-icon-box"><GoldIcon name="book" /></view>
          <view class="row-text-col">
            <text class="row-title">黄金课堂</text>
            <text class="row-sub">学习金价、宏观与记账知识</text>
          </view>
          <text class="row-chevron">›</text>
        </view>

        <view class="menu-divider" />

        <view class="menu-row" hover-class="row-hover" @tap="emit('open-feedback')">
          <view class="row-icon-box"><GoldIcon name="feedback" /></view>
          <view class="row-text-col">
            <text class="row-title">意见与反馈</text>
            <text class="row-sub">提交建议、报错或查看开发者回复</text>
          </view>
          <text class="row-chevron">›</text>
        </view>

        <view class="menu-divider" />

        <view class="menu-row" hover-class="row-hover" @tap="emit('open-settings')">
          <view class="row-icon-box"><GoldIcon name="cloud" /></view>
          <view class="row-text-col">
            <text class="row-title">账户与云同步设置</text>
            <text class="row-sub">云同步、默认口径、缓存与账号安全</text>
          </view>
          <view
            v-if="props.settingsAttention"
            class="attention-pill"
            :class="{ 'attention-pill-urgent': props.settingsAttention.urgent }"
          >
            <text
              class="attention-pill-text"
              :class="{ 'attention-pill-text-urgent': props.settingsAttention.urgent }"
            >
              {{ props.settingsAttention.text }}
            </text>
          </view>
          <text class="row-chevron">›</text>
        </view>
      </view>
    </view>
  </view>
</template>

<style scoped>
.account-sections {
  display: flex;
  flex-direction: column;
}

.entitlement-card {
  background: var(--gold-component-card-bg);
  border: var(--gold-border-width) solid var(--gold-color-accent-border);
  border-radius: var(--gold-component-card-radius);
  padding: var(--gold-space-24);
  margin-bottom: var(--gold-space-card-gap);
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-14);
}

.entitlement-top {
  display: flex;
  align-items: center;
  gap: var(--gold-space-18);
}

.entitlement-badge-icon {
  font-size: var(--gold-font-36);
  color: var(--gold-color-accent);
  width: 68rpx;
  height: 68rpx;
  border-radius: var(--gold-radius-sm);
  background: var(--gold-color-accent-bg);
  border: var(--gold-border-width) solid var(--gold-color-accent-border);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.entitlement-glyph {
  font-size: var(--gold-font-32);
  color: var(--gold-color-accent);
  line-height: var(--gold-leading-none);
}

.entitlement-copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-6);
}

.entitlement-title {
  font-size: var(--gold-font-30);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-accent-soft);
}

.entitlement-sub {
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-secondary);
  line-height: var(--gold-leading-normal);
}

.entitlement-pill,
.attention-pill {
  padding: var(--gold-space-6) var(--gold-space-16);
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-accent-bg);
  border: var(--gold-border-width) solid var(--gold-color-accent-border);
  flex-shrink: 0;
}

.entitlement-pill-active {
  background: var(--gold-color-down-bg);
  border-color: var(--gold-color-success);
}

.attention-pill-urgent {
  background: var(--gold-color-up-bg);
  border-color: var(--gold-color-danger);
}

.entitlement-pill-text,
.attention-pill-text {
  font-size: var(--gold-font-22);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-accent-soft);
}

.entitlement-pill-text-active {
  color: var(--gold-color-success);
}

.attention-pill-text-urgent {
  color: var(--gold-color-danger);
}

.entitlement-notice {
  font-size: var(--gold-font-22);
  color: var(--gold-color-accent-soft);
  padding: var(--gold-space-12) var(--gold-space-16);
  border-radius: var(--gold-radius-xs);
  background: var(--gold-color-bg);
}

.section-block {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-14);
  margin-bottom: var(--gold-space-card-gap);
}

.section-label {
  font-size: var(--gold-font-26);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-text-secondary);
  padding-left: var(--gold-space-8);
}

.menu-card {
  background: var(--gold-component-card-bg);
  border: var(--gold-component-card-border);
  border-radius: var(--gold-component-card-radius);
  overflow: hidden;
}

.menu-row {
  display: flex;
  align-items: center;
  gap: var(--gold-space-20);
  padding: var(--gold-space-24);
}

.row-hover {
  opacity: 0.78;
}

.menu-divider {
  height: var(--gold-border-width);
  background: var(--gold-color-border);
  margin-left: 108rpx;
}

.row-icon-box {
  font-size: var(--gold-font-36);
  color: var(--gold-color-accent);
  width: 64rpx;
  height: 64rpx;
  border-radius: var(--gold-radius-xs);
  background: var(--gold-color-accent-bg);
  border: var(--gold-border-width) solid var(--gold-color-accent-border);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.row-icon-text {
  font-size: var(--gold-font-26);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-accent);
  line-height: var(--gold-leading-none);
}

.row-text-col {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-4);
}

.row-title {
  font-size: var(--gold-font-28);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-text-primary);
}

.row-sub {
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-muted);
}

.row-chevron {
  font-size: var(--gold-font-34);
  color: var(--gold-color-text-faint);
  flex-shrink: 0;
}
</style>
