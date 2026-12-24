<script setup lang="ts">
import { tabPageInsets } from "@/utils/tabPageInsets";
import GoldIcon from "@/components/GoldIcon/GoldIcon.vue";
/**
 * 我的 —— 暗黑金个人攒金名片、账号权益、偏好与工具入口及显式登录编排。
 *
 * 合规约束：
 * - 登录为显式操作，无 token 保持游客态，不自动静默登录；
 * - 审核态（miniReview.shouldRestrictFeatures === true）下自动隐藏商业化/权益引导区块；
 * - 微信小程序端严禁出现 Apple IAP 或微信虚拟支付入口。
 */
import { computed, ref } from "vue";
import { onShow } from "@dcloudio/uni-app";
import {
  getCapabilities,
  loginWithEmail,
  loginWithPhone,
  registerWithEmail,
  resetPassword,
  sendEmailCode,
  sendPhoneCode,
} from "@/api/auth";
import { useMiniReviewStatus } from "@/composables/useMiniReviewStatus";
import { MINI_PROGRAM_VERSION } from "@/config/generatedMiniProgramVersion";
import { isMockEnabled } from "@/mock";
import { useAppConfigStore } from "@/stores/appConfig";
import { useHoldingsStore } from "@/stores/holdings";
import { useHoldingsSync } from "@/stores/holdingsSync";
import {
  navigateToFeedbackCenter,
  navigateToKnowledgeHub,
  navigateToUserSettings,
} from "@/stores/navigation";
import { usePreferencesStore } from "@/stores/preferences";
import type { AuthCapabilities, AuthCredentials, EmailPurpose } from "@/types/auth";
import { useHoldingStorage } from "@/utils/holdingStorage";
import { requestApi } from "@/utils/request";
import { getSession, loginWithWechat } from "@/utils/sessionBridge";
import GoldTabBar from "@/components/GoldTabBar/GoldTabBar.vue";
import AccountMenuCard from "./components/AccountMenuCard.vue";
import LoginSheet from "./components/LoginSheet.vue";
import ProfileHeroCard from "./components/ProfileHeroCard.vue";
import {
  computeGoldProfileSummary,
  formatAccountMembership,
  formatMiniAppVersion,
  resolveAccountCloudBadge,
} from "./helpers";

const insets = tabPageInsets();
const holdings = useHoldingsStore();
const sync = useHoldingsSync();
const preferences = usePreferencesStore();
const appConfig = useAppConfigStore();
const miniReview = useMiniReviewStatus();
const holdingStorage = useHoldingStorage();
const session = getSession();

const loginSheetRef = ref<InstanceType<typeof LoginSheet> | null>(null);
const loginModalOpen = ref(false);
const capabilities = ref<AuthCapabilities | null>(null);
const loadingCapabilities = ref(false);
const authBusy = ref(false);
const formError = ref<string | null>(null);
const notice = ref<string | null>(null);
const lastPhoneSentAt = ref<number | null>(null);
const lastEmailSentAt = ref<number | null>(null);
const guestRecordCount = ref(0);

const currentUser = session.currentUser;
const isLoggedIn = computed(() => currentUser.value !== null);
const pageLockStyle = computed(() => (loginModalOpen.value ? "overflow: hidden;" : ""));

const profileSummary = computed(() => computeGoldProfileSummary(holdings.document.value.records));
const cloudBadge = computed(() =>
  resolveAccountCloudBadge({
    isLoggedIn: isLoggedIn.value,
    syncStatus: sync.status.value,
    pendingSync: holdings.pendingSync.value,
    conflictCount: sync.conflicts.value.length,
    guestRecordCount: guestRecordCount.value,
    lastError: sync.lastError.value,
  }),
);
const visibility = computed(() =>
  appConfig.resolveVisibility(currentUser.value?.membership ?? null),
);
const membershipCard = computed(() =>
  formatAccountMembership(currentUser.value?.membership ?? null, {
    paywall: appConfig.membershipPaywall.value,
    isLoggedIn: isLoggedIn.value,
  }),
);
const versionLabel = computed(() => formatMiniAppVersion(MINI_PROGRAM_VERSION));

function clearFeedback() {
  formError.value = null;
  notice.value = null;
}

function syncWorkspaceForCurrentUser() {
  const userID = session.currentUser.value?.id;
  holdings.openWorkspace(userID === undefined ? "guest" : `user:${userID}`);
}

function refreshGuestRecordCount() {
  if (!isLoggedIn.value) {
    guestRecordCount.value = 0;
    return;
  }
  const guestWorkspace = holdingStorage.load("guest");
  const accountIds = new Set(holdings.document.value.records.map((r) => r.id.toLowerCase()));
  guestRecordCount.value = guestWorkspace.document.records.filter(
    (record) => !accountIds.has(record.id.toLowerCase()),
  ).length;
}

async function loadCapabilities() {
  if (capabilities.value) return;
  loadingCapabilities.value = true;
  try {
    capabilities.value = await getCapabilities();
  } catch {
    capabilities.value = { apple: false, wechat: true, phone: true, email: true };
  } finally {
    loadingCapabilities.value = false;
  }
}

function openLoginModal() {
  clearFeedback();
  loginModalOpen.value = true;
  void loadCapabilities();
}

function closeLoginModal() {
  if (authBusy.value) return;
  loginModalOpen.value = false;
}

async function completeLoginTransition() {
  syncWorkspaceForCurrentUser();
  refreshGuestRecordCount();
  loginModalOpen.value = false;
  uni.showToast({ title: "已登录", icon: "success" });
  void miniReview.refreshForIdentityChange();
  void appConfig.refresh({ force: true });
}

async function runAuthAction(
  action: () => Promise<void>,
  failure: string,
  completeLogin = false,
) {
  if (authBusy.value) return;
  authBusy.value = true;
  clearFeedback();
  try {
    await action();
    if (completeLogin) {
      await completeLoginTransition();
    }
  } catch (error) {
    formError.value = error instanceof Error ? error.message : failure;
  } finally {
    authBusy.value = false;
  }
}

function handleSubmitWechat() {
  void runAuthAction(async () => loginWithWechat(), "微信登录失败", true);
}

function handleSendPhoneCode(payload: { phone: string }) {
  void runAuthAction(async () => {
    await sendPhoneCode(payload.phone);
    lastPhoneSentAt.value = Date.now();
    notice.value = "验证码已发送";
  }, "验证码发送失败");
}

function handleSubmitPhone(payload: { phone: string; code: string }) {
  void runAuthAction(
    async () => {
      session.applyLoginResult(await loginWithPhone(payload.phone, payload.code));
    },
    "手机号登录失败",
    true,
  );
}

function handleSendEmailCode(payload: { email: string; purpose: EmailPurpose }) {
  if (payload.purpose === "login") {
    notice.value = "登录无需验证码";
    return;
  }
  void runAuthAction(async () => {
    await sendEmailCode(payload.email, payload.purpose);
    lastEmailSentAt.value = Date.now();
    notice.value = "验证码已发送";
  }, "验证码发送失败");
}

function handleSubmitEmailRegister(payload: { email: string; password: string; code: string }) {
  void runAuthAction(
    async () => {
      session.applyLoginResult(
        await registerWithEmail(payload.email, payload.password, payload.code),
      );
    },
    "邮箱注册失败",
    true,
  );
}

function handleSubmitEmailLogin(payload: { email: string; password: string }) {
  void runAuthAction(
    async () => {
      session.applyLoginResult(await loginWithEmail(payload.email, payload.password));
    },
    "邮箱登录失败",
    true,
  );
}

function handleSubmitEmailReset(payload: { email: string; code: string; newPassword: string }) {
  void runAuthAction(async () => {
    await resetPassword(payload.email, payload.code, payload.newPassword);
    notice.value = "密码已重置，请重新登录";
    loginSheetRef.value?.clearResetPasswordFields();
  }, "密码重置失败");
}

interface DevLoginApiResponse {
  token: string;
  user: {
    id: number;
    nickname: string;
    avatar_url: string | null;
    real_name: string | null;
    phone_number: string | null;
    status: string;
  };
}

function handleSubmitDevLogin(payload: { identifier: string }) {
  if (!payload.identifier) {
    formError.value = "请输入开发登录标识";
    return;
  }
  void runAuthAction(
    async () => {
      const data = await requestApi<DevLoginApiResponse>({
        url: "/auth/dev/login",
        method: "POST",
        data: { identifier: payload.identifier },
      });
      const credentials: AuthCredentials = {
        accessToken: data.token,
        refreshToken: "",
        expiresAt: Date.now() + 7 * 24 * 60 * 60 * 1000,
        user: {
          id: data.user.id,
          nickname: data.user.nickname,
          avatar_url: data.user.avatar_url,
          real_name: data.user.real_name,
          phone_number: data.user.phone_number,
          email: null,
          status: data.user.status === "frozen" ? "frozen" : "active",
          provider: "wechat",
          membership: null,
        },
      };
      session.applyCredentials(credentials);
    },
    "开发登录失败（请确认后端开启 DEV_LOGIN_ENABLED=true）",
    true,
  );
}

async function handleCloudIconTap() {
  if (cloudBadge.value.iconAction === "openSettings") {
    navigateToUserSettings();
    return;
  }
  if (cloudBadge.value.iconAction === "sync") {
    await sync.sync();
    syncWorkspaceForCurrentUser();
    refreshGuestRecordCount();
    if (sync.status.value === "idle") {
      uni.showToast({ title: "云端同步完成", icon: "success" });
    } else if (sync.status.value === "conflict") {
      uni.showToast({ title: "检测到冲突，请前往设置处理", icon: "none" });
    }
  }
}

function handleTogglePrivacy(checked: boolean) {
  preferences.setHideAmounts(checked);
}

onShow(() => {
  session.ensureSessionReady();
  syncWorkspaceForCurrentUser();
  refreshGuestRecordCount();
  void miniReview.ensureMiniReviewReady();
  void appConfig.refresh();
  void loadCapabilities();
});
</script>

<template>
  <page-meta :page-style="pageLockStyle" />
  <view class="page-container page-body" :style="insets">
    <view class="header-bar">
      <view class="header-copy">
        <text class="header-title">我的</text>
        <text class="header-subtitle">记下每一克，积累每一天</text>
      </view>
      <view class="settings-icon-btn" hover-class="row-hover" @tap="navigateToUserSettings()">
        <GoldIcon name="settings" />
        <view
          v-if="cloudBadge.settingsAttention"
          class="settings-dot"
          :class="{ 'settings-dot-urgent': cloudBadge.settingsAttention.urgent }"
        />
      </view>
    </view>

    <view class="stretch-wrap">
      <ProfileHeroCard
        :user="currentUser"
        :summary="profileSummary"
        :cloud-badge="cloudBadge"
        :hide-amounts="preferences.hideAmounts.value"
        @open-login="openLoginModal"
        @tap-cloud="handleCloudIconTap"
        @open-guest-import="navigateToUserSettings()"
      />
    </view>

    <view class="stretch-wrap">
      <AccountMenuCard
        :show-membership-section="visibility.showMembershipSection"
        :show-free-access-notice="visibility.showFreeAccessNotice"
        :membership-card="membershipCard"
        :hide-amounts="preferences.hideAmounts.value"
        :settings-attention="cloudBadge.settingsAttention"
        @toggle-privacy="handleTogglePrivacy"
        @open-knowledge="navigateToKnowledgeHub()"
        @open-feedback="navigateToFeedbackCenter()"
        @open-settings="navigateToUserSettings()"
      />
    </view>

    <view v-if="isMockEnabled()" class="mock-banner">
      <text class="gold-hint">演示环境 · 数据仅用于预览，请勿填写真实账号信息。</text>
    </view>

    <view class="footer-box">
      <text class="footer-text">记金用于个人记录与回收估算，不提供黄金交易或投资建议。</text>
      <text class="footer-version">{{ versionLabel }}</text>
    </view>

    <LoginSheet
      ref="loginSheetRef"
      :visible="loginModalOpen && !isLoggedIn"
      :capabilities="capabilities"
      :loading-capabilities="loadingCapabilities"
      :busy="authBusy"
      :form-error="formError"
      :notice="notice"
      :last-phone-sent-at="lastPhoneSentAt"
      :last-email-sent-at="lastEmailSentAt"
      :show-dev-login="!isMockEnabled()"
      @close="closeLoginModal"
      @clear-feedback="clearFeedback"
      @submit-wechat="handleSubmitWechat"
      @send-phone-code="handleSendPhoneCode"
      @submit-phone="handleSubmitPhone"
      @send-email-code="handleSendEmailCode"
      @submit-email-register="handleSubmitEmailRegister"
      @submit-email-login="handleSubmitEmailLogin"
      @submit-email-reset="handleSubmitEmailReset"
      @submit-dev-login="handleSubmitDevLogin"
    />

    <GoldTabBar active="account" add-enabled />
  </view>
</template>

<style scoped>
.header-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--gold-space-16);
  margin-bottom: var(--gold-space-24);
}
.header-copy {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-6);
}
.header-title {
  font-size: var(--gold-font-44);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-text-primary);
  line-height: var(--gold-leading-tight);
}
.header-subtitle {
  font-size: var(--gold-font-26);
  color: var(--gold-color-text-secondary);
}
.settings-icon-btn {
  color: var(--gold-color-text-secondary);
  font-size: var(--gold-font-40);
  position: relative;
  width: 80rpx;
  height: 80rpx;
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-surface);
  border: var(--gold-border-width) solid var(--gold-color-accent-border);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.row-hover { opacity: 0.78; }
.settings-glyph {
  font-size: var(--gold-font-34);
  color: var(--gold-color-accent-soft);
  line-height: var(--gold-leading-none);
}
.settings-dot {
  position: absolute;
  top: 8rpx;
  right: 8rpx;
  width: 16rpx;
  height: 16rpx;
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-accent);
}
.settings-dot-urgent { background: var(--gold-color-danger); }
.stretch-wrap {
  display: flex;
  flex-direction: column;
  align-items: stretch;
}
.mock-banner {
  background: var(--gold-component-card-bg);
  border: var(--gold-component-card-border);
  border-radius: var(--gold-component-card-radius);
  padding: var(--gold-space-20) var(--gold-space-24);
  margin-bottom: var(--gold-space-card-gap);
}
.footer-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--gold-space-8);
  padding: var(--gold-space-12) var(--gold-space-16);
}
.footer-text,
.footer-version {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-faint);
  text-align: center;
  line-height: var(--gold-leading-relaxed);
}
</style>
