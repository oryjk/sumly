<script setup lang="ts">
/**
 * 显式登录底部弹框容器：封装 AuthenticationForm 与 H5 开发登录入口。
 *
 * 滚动锁由父页面（pages/user/index.vue）通过 page-meta 控制，
 * 组件本身不调用 API 或操作认证存储。
 */
import { ref } from "vue";
import type { AuthCapabilities, EmailPurpose } from "@/types/auth";
import AuthenticationForm from "./AuthenticationForm.vue";

const props = defineProps<{
  visible: boolean;
  capabilities: AuthCapabilities | null;
  loadingCapabilities: boolean;
  busy: boolean;
  formError: string | null;
  notice: string | null;
  lastPhoneSentAt: number | null;
  lastEmailSentAt: number | null;
  showDevLogin?: boolean;
}>();

const emit = defineEmits<{
  (e: "close"): void;
  (e: "clear-feedback"): void;
  (e: "submit-wechat"): void;
  (e: "send-phone-code", payload: { phone: string }): void;
  (e: "submit-phone", payload: { phone: string; code: string }): void;
  (e: "send-email-code", payload: { email: string; purpose: EmailPurpose }): void;
  (e: "submit-email-register", payload: { email: string; password: string; code: string }): void;
  (e: "submit-email-login", payload: { email: string; password: string }): void;
  (e: "submit-email-reset", payload: { email: string; code: string; newPassword: string }): void;
  (e: "submit-dev-login", payload: { identifier: string }): void;
}>();

const authFormRef = ref<InstanceType<typeof AuthenticationForm> | null>(null);
const devIdentifier = ref("dev-tester");

function noop() {
  // 阻止蒙层手势穿透到底层页面
}

function onDevIdentifierInput(event: unknown) {
  devIdentifier.value = (event as { detail?: { value?: string } })?.detail?.value ?? "";
}

function handleSubmitDev() {
  if (props.busy) return;
  emit("submit-dev-login", { identifier: devIdentifier.value.trim() });
}

function clearResetPasswordFields() {
  authFormRef.value?.clearResetPasswordFields();
}

defineExpose({ clearResetPasswordFields });
</script>

<template>
  <view
    v-if="props.visible"
    class="sheet-mask"
    @tap="emit('close')"
    @touchmove.stop.prevent="noop"
  >
    <view class="sheet-panel" @tap.stop="noop" @touchmove.stop="noop">
      <view class="sheet-header">
        <text class="sheet-title">登录 / 注册记金</text>
        <text class="sheet-close" @tap="emit('close')">关闭</text>
      </view>
      <text class="sheet-subtitle">登录后可跨设备云同步持仓；未登录时也可离线记账。</text>

      <view v-if="props.loadingCapabilities" class="auth-loading">
        <text class="gold-hint">正在检测可用登录方式…</text>
      </view>
      <view v-else class="auth-form-wrap">
        <AuthenticationForm
          ref="authFormRef"
          :capabilities="props.capabilities"
          :busy="props.busy"
          :form-error="props.formError"
          :notice="props.notice"
          :last-phone-sent-at="props.lastPhoneSentAt"
          :last-email-sent-at="props.lastEmailSentAt"
          @clear-feedback="emit('clear-feedback')"
          @submit-wechat="emit('submit-wechat')"
          @send-phone-code="(payload) => emit('send-phone-code', payload)"
          @submit-phone="(payload) => emit('submit-phone', payload)"
          @send-email-code="(payload) => emit('send-email-code', payload)"
          @submit-email-register="(payload) => emit('submit-email-register', payload)"
          @submit-email-login="(payload) => emit('submit-email-login', payload)"
          @submit-email-reset="(payload) => emit('submit-email-reset', payload)"
        />
      </view>

      <!-- #ifdef H5 -->
      <view v-if="props.showDevLogin" class="dev-login-box">
        <text class="dev-login-title">H5 开发登录（需后端开启 DEV_LOGIN_ENABLED）</text>
        <view class="dev-login-row">
          <input
            class="dev-login-input"
            :value="devIdentifier"
            placeholder="输入开发标识，如 dev-tester"
            placeholder-class="dev-placeholder"
            @input="onDevIdentifierInput"
          />
          <button
            class="gold-plain-button dev-login-btn"
            :class="{ 'btn-disabled': props.busy }"
            :disabled="props.busy"
            @tap="handleSubmitDev"
          >
            开发登录
          </button>
        </view>
      </view>
      <!-- #endif -->
    </view>
  </view>
</template>

<style scoped>
.sheet-mask {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 200;
  background: var(--gold-color-overlay);
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
}

.sheet-panel {
  background: var(--gold-color-surface);
  border-top: var(--gold-component-card-border);
  border-top-left-radius: var(--gold-radius-xl);
  border-top-right-radius: var(--gold-radius-xl);
  padding: var(--gold-space-32) var(--gold-space-32) calc(var(--gold-space-40) + env(safe-area-inset-bottom, 0px));
  max-height: 86vh;
  overflow-y: auto;
}

.sheet-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: var(--gold-space-10);
}

.sheet-title {
  font-size: var(--gold-font-34);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-text-primary);
}

.sheet-close {
  font-size: var(--gold-font-26);
  color: var(--gold-color-accent);
  padding: var(--gold-space-8) var(--gold-space-12);
}

.sheet-subtitle {
  display: block;
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-muted);
  margin-bottom: var(--gold-space-24);
}

.auth-loading {
  padding: var(--gold-space-48) 0;
  text-align: center;
}

.auth-form-wrap {
  display: flex;
  flex-direction: column;
  align-items: stretch;
}

.dev-login-box {
  margin-top: var(--gold-space-24);
  padding-top: var(--gold-space-20);
  border-top: var(--gold-border-divider);
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-12);
}

.dev-login-title {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-muted);
}

.dev-login-row {
  display: flex;
  align-items: center;
  gap: var(--gold-space-12);
}

.dev-login-input {
  flex: 1;
  height: var(--gold-component-input-height);
  background: var(--gold-component-input-bg);
  border: var(--gold-component-input-border);
  border-radius: var(--gold-component-input-radius);
  padding: 0 var(--gold-space-20);
  font-size: var(--gold-font-26);
  color: var(--gold-color-text-primary);
}

.dev-placeholder {
  color: var(--gold-color-text-faint);
}

.dev-login-btn {
  padding: var(--gold-space-18) var(--gold-space-24);
  font-size: var(--gold-font-26);
  flex-shrink: 0;
}

.btn-disabled {
  opacity: 0.45;
}
</style>
