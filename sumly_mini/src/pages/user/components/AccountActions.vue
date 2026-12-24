<script setup lang="ts">
/**
 * 账户操作展示组件：可选清除行情缓存、退出登录与注销账户入口。
 *
 * 确认弹窗与接口调用归页面层编排，组件层仅负责展示与派发事件，不调用 uni.showModal。
 */
import type { AuthUser } from "@/types/auth";
import { providerBadgeLabel } from "../helpers";

const props = withDefaults(
  defineProps<{
    user: AuthUser | null;
    busy?: boolean;
    showClearCache?: boolean;
  }>(),
  {
    busy: false,
    showClearCache: true,
  },
);

const emit = defineEmits<{
  (e: "clear-cache"): void;
  (e: "logout"): void;
  (e: "delete-account"): void;
}>();

function onClearCache() {
  if (props.busy) return;
  emit("clear-cache");
}

function onLogout() {
  if (props.busy) return;
  emit("logout");
}

function onDeleteAccount() {
  if (props.busy) return;
  emit("delete-account");
}
</script>

<template>
  <view class="account-actions">
    <view class="gold-field-row">
      <text class="gold-field-label">登录方式</text>
      <text class="gold-field-value">
        {{ props.user ? providerBadgeLabel(props.user.provider) : "--" }}
      </text>
    </view>

    <view class="actions-list">
      <button
        v-if="props.showClearCache"
        class="gold-plain-button account-action"
        :class="{ 'account-action-disabled': props.busy }"
        :disabled="props.busy"
        @tap="onClearCache"
      >
        清除行情缓存
      </button>
      <button
        class="gold-plain-button account-action"
        :class="{ 'account-action-disabled': props.busy }"
        :disabled="props.busy"
        @tap="onLogout"
      >
        退出登录
      </button>
      <button
        class="gold-plain-button account-action account-action-danger"
        :class="{ 'account-action-disabled': props.busy }"
        :disabled="props.busy"
        @tap="onDeleteAccount"
      >
        永久注销账户
      </button>
    </view>

    <text class="gold-hint">
      退出后本地保留游客工作区，未同步修改不会丢失；永久注销会删除云端账户与该账户本机缓存，独立游客记录不受影响。
    </text>
  </view>
</template>

<style scoped>
.account-actions {
  display: flex;
  flex-direction: column;
}

.actions-list {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-16);
  margin-top: var(--gold-space-12);
}

.account-action {
  width: 100%;
  font-size: var(--gold-font-28);
  padding: var(--gold-space-22) 0;
}

.account-action-danger {
  color: var(--gold-color-danger);
  border-color: var(--gold-color-danger);
}

.account-action-disabled {
  opacity: 0.45;
}
</style>
