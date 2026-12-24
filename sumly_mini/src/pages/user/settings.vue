<script setup lang="ts">
/**
 * 账户与系统设置子页：
 * - 云同步管理与冲突解决（复用 SyncStatus.vue）；
 * - 默认行情口径切换（国内 Au99.99 / 国际伦敦金）；
 * - 清除行情缓存；
 * - 审核态白名单控制区（仅白名单用户可见，联动 mini-review 状态）；
 * - 退出登录 & 永久注销账户（含代际保护与页面层 uni.showModal 确认）。
 */
import { computed, ref } from "vue";
import { onShow } from "@dcloudio/uni-app";
import { deleteAccount } from "@/api/auth";
import {
  MINI_REVIEW_PROJECT_CODE,
  canControlMiniReview,
  putMiniReviewReviewStatus,
} from "@/api/miniReview";
import { useMiniReviewStatus } from "@/composables/useMiniReviewStatus";
import {
  MINI_PROGRAM_VERSION,
  MINI_PROGRAM_VERSION_CODE,
} from "@/config/generatedMiniProgramVersion";
import { useAppConfigStore } from "@/stores/appConfig";
import { useHoldingsStore } from "@/stores/holdings";
import { useHoldingsSync } from "@/stores/holdingsSync";
import { useMarketStore } from "@/stores/market";
import type { MarketBasis } from "@/types/market";
import { extractApiErrorMessage } from "@/utils/apiError";
import { useHoldingStorage } from "@/utils/holdingStorage";
import { getSession } from "@/utils/sessionBridge";
import AccountActions from "./components/AccountActions.vue";
import SyncStatus from "./components/SyncStatus.vue";
import { formatMiniAppVersion } from "./helpers";

const session = getSession();
const holdings = useHoldingsStore();
const sync = useHoldingsSync();
const market = useMarketStore();
const miniReview = useMiniReviewStatus();
const appConfig = useAppConfigStore();
const holdingStorage = useHoldingStorage();

const accountBusy = ref(false);
const switchingBasis = ref(false);
const cacheNotice = ref("");
const guestRecordCount = ref(0);

const reviewControlAllowed = ref(false);
const reviewToggleBusy = ref(false);
const reviewControlError = ref("");

const currentUser = session.currentUser;
const isLoggedIn = computed(() => currentUser.value !== null);
const currentBasis = computed(() => market.basis.value);
const fullVersionText = computed(() =>
  formatMiniAppVersion(MINI_PROGRAM_VERSION, MINI_PROGRAM_VERSION_CODE, true),
);

const rawReviewIsReviewing = computed(() => Boolean(miniReview.status.value?.is_reviewing));
const rawReviewStatusText = computed(
  () =>
    miniReview.status.value?.status_text ||
    (rawReviewIsReviewing.value ? "正在审核" : "审核通过"),
);

function syncWorkspaceForCurrentUser() {
  const userID = session.currentUser.value?.id;
  holdings.openWorkspace(userID === undefined ? "guest" : `user:${userID}`);
}

function refreshGuestRecordCount() {
  if (!isLoggedIn.value) {
    guestRecordCount.value = 0;
    return;
  }
  const guest = holdingStorage.load("guest");
  const existing = new Set(
    holdings.document.value.records.map((record) => record.id.toLowerCase()),
  );
  guestRecordCount.value = guest.document.records.filter(
    (record) => !existing.has(record.id.toLowerCase()),
  ).length;
}

function handleSyncUpdated() {
  syncWorkspaceForCurrentUser();
  refreshGuestRecordCount();
}

async function handleSwitchBasis(next: MarketBasis) {
  if (switchingBasis.value || currentBasis.value === next) return;
  switchingBasis.value = true;
  try {
    const ok = await market.switchBasis(next);
    if (ok) {
      uni.showToast({
        title: next === "domestic" ? "已切换为国内 Au99.99" : "已切换为国际伦敦金",
        icon: "none",
      });
    } else {
      uni.showToast({
        title: market.error.value || "口径切换失败，已保留原口径",
        icon: "none",
      });
    }
  } finally {
    switchingBasis.value = false;
  }
}

function handleClearMarketCache() {
  market.clearCache();
  cacheNotice.value = "行情缓存已清除，下次查看行情时自动重新拉取。";
  uni.showToast({ title: "行情缓存已清除", icon: "none" });
}

async function checkReviewControlPermission() {
  reviewControlError.value = "";
  if (!isLoggedIn.value) {
    reviewControlAllowed.value = false;
    return;
  }
  const capture = session.captureSession();
  try {
    const result = await session.performAuthorized((token) => canControlMiniReview(token));
    if (!session.isCurrentSession(capture)) return;
    reviewControlAllowed.value = Boolean(result?.allowed);
  } catch {
    if (!session.isCurrentSession(capture)) return;
    reviewControlAllowed.value = false;
  }
}

async function handleToggleMiniReview(nextReviewing: boolean) {
  if (reviewToggleBusy.value || !reviewControlAllowed.value) return;
  const capture = session.captureSession();
  reviewToggleBusy.value = true;
  reviewControlError.value = "";
  try {
    const updated = await session.performAuthorized((token) =>
      putMiniReviewReviewStatus(
        MINI_REVIEW_PROJECT_CODE,
        MINI_PROGRAM_VERSION,
        nextReviewing,
        token,
      ),
    );
    if (!session.isCurrentSession(capture)) return;
    miniReview.setMiniReviewStatus(updated);
    void appConfig.refresh({ force: true });
    uni.showToast({
      title: updated.is_reviewing ? "已切换为审核中" : "已切换为已过审",
      icon: "success",
    });
  } catch (error) {
    if (!session.isCurrentSession(capture)) return;
    reviewControlError.value = extractApiErrorMessage(error, "切换审核状态失败");
    uni.showToast({ title: reviewControlError.value, icon: "none" });
  } finally {
    reviewToggleBusy.value = false;
  }
}

function handleLogoutRequest() {
  if (accountBusy.value || !isLoggedIn.value) return;
  uni.showModal({
    title: "退出当前账户？",
    content: "未同步更改仍保留在本机账户缓存，退出后将显示游客工作区。",
    confirmText: "退出登录",
    confirmColor: "#f2c512",
    success: async (res) => {
      if (!res.confirm) return;
      accountBusy.value = true;
      try {
        await session.logout();
        reviewControlAllowed.value = false;
        syncWorkspaceForCurrentUser();
        refreshGuestRecordCount();
        void miniReview.refreshForIdentityChange();
        uni.showToast({ title: "已退出登录", icon: "none" });
      } finally {
        accountBusy.value = false;
      }
    },
  });
}

function handleDeleteAccountRequest() {
  if (accountBusy.value || !session.currentUser.value) return;
  uni.showModal({
    title: "永久注销账户？",
    content: "将永久删除该账户及云端持仓记录且无法恢复，本机账户缓存也会清除，独立游客记录保留。",
    confirmText: "永久注销",
    confirmColor: "#ff5d5d",
    success: async (res) => {
      if (!res.confirm) return;
      const intent = session.beginAccountDeletion();
      accountBusy.value = true;
      try {
        await session.performAuthorized((token) => deleteAccount(token));
        if (!session.isDeletionIntentCurrent(intent)) {
          uni.showToast({ title: "账户已变化，请重新确认", icon: "none" });
          return;
        }
        sync.eraseAccountCache(intent.userID);
        session.clearSession();
        reviewControlAllowed.value = false;
        syncWorkspaceForCurrentUser();
        refreshGuestRecordCount();
        void miniReview.refreshForIdentityChange();
        uni.showToast({ title: "账户已注销", icon: "success" });
      } catch (error) {
        uni.showToast({
          title: extractApiErrorMessage(error, "注销失败，请稍后重试"),
          icon: "none",
        });
      } finally {
        accountBusy.value = false;
      }
    },
  });
}

onShow(() => {
  session.ensureSessionReady();
  syncWorkspaceForCurrentUser();
  refreshGuestRecordCount();
  void miniReview.ensureMiniReviewReady();
  void checkReviewControlPermission();
});
</script>

<template>
  <view class="page-container settings-page">
    <view class="section-block">
      <text class="section-label">云端同步与冲突处理</text>
      <view class="gold-card">
        <view v-if="isLoggedIn" class="sync-wrap">
          <SyncStatus
            :guest-record-count="guestRecordCount"
            @synced="handleSyncUpdated"
            @resolved="handleSyncUpdated"
            @imported="handleSyncUpdated"
          />
        </view>
        <view v-else class="guest-sync-empty">
          <text class="guest-sync-title">当前为本机游客模式</text>
          <text class="gold-hint">
            持仓记录保存在当前设备。返回「我的」页登录后即可开启云端同步并随时导入游客记录。
          </text>
        </view>
      </view>
    </view>

    <view class="section-block">
      <text class="section-label">默认行情口径</text>
      <view class="gold-card">
        <text class="card-sub-desc">选择首页与持仓估值默认使用的实时黄金参考口径。</text>
        <view class="basis-grid">
          <view
            class="basis-option"
            :class="{
              'basis-option-active': currentBasis === 'domestic',
              'is-disabled': switchingBasis,
            }"
            @tap="handleSwitchBasis('domestic')"
          >
            <text
              class="basis-title"
              :class="{ 'basis-title-active': currentBasis === 'domestic' }"
            >
              国内金价
            </text>
            <text
              class="basis-code"
              :class="{ 'basis-code-active': currentBasis === 'domestic' }"
            >
              Au99.99 · 元/克
            </text>
          </view>

          <view
            class="basis-option"
            :class="{
              'basis-option-active': currentBasis === 'international',
              'is-disabled': switchingBasis,
            }"
            @tap="handleSwitchBasis('international')"
          >
            <text
              class="basis-title"
              :class="{ 'basis-title-active': currentBasis === 'international' }"
            >
              国际金价
            </text>
            <text
              class="basis-code"
              :class="{ 'basis-code-active': currentBasis === 'international' }"
            >
              伦敦金 · 折算元/克
            </text>
          </view>
        </view>
      </view>
    </view>

    <view class="section-block">
      <text class="section-label">存储与缓存</text>
      <view class="gold-card">
        <view class="cache-row">
          <view class="cache-copy">
            <text class="cache-title">清除行情缓存</text>
            <text class="cache-desc">仅清理本地历史行情，保留持仓记录与登录状态</text>
          </view>
          <button class="gold-plain-button cache-btn" @tap="handleClearMarketCache">
            清除
          </button>
        </view>
        <text v-if="cacheNotice" class="cache-notice">{{ cacheNotice }}</text>
      </view>
    </view>

    <view v-if="reviewControlAllowed" class="section-block">
      <text class="section-label">审核态控制（白名单）</text>
      <view class="gold-card review-card">
        <view class="gold-field-row">
          <text class="gold-field-label">当前版本</text>
          <text class="gold-field-value">{{ MINI_REVIEW_PROJECT_CODE }} v{{ MINI_PROGRAM_VERSION }}</text>
        </view>
        <view class="gold-field-row">
          <text class="gold-field-label">当前审核状态</text>
          <view
            class="review-pill"
            :class="rawReviewIsReviewing ? 'review-pill-reviewing' : 'review-pill-approved'"
          >
            <text
              class="review-pill-text"
              :class="rawReviewIsReviewing ? 'review-text-reviewing' : 'review-text-approved'"
            >
              {{ rawReviewStatusText }}
            </text>
          </view>
        </view>

        <view class="review-actions">
          <button
            class="gold-plain-button review-btn"
            :class="{
              'review-btn-selected': rawReviewIsReviewing,
              'is-disabled': reviewToggleBusy,
            }"
            :disabled="reviewToggleBusy"
            @tap="handleToggleMiniReview(true)"
          >
            切换为审核中
          </button>
          <button
            class="gold-primary-button review-btn"
            :class="{ 'is-disabled': reviewToggleBusy }"
            :disabled="reviewToggleBusy"
            @tap="handleToggleMiniReview(false)"
          >
            切换为已过审
          </button>
        </view>
        <text v-if="reviewControlError" class="review-error">{{ reviewControlError }}</text>
      </view>
    </view>

    <view v-if="isLoggedIn" class="section-block">
      <text class="section-label">账户安全</text>
      <view class="gold-card">
        <view class="actions-wrap">
          <AccountActions
            :user="currentUser"
            :busy="accountBusy"
            :show-clear-cache="false"
            @logout="handleLogoutRequest"
            @delete-account="handleDeleteAccountRequest"
          />
        </view>
      </view>
    </view>

    <view class="section-block">
      <text class="section-label">关于记金</text>
      <view class="gold-card">
        <view class="gold-field-row">
          <text class="gold-field-label">应用版本</text>
          <text class="gold-field-value">{{ fullVersionText }}</text>
        </view>
        <view v-if="appConfig.shouldShowExternalLinks.value" class="gold-field-row">
          <text class="gold-field-label">支持邮箱</text>
          <text class="gold-field-value">oryjk@qq.com</text>
        </view>
        <view v-if="appConfig.shouldShowExternalLinks.value" class="gold-field-row">
          <text class="gold-field-label">备案信息</text>
          <text class="gold-field-value">蜀ICP备2020035100号-3A</text>
        </view>
        <text class="gold-hint">记金用于个人记录与回收估算，不提供黄金交易或投资建议。</text>
      </view>
    </view>
  </view>
</template>

<style scoped>
.settings-page {
  padding-bottom: calc(var(--gold-space-48) + env(safe-area-inset-bottom, 0px));
}

.section-block {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-12);
}

.section-label {
  font-size: var(--gold-font-26);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-text-secondary);
  padding-left: var(--gold-space-8);
}

.sync-wrap,
.actions-wrap {
  display: flex;
  flex-direction: column;
  align-items: stretch;
}

.guest-sync-empty {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-8);
}

.guest-sync-title {
  font-size: var(--gold-font-28);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-text-primary);
}

.card-sub-desc {
  display: block;
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-muted);
  margin-bottom: var(--gold-space-20);
}

.basis-grid {
  display: flex;
  gap: var(--gold-space-16);
}

.basis-option {
  flex: 1;
  padding: var(--gold-space-20);
  border-radius: var(--gold-radius-sm);
  background: var(--gold-color-bg);
  border: var(--gold-border-card);
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-8);
}

.basis-option-active {
  background: var(--gold-color-accent-bg);
  border-color: var(--gold-color-accent);
}

.basis-title {
  font-size: var(--gold-font-28);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-text-primary);
}

.basis-title-active {
  color: var(--gold-color-accent);
}

.basis-code {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-muted);
}

.basis-code-active {
  color: var(--gold-color-accent-soft);
}

.cache-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--gold-space-16);
}

.cache-copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-6);
}

.cache-title {
  font-size: var(--gold-font-28);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-text-primary);
}

.cache-desc {
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-muted);
}

.cache-btn {
  padding: var(--gold-space-12) var(--gold-space-28);
  font-size: var(--gold-font-26);
  color: var(--gold-color-accent-soft);
  border-color: var(--gold-color-accent-border);
  flex-shrink: 0;
}

.cache-notice {
  display: block;
  margin-top: var(--gold-space-16);
  font-size: var(--gold-font-24);
  color: var(--gold-color-accent-soft);
}

.review-card {
  border-color: var(--gold-color-accent-border);
}

.review-pill {
  padding: var(--gold-space-6) var(--gold-space-16);
  border-radius: var(--gold-radius-round);
  border: var(--gold-border-card);
}

.review-pill-reviewing {
  background: var(--gold-color-warm-bg);
  border-color: var(--gold-color-temp-warm);
}

.review-pill-approved {
  background: var(--gold-color-down-bg);
  border-color: var(--gold-color-success);
}

.review-pill-text {
  font-size: var(--gold-font-22);
  font-weight: var(--gold-weight-bold);
}

.review-text-reviewing {
  color: var(--gold-color-temp-warm);
}

.review-text-approved {
  color: var(--gold-color-success);
}

.review-actions {
  display: flex;
  gap: var(--gold-space-16);
  margin-top: var(--gold-space-20);
}

.review-btn {
  flex: 1;
  padding: var(--gold-space-18) 0;
  font-size: var(--gold-font-26);
}

.review-btn-selected {
  border-color: var(--gold-color-temp-warm);
  color: var(--gold-color-temp-warm);
}

.review-error {
  display: block;
  margin-top: var(--gold-space-12);
  font-size: var(--gold-font-22);
  color: var(--gold-color-danger);
}

.is-disabled {
  opacity: 0.45;
}
</style>
