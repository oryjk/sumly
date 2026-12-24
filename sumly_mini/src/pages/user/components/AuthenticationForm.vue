<script setup lang="ts">
/**
 * 认证表单展示组件：微信 / 手机号 / 邮箱三种方式，含验证码与密码重置输入校验。
 *
 * 接口调用与会话写入归页面层（src/pages/user/index.vue）编排；组件层仅做表单校验与事件派发。
 */
import { isPreview } from "@/config/preview";
import { computed, ref } from "vue";
import {
  codeProblem,
  normalizeEmail,
  normalizePhone,
  passwordProblem,
  sendCodeProblem,
} from "@/utils/authForms";
import type { AuthCapabilities, EmailPurpose } from "@/types/auth";

const props = defineProps<{
  capabilities: AuthCapabilities | null;
  busy?: boolean;
  formError?: string | null;
  notice?: string | null;
  lastPhoneSentAt?: number | null;
  lastEmailSentAt?: number | null;
}>();

const emit = defineEmits<{
  (e: "clear-feedback"): void;
  (e: "submit-wechat"): void;
  (e: "send-phone-code", payload: { phone: string }): void;
  (e: "submit-phone", payload: { phone: string; code: string }): void;
  (e: "send-email-code", payload: { email: string; purpose: EmailPurpose }): void;
  (e: "submit-email-register", payload: { email: string; password: string; code: string }): void;
  (e: "submit-email-login", payload: { email: string; password: string }): void;
  (e: "submit-email-reset", payload: { email: string; code: string; newPassword: string }): void;
}>();

type Mode = "wechat" | "phone" | "email";

const mode = ref<Mode>("wechat");
const phone = ref("");
const email = ref("");
const code = ref("");
const password = ref("");
const newPassword = ref("");
const emailPurpose = ref<EmailPurpose>("register");

const phoneNumber = computed(() => normalizePhone(phone.value));
const emailAddress = computed(() => normalizeEmail(email.value));

const phoneProblem = computed(() =>
  phone.value.trim() && !phoneNumber.value ? "请输入有效的 +86 手机号" : "",
);
const emailProblem = computed(() =>
  email.value.trim() && !emailAddress.value ? "请输入有效的邮箱地址" : "",
);
const codeFieldProblem = computed(() => (code.value.trim() ? codeProblem(code.value) : ""));
const passwordFieldProblem = computed(() =>
  password.value ? passwordProblem(password.value) : "",
);
const newPasswordProblem = computed(() =>
  newPassword.value ? passwordProblem(newPassword.value) : "",
);

/** 各方式的可用性由服务端能力决定。 */
const canWechat = computed(() => props.capabilities?.wechat !== false);
const canPhone = computed(() => props.capabilities?.phone !== false);
const canEmail = computed(() => props.capabilities?.email !== false);

/** 重发冷却提示。 */
const phoneCooldown = computed(() => sendCodeProblem(phoneNumber.value ?? "", props.lastPhoneSentAt ?? null));
const emailCooldown = computed(() => sendCodeProblem(emailAddress.value ?? "", props.lastEmailSentAt ?? null));

const canSubmit = computed(() => {
  if (props.busy) return false;
  if (mode.value === "wechat") return canWechat.value;
  if (mode.value === "phone") {
    return Boolean(phoneNumber.value) && !codeFieldProblem.value && !phoneProblem.value;
  }
  if (emailPurpose.value === "reset_password") {
    return (
      Boolean(emailAddress.value) &&
      !codeFieldProblem.value &&
      !newPasswordProblem.value &&
      Boolean(newPassword.value)
    );
  }
  if (props.capabilities === null) return false;
  return (
    Boolean(emailAddress.value) &&
    !codeFieldProblem.value &&
    !passwordFieldProblem.value &&
    Boolean(password.value)
  );
});

function readValue(event: unknown): string {
  return (event as { detail?: { value?: string } })?.detail?.value ?? "";
}

function onPhoneInput(event: unknown) {
  phone.value = readValue(event);
}
function onEmailInput(event: unknown) {
  email.value = readValue(event);
}
function onCodeInput(event: unknown) {
  code.value = readValue(event);
}
function onPasswordInput(event: unknown) {
  password.value = readValue(event);
}
function onNewPasswordInput(event: unknown) {
  newPassword.value = readValue(event);
}

function resetFeedback() {
  emit("clear-feedback");
}

function submitWechat() {
  if (props.busy) return;
  emit("submit-wechat");
}

function sendPhone() {
  if (props.busy || !phoneNumber.value || phoneCooldown.value) return;
  emit("send-phone-code", { phone: phoneNumber.value });
}

function sendEmail() {
  if (props.busy || !emailAddress.value || emailCooldown.value) return;
  emit("send-email-code", { email: emailAddress.value, purpose: emailPurpose.value });
}

function submitPhone() {
  if (props.busy || !phoneNumber.value) return;
  emit("submit-phone", { phone: phoneNumber.value, code: code.value.trim() });
}

function submitEmail() {
  if (props.busy || !emailAddress.value) return;
  if (emailPurpose.value === "reset_password") {
    emit("submit-email-reset", {
      email: emailAddress.value,
      code: code.value.trim(),
      newPassword: newPassword.value,
    });
    return;
  }
  if (emailPurpose.value === "register") {
    emit("submit-email-register", {
      email: emailAddress.value,
      password: password.value,
      code: code.value.trim(),
    });
    return;
  }
  emit("submit-email-login", {
    email: emailAddress.value,
    password: password.value,
  });
}

function clearResetPasswordFields() {
  emailPurpose.value = "register";
  code.value = "";
  newPassword.value = "";
}

defineExpose({ clearResetPasswordFields });
</script>

<template>
  <view class="auth-form">
    <text v-if="isPreview" class="gold-hint">仅供界面预览，请勿填写真实账号或密码。</text>
    <view class="auth-modes">
      <view v-if="canWechat" class="gold-capsule" :class="{ 'gold-capsule-active': mode === 'wechat' }" @tap="mode = 'wechat'; resetFeedback()">
        微信
      </view>
      <view v-if="canPhone" class="gold-capsule" :class="{ 'gold-capsule-active': mode === 'phone' }" @tap="mode = 'phone'; resetFeedback()">
        手机号
      </view>
      <view v-if="canEmail" class="gold-capsule" :class="{ 'gold-capsule-active': mode === 'email' }" @tap="mode = 'email'; resetFeedback()">
        邮箱
      </view>
    </view>

    <view v-if="mode === 'wechat'" class="auth-wechat">
      <text class="gold-hint">使用微信身份登录，可跨设备同步持仓记录。</text>
      <button class="gold-primary-button auth-action" :disabled="Boolean(props.busy)" @tap="submitWechat">
        {{ props.busy ? "登录中…" : "微信登录" }}
      </button>
    </view>

    <view v-else-if="mode === 'phone'" class="auth-fields">
      <view class="auth-row">
        <text class="auth-label">手机号</text>
        <input
          class="auth-input"
          type="number"
          :value="phone"
          placeholder="+86 手机号"
          placeholder-class="auth-placeholder"
          @input="onPhoneInput"
        />
      </view>
      <text v-if="phoneProblem" class="auth-problem">{{ phoneProblem }}</text>

      <view class="auth-row">
        <text class="auth-label">验证码</text>
        <input
          class="auth-input auth-input-narrow"
          type="number"
          :value="code"
          placeholder="6 位"
          placeholder-class="auth-placeholder"
          @input="onCodeInput"
        />
        <text class="auth-send" :class="{ 'auth-send-disabled': phoneCooldown }" @tap="sendPhone">
          {{ phoneCooldown || "获取验证码" }}
        </text>
      </view>
      <text v-if="codeFieldProblem" class="auth-problem">{{ codeFieldProblem }}</text>

      <button class="gold-primary-button auth-action" :disabled="!canSubmit" @tap="submitPhone">
        {{ props.busy ? "登录中…" : "登录" }}
      </button>
    </view>

    <view v-else class="auth-fields">
      <view class="auth-row">
        <text class="auth-label">邮箱</text>
        <input
          class="auth-input"
          :value="email"
          placeholder="name@example.com"
          placeholder-class="auth-placeholder"
          @input="onEmailInput"
        />
      </view>
      <text v-if="emailProblem" class="auth-problem">{{ emailProblem }}</text>

      <view class="auth-row">
        <text class="auth-label">验证码</text>
        <input
          class="auth-input auth-input-narrow"
          type="number"
          :value="code"
          placeholder="6 位"
          placeholder-class="auth-placeholder"
          @input="onCodeInput"
        />
        <text class="auth-send" :class="{ 'auth-send-disabled': emailCooldown }" @tap="sendEmail">
          {{ emailCooldown || "获取验证码" }}
        </text>
      </view>
      <text v-if="codeFieldProblem" class="auth-problem">{{ codeFieldProblem }}</text>

      <view v-if="emailPurpose === 'reset_password'" class="auth-row">
        <text class="auth-label">新密码</text>
        <input
          class="auth-input"
          :value="newPassword"
          placeholder="至少 8 个字符"
          placeholder-class="auth-placeholder"
          @input="onNewPasswordInput"
        />
      </view>
      <text v-if="newPasswordProblem" class="auth-problem">{{ newPasswordProblem }}</text>

      <view v-else class="auth-row">
        <text class="auth-label">密码</text>
        <input
          class="auth-input"
          :value="password"
          placeholder="至少 8 个字符"
          placeholder-class="auth-placeholder"
          @input="onPasswordInput"
        />
      </view>
      <text v-if="passwordFieldProblem" class="auth-problem">{{ passwordFieldProblem }}</text>

      <button class="gold-primary-button auth-action" :disabled="!canSubmit" @tap="submitEmail">
        {{
          props.busy
            ? "处理中…"
            : emailPurpose === "reset_password"
              ? "重置密码"
              : emailPurpose === "register"
                ? "注册并登录"
                : "登录"
        }}
      </button>

      <view class="auth-switch">
        <text
          v-if="emailPurpose === 'register'"
          class="auth-link"
          @tap="emailPurpose = 'login'; resetFeedback()"
        >
          已有账号？去登录
        </text>
        <text
          v-else-if="emailPurpose === 'login'"
          class="auth-link"
          @tap="emailPurpose = 'register'; resetFeedback()"
        >
          没有账号？去注册
        </text>
        <text class="auth-link" @tap="emailPurpose = 'reset_password'; resetFeedback()">
          忘记密码
        </text>
      </view>
    </view>

    <text v-if="props.formError" class="auth-feedback auth-feedback-error">{{ props.formError }}</text>
    <text v-else-if="props.notice" class="auth-feedback">{{ props.notice }}</text>
  </view>
</template>

<style scoped>
.auth-modes {
  display: flex;
  gap: var(--gold-space-12);
  margin-bottom: 24rpx;
}

.auth-row {
  display: flex;
  align-items: center;
  gap: var(--gold-space-16);
  padding: var(--gold-space-12) 0;
}

.auth-label {
  width: 120rpx;
  font-size: var(--gold-font-26);
  color: var(--gold-muted);
  flex-shrink: 0;
}

.auth-input {
  flex: 1;
  height: var(--gold-input-h);
  background: var(--gold-cell);
  border: var(--gold-hairline) solid var(--gold-stroke);
  border-radius: var(--gold-radius-input);
  padding: 0 var(--gold-space-20);
  font-size: var(--gold-font-28);
  color: var(--gold-ink);
}

.auth-input-narrow {
  max-width: 180rpx;
}

.auth-placeholder {
  color: var(--gold-faint);
}

.auth-send {
  font-size: var(--gold-font-24);
  color: var(--gold-accent);
  flex-shrink: 0;
  padding: 0 var(--gold-space-8);
}

.auth-send-disabled {
  color: var(--gold-faint);
}

.auth-problem {
  display: block;
  font-size: var(--gold-font-22);
  color: var(--gold-up);
  margin: -6rpx 0 8rpx;
}

.auth-action {
  margin-top: 24rpx;
}

.auth-switch {
  display: flex;
  justify-content: space-between;
  margin-top: 20rpx;
}

.auth-link {
  font-size: var(--gold-font-24);
  color: var(--gold-accent);
}

.auth-feedback {
  display: block;
  margin-top: 16rpx;
  font-size: var(--gold-font-24);
  color: var(--gold-muted);
}

.auth-feedback-error {
  color: var(--gold-up);
}
</style>
