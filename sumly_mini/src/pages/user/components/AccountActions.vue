<script setup lang="ts">
/**
 * 账户操作展示组件：清除行情缓存、退出登录与注销账户入口。
 *
 * 确认弹窗与接口调用归页面层（src/pages/user/index.vue）编排，组件层仅负责展示与派发事件。
 */
import type { AuthUser } from "@/types/auth";

const props = defineProps<{
  user: AuthUser | null;
  busy?: boolean;
}>();

const emit = defineEmits<{
  (e: "clear-cache"): void;
  (e: "logout"): void;
  (e: "delete-account"): void;
}>();

function providerLabel(user: AuthUser): string {
  switch (user.provider) {
    case "wechat":
      return "微信";
    case "phone":
      return "手机号";
    case "email":
      return "邮箱";
    default:
      return "未知";
  }
}
</script>

<template>
  <view class="account-actions">
    <view class="gold-field-row">
      <text class="gold-field-label">登录方式</text>
      <text class="gold-field-value">{{ props.user ? providerLabel(props.user) : "--" }}</text>
    </view>

    <button class="gold-plain-button account-action" :disabled="Boolean(props.busy)" @tap="emit('clear-cache')">
      清除行情缓存
    </button>
    <button class="gold-plain-button account-action" :disabled="Boolean(props.busy)" @tap="emit('logout')">
      退出登录
    </button>
    <button class="gold-plain-button account-action account-action-danger" :disabled="Boolean(props.busy)" @tap="emit('delete-account')">
      注销账户
    </button>

    <text class="gold-hint">
      退出后本地保留游客工作区，未同步的修改不会丢失；注销会删除云端账户与该账户的持仓缓存，游客数据不受影响。
    </text>
  </view>
</template>

<style scoped>
.account-action {
  margin-top: 16rpx;
  font-size: 27rpx;
  padding: 22rpx 0;
}

.account-action-danger {
  color: var(--gold-up);
}
</style>
