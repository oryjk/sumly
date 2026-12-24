<script setup lang="ts">
/**
 * 我的 —— 账户身份、认证入口与账户生命周期。
 *
 * 登录为**显式操作**：无 token 时保持游客态，不在启动时自动登录。
 * 微信登录替代 Apple，手机号与邮箱认证保留。
 * 接口编排与确认弹窗统一收敛在页面层，子组件仅负责展示与表单输入。
 */
import { computed, ref } from "vue";
import { onShow } from "@dcloudio/uni-app";
import {
  deleteAccount,
  getCapabilities,
  loginWithEmail,
  loginWithPhone,
  registerWithEmail,
  resetPassword,
  sendEmailCode,
  sendPhoneCode,
} from "@/api/auth";
import { getSession, loginWithWechat } from "@/utils/sessionBridge";
import { isMockEnabled } from "@/mock";
import type { AuthCapabilities, EmailPurpose } from "@/types/auth";
import { useHoldingsStore } from "@/stores/holdings";
import { useMarketStore } from "@/stores/market";
import GoldTabBar from "@/components/GoldTabBar/GoldTabBar.vue";
import AccountActions from "./components/AccountActions.vue";
import AuthenticationForm from "./components/AuthenticationForm.vue";
import SyncStatus from "./components/SyncStatus.vue";

const holdings = useHoldingsStore();
const market = useMarketStore();
const session = getSession();

const authFormRef = ref<InstanceType<typeof AuthenticationForm> | null>(null);

const capabilities = ref<AuthCapabilities | null>(null);
const loadingCapabilities = ref(false);
const authBusy = ref(false);
const accountBusy = ref(false);
const formError = ref<string | null>(null);
const notice = ref<string | null>(null);
const lastPhoneSentAt = ref<number | null>(null);
const lastEmailSentAt = ref<number | null>(null);

const currentUser = session.currentUser;
const isLoggedIn = computed(() => currentUser.value !== null);

const fieldRows = computed(() => {
  const user = currentUser.value;
  if (!user) return [];
  return [
    { label: "用户 ID", value: String(user.id) },
    { label: "昵称", value: user.nickname || "（未设置）" },
    { label: "手机号", value: user.phone_number || "（未绑定）" },
    { label: "邮箱", value: user.email || "（未绑定）" },
    { label: "状态", value: user.status === "active" ? "正常" : "已冻结" },
  ];
});

function clearFeedback() {
  formError.value = null;
  notice.value = null;
}

function syncWorkspaceForCurrentUser() {
  const userID = session.currentUser.value?.id;
  holdings.openWorkspace(userID === undefined ? "guest" : `user:${userID}`);
}

async function loadCapabilities() {
  if (capabilities.value) return;
  loadingCapabilities.value = true;
  try {
    capabilities.value = await getCapabilities();
  } catch {
    // 能力检测失败不阻断登录入口，退回按需显示
    capabilities.value = { apple: false, wechat: true, phone: true, email: true };
  } finally {
    loadingCapabilities.value = false;
  }
}

async function runAuthAction(action: () => Promise<void>, failure: string, refreshAfter = false) {
  if (authBusy.value) return;
  authBusy.value = true;
  clearFeedback();
  try {
    await action();
    if (refreshAfter) {
      syncWorkspaceForCurrentUser();
      await loadCapabilities();
    }
  } catch (error) {
    formError.value = error instanceof Error ? error.message : failure;
  } finally {
    authBusy.value = false;
  }
}

async function handleSubmitWechat() {
  await runAuthAction(
    async () => {
      await loginWithWechat();
      notice.value = "已登录";
    },
    "微信登录失败",
    true,
  );
}

async function handleSendPhoneCode(payload: { phone: string }) {
  await runAuthAction(async () => {
    await sendPhoneCode(payload.phone);
    lastPhoneSentAt.value = Date.now();
    notice.value = "验证码已发送";
  }, "验证码发送失败");
}

async function handleSubmitPhone(payload: { phone: string; code: string }) {
  await runAuthAction(
    async () => {
      const result = await loginWithPhone(payload.phone, payload.code);
      session.applyLoginResult(result);
      notice.value = "已登录";
    },
    "手机号登录失败",
    true,
  );
}

async function handleSendEmailCode(payload: { email: string; purpose: EmailPurpose }) {
  // 登录不需要验证码，服务端也不接受该用途
  if (payload.purpose === "login") {
    notice.value = "登录无需验证码";
    return;
  }
  await runAuthAction(async () => {
    await sendEmailCode(payload.email, payload.purpose);
    lastEmailSentAt.value = Date.now();
    notice.value = "验证码已发送";
  }, "验证码发送失败");
}

async function handleSubmitEmailRegister(payload: { email: string; password: string; code: string }) {
  await runAuthAction(
    async () => {
      const result = await registerWithEmail(payload.email, payload.password, payload.code);
      session.applyLoginResult(result);
      notice.value = "已登录";
    },
    "邮箱注册失败",
    true,
  );
}

async function handleSubmitEmailLogin(payload: { email: string; password: string }) {
  await runAuthAction(
    async () => {
      const result = await loginWithEmail(payload.email, payload.password);
      session.applyLoginResult(result);
      notice.value = "已登录";
    },
    "邮箱登录失败",
    true,
  );
}

async function handleSubmitEmailReset(payload: { email: string; code: string; newPassword: string }) {
  await runAuthAction(async () => {
    await resetPassword(payload.email, payload.code, payload.newPassword);
    notice.value = "密码已重置，请重新登录";
    authFormRef.value?.clearResetPasswordFields();
  }, "密码重置失败");
}

function handleClearMarketCache() {
  market.clearCache();
  uni.showToast({ title: "行情缓存已清除", icon: "none" });
}

async function handleLogout() {
  if (accountBusy.value) return;
  accountBusy.value = true;
  try {
    await session.logout();
    syncWorkspaceForCurrentUser();
    uni.showToast({ title: "已退出登录", icon: "none" });
  } finally {
    accountBusy.value = false;
  }
}

function handleDeleteAccount() {
  if (accountBusy.value) return;
  const user = session.currentUser.value;
  if (!user) return;

  uni.showModal({
    title: "注销账户",
    content: "将永久删除该账户及其云端持仓记录，且无法恢复。游客数据不受影响。",
    confirmText: "注销",
    confirmColor: "#FF5D5D",
    success: async (result) => {
      if (!result.confirm) return;
      // 意图绑定当前账户与代际
      const intent = session.beginAccountDeletion();
      accountBusy.value = true;
      try {
        await session.performAuthorized((token) => deleteAccount(token));
        // 请求返回时若已换号或代际变化，不得继续清理新账户状态
        if (!session.isDeletionIntentCurrent(intent)) {
          uni.showToast({ title: "账户已变化，请重新确认", icon: "none" });
          return;
        }
        // 只清对应账户缓存，保留独立游客数据
        uni.removeStorageSync(`sumly:holdings:user:${intent.userID}`);
        session.clearSession();
        syncWorkspaceForCurrentUser();
        uni.showToast({ title: "账户已注销", icon: "success" });
      } catch (error) {
        uni.showToast({
          title: error instanceof Error ? error.message : "注销失败",
          icon: "none",
        });
      } finally {
        accountBusy.value = false;
      }
    },
  });
}

onShow(() => {
  // 恢复已保存的会话；手动退出过则保持游客态
  session.ensureSessionReady();
  // 登录后打开对应账户工作区，游客数据不被重新归属
  syncWorkspaceForCurrentUser();
  void loadCapabilities();
});
</script>

<template>
  <view class="page-container page-body">
    <view v-if="!isLoggedIn" class="gold-card">
      <text class="gold-card-title">登录记金</text>
      <text class="gold-hint">登录后可跨设备同步持仓记录；未登录时也可离线使用。</text>
      <view v-if="loadingCapabilities" class="auth-loading">
        <text class="gold-hint">正在检测可用登录方式…</text>
      </view>
      <AuthenticationForm
        v-else
        ref="authFormRef"
        :capabilities="capabilities"
        :busy="authBusy"
        :form-error="formError"
        :notice="notice"
        :last-phone-sent-at="lastPhoneSentAt"
        :last-email-sent-at="lastEmailSentAt"
        @clear-feedback="clearFeedback"
        @submit-wechat="handleSubmitWechat"
        @send-phone-code="handleSendPhoneCode"
        @submit-phone="handleSubmitPhone"
        @send-email-code="handleSendEmailCode"
        @submit-email-register="handleSubmitEmailRegister"
        @submit-email-login="handleSubmitEmailLogin"
        @submit-email-reset="handleSubmitEmailReset"
      />
    </view>

    <template v-else>
      <view class="gold-card">
        <text class="gold-card-title">我的账户</text>
        <view v-for="row in fieldRows" :key="row.label" class="gold-field-row">
          <text class="gold-field-label">{{ row.label }}</text>
          <text class="gold-field-value">{{ row.value }}</text>
        </view>
      </view>

      <view class="gold-card">
        <text class="gold-card-title">云端同步</text>
        <SyncStatus />
      </view>

      <view class="gold-card">
        <text class="gold-card-title">账户操作</text>
        <AccountActions
          :user="currentUser"
          :busy="accountBusy"
          @clear-cache="handleClearMarketCache"
          @logout="handleLogout"
          @delete-account="handleDeleteAccount"
        />
      </view>
    </template>

    <view v-if="isMockEnabled()" class="gold-card">
      <text class="gold-hint">当前为 mock 模式（VITE_USE_MOCK=true），登录不请求真实后端。</text>
    </view>

    <GoldTabBar active="account" add-enabled />
  </view>
</template>

<style scoped>
.auth-loading {
  padding: 48rpx 0;
  text-align: center;
}
</style>
