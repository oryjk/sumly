<script setup lang="ts">
/**
 * 意见反馈中心（普通分包：pages/feedback/index）。
 *
 * - 双段切换：提交反馈 | 我的记录（带条数徽标）；
 * - 页面层负责图片选择/上传、表单提交与历史记录拉取；展示逻辑拆至子组件。
 */
import { computed, ref } from "vue";
import { onShow } from "@dcloudio/uni-app";
import {
  listMyFeedbacks,
  submitFeedback,
  uploadFeedbackAttachment,
} from "@/api/feedback";
import { useMarketStore } from "@/stores/market";
import type {
  FeedbackAttachment,
  FeedbackCategory,
  FeedbackItem,
} from "@/types/feedback";
import { extractApiErrorMessage } from "@/utils/apiError";
import {
  FEEDBACK_MAX_ATTACHMENTS,
  buildDiagnosticContext,
  clampFeedbackContact,
  clampFeedbackContent,
  getOrCreateFeedbackDeviceHash,
  resolveAttachmentImageUrl,
  validateFeedbackForm,
} from "@/utils/feedback";
import { getSession } from "@/utils/sessionBridge";
import FeedbackRecordCard from "./components/FeedbackRecordCard.vue";
import FeedbackSubmitForm, {
  type FeedbackDraftAttachment,
} from "./components/FeedbackSubmitForm.vue";

type FeedbackTab = "submit" | "history";

const session = getSession();
const market = useMarketStore();

const activeTab = ref<FeedbackTab>("submit");
const category = ref<FeedbackCategory>("suggestion");
const content = ref("");
const contact = ref("");
const draftAttachments = ref<FeedbackDraftAttachment[]>([]);
const submitting = ref(false);
const formError = ref("");
const successBanner = ref("");

const historyItems = ref<FeedbackItem[]>([]);
const historyLoading = ref(false);
const historyLoaded = ref(false);
const historyError = ref("");

let attachmentSeq = 0;

const deviceHash = computed(() => getOrCreateFeedbackDeviceHash());
const remainingSlots = computed(() =>
  Math.max(0, FEEDBACK_MAX_ATTACHMENTS - draftAttachments.value.length),
);
const hasUploading = computed(() =>
  draftAttachments.value.some((item) => item.status === "uploading"),
);
const hasFailed = computed(() =>
  draftAttachments.value.some((item) => item.status === "failed"),
);
const validation = computed(() =>
  validateFeedbackForm({
    content: content.value,
    contact: contact.value,
    attachmentCount: draftAttachments.value.length,
  }),
);
const canSubmit = computed(
  () => validation.value.valid && !submitting.value && !hasUploading.value && !hasFailed.value,
);
const diagnosticContext = computed(() =>
  buildDiagnosticContext({
    marketBasis: market.basis.value,
    cloudSyncEnabled: session.isLoggedIn.value,
  }),
);

function selectTab(tab: FeedbackTab) {
  activeTab.value = tab;
  if (tab === "history" && !historyLoaded.value) {
    void loadHistory();
  }
}

function handleSelectCategory(next: FeedbackCategory) {
  if (submitting.value) return;
  category.value = next;
  formError.value = "";
}

function handleUpdateContent(raw: string) {
  content.value = clampFeedbackContent(raw);
  formError.value = "";
}

function handleUpdateContact(raw: string) {
  contact.value = clampFeedbackContact(raw);
  formError.value = "";
}

async function uploadSingleDraft(draftId: string) {
  const target = draftAttachments.value.find((item) => item.id === draftId);
  if (!target) return;
  target.status = "uploading";
  target.errorMessage = "";
  try {
    const uploaded = session.isLoggedIn.value
      ? await session.performAuthorized((token) =>
          uploadFeedbackAttachment(target.localPath, { token, deviceHash: deviceHash.value }),
        )
      : await uploadFeedbackAttachment(target.localPath, { deviceHash: deviceHash.value });
    const current = draftAttachments.value.find((item) => item.id === draftId);
    if (!current) return;
    current.status = "uploaded";
    current.uploaded = { object_key: uploaded.object_key, url: uploaded.url };
  } catch (error) {
    const current = draftAttachments.value.find((item) => item.id === draftId);
    if (!current) return;
    current.status = "failed";
    current.errorMessage = extractApiErrorMessage(error, "上传失败");
  }
}

function handleChooseImages() {
  if (submitting.value || remainingSlots.value <= 0) return;
  formError.value = "";
  uni.chooseImage({
    count: remainingSlots.value,
    sizeType: ["compressed"],
    sourceType: ["album", "camera"],
    success: (res) => {
      const paths = Array.isArray(res.tempFilePaths)
        ? res.tempFilePaths
        : typeof res.tempFilePaths === "string"
          ? [res.tempFilePaths]
          : [];
      for (const filePath of paths.slice(0, remainingSlots.value)) {
        attachmentSeq += 1;
        const id = `att-${Date.now()}-${attachmentSeq}`;
        draftAttachments.value.push({
          id,
          localPath: filePath,
          status: "uploading",
          uploaded: null,
          errorMessage: "",
        });
        void uploadSingleDraft(id);
      }
    },
  });
}

function handleRemoveDraft(id: string) {
  if (submitting.value) return;
  draftAttachments.value = draftAttachments.value.filter((item) => item.id !== id);
}

function handleRetryDraft(id: string) {
  if (submitting.value) return;
  void uploadSingleDraft(id);
}

function handlePreviewDraft(draft: FeedbackDraftAttachment) {
  const urls = draftAttachments.value
    .map((item) =>
      item.uploaded ? resolveAttachmentImageUrl(item.uploaded.url) : item.localPath,
    )
    .filter(Boolean);
  const current = draft.uploaded
    ? resolveAttachmentImageUrl(draft.uploaded.url)
    : draft.localPath;
  if (urls.length) uni.previewImage({ urls, current });
}

function handlePreviewRecordImage(payload: { urls: string[]; current: string }) {
  if (payload.urls.length) {
    uni.previewImage({ urls: payload.urls, current: payload.current });
  }
}

async function loadHistory() {
  if (historyLoading.value) return;
  historyLoading.value = true;
  historyError.value = "";
  try {
    const items = session.isLoggedIn.value
      ? await session.performAuthorized((token) => listMyFeedbacks(deviceHash.value, 20, token))
      : await listMyFeedbacks(deviceHash.value, 20);
    historyItems.value = items;
    historyLoaded.value = true;
  } catch (error) {
    historyError.value = extractApiErrorMessage(error, "反馈记录加载失败，请重试");
  } finally {
    historyLoading.value = false;
  }
}

async function handleSubmit() {
  if (!canSubmit.value) {
    if (hasUploading.value) formError.value = "请等待截图上传完成";
    else if (hasFailed.value) formError.value = "有截图上传失败，请重试或移除后再提交";
    else if (!validation.value.valid) formError.value = validation.value.message;
    return;
  }

  submitting.value = true;
  formError.value = "";
  try {
    const ctx = diagnosticContext.value;
    const attachments: FeedbackAttachment[] = draftAttachments.value
      .map((item) => item.uploaded)
      .filter((item): item is FeedbackAttachment => item !== null);
    const payload = {
      device_hash: deviceHash.value,
      category: category.value,
      content: content.value.trim(),
      contact: contact.value.trim(),
      attachments,
      app_version: ctx.appVersion,
      build_number: ctx.buildNumber,
      ios_version: ctx.runtimeVersion,
      device_model: ctx.deviceModel,
      market_mode: ctx.marketMode,
      cloud_sync_enabled: ctx.cloudSyncEnabled,
    };

    const created = session.isLoggedIn.value
      ? await session.performAuthorized((token) => submitFeedback(payload, token))
      : await submitFeedback(payload);

    content.value = "";
    contact.value = "";
    draftAttachments.value = [];
    historyItems.value = [created, ...historyItems.value.filter((item) => item.id !== created.id)];
    historyLoaded.value = true;
    successBanner.value = "感谢反馈，已收到您的消息。开发者回复后可在此查看。";
    activeTab.value = "history";
    uni.showToast({ title: "提交成功", icon: "success" });
  } catch (error) {
    formError.value = extractApiErrorMessage(error, "提交失败，请稍后重试");
  } finally {
    submitting.value = false;
  }
}

onShow(() => {
  session.ensureSessionReady();
  void loadHistory();
});
</script>

<template>
  <view class="page-container feedback-page">
    <view class="segment-bar">
      <view
        class="segment-item"
        :class="{ 'segment-item-active': activeTab === 'submit' }"
        @tap="selectTab('submit')"
      >
        <text class="segment-text" :class="{ 'segment-text-active': activeTab === 'submit' }">
          提交反馈
        </text>
      </view>
      <view
        class="segment-item"
        :class="{ 'segment-item-active': activeTab === 'history' }"
        @tap="selectTab('history')"
      >
        <text class="segment-text" :class="{ 'segment-text-active': activeTab === 'history' }">
          我的记录
        </text>
        <view
          v-if="historyItems.length > 0"
          class="segment-badge"
          :class="{ 'segment-badge-active': activeTab === 'history' }"
        >
          <text
            class="segment-badge-text"
            :class="{ 'segment-badge-text-active': activeTab === 'history' }"
          >
            {{ historyItems.length }}
          </text>
        </view>
      </view>
    </view>

    <view v-if="activeTab === 'submit'" class="stretch-wrap">
      <FeedbackSubmitForm
        :category="category"
        :content="content"
        :contact="contact"
        :draft-attachments="draftAttachments"
        :diagnostic-context="diagnosticContext"
        :validation="validation"
        :submitting="submitting"
        :can-submit="canSubmit"
        :has-uploading="hasUploading"
        :form-error="formError"
        @select-category="handleSelectCategory"
        @update-content="handleUpdateContent"
        @update-contact="handleUpdateContact"
        @choose-images="handleChooseImages"
        @preview-draft="handlePreviewDraft"
        @remove-draft="handleRemoveDraft"
        @retry-draft="handleRetryDraft"
        @submit="handleSubmit"
      />
    </view>

    <view v-else class="history-tab">
      <view v-if="successBanner" class="success-banner">
        <text class="success-banner-text">{{ successBanner }}</text>
        <text class="banner-close" @tap="successBanner = ''">×</text>
      </view>

      <view class="history-toolbar">
        <text class="section-label">共 {{ historyItems.length }} 条记录</text>
        <text class="refresh-link" @tap="loadHistory">
          {{ historyLoading ? "刷新中…" : "刷新" }}
        </text>
      </view>

      <view v-if="historyError && historyItems.length === 0" class="state-card">
        <text class="state-title">暂时无法加载记录</text>
        <text class="state-sub">{{ historyError }}</text>
        <button class="gold-primary-button state-btn" @tap="loadHistory">重新加载</button>
      </view>

      <view v-else-if="historyLoading && historyItems.length === 0" class="state-card">
        <text class="state-sub">正在加载反馈记录…</text>
      </view>

      <view v-else-if="historyItems.length === 0" class="state-card">
        <text class="state-title">还没有提交过反馈</text>
        <text class="state-sub">无论是新功能想法还是使用中的小问题，都很欢迎随时告诉我们。</text>
        <button class="gold-primary-button state-btn" @tap="selectTab('submit')">去写一条反馈</button>
      </view>

      <view v-else class="history-list">
        <view v-if="historyError" class="error-banner">
          <text class="error-banner-text">{{ historyError }}</text>
        </view>
        <view v-for="item in historyItems" :key="item.id" class="stretch-wrap">
          <FeedbackRecordCard :item="item" @preview-image="handlePreviewRecordImage" />
        </view>
      </view>
    </view>
  </view>
</template>

<style scoped>
.feedback-page {
  padding-bottom: calc(var(--gold-space-48) + env(safe-area-inset-bottom, 0px));
}
.segment-bar {
  display: flex;
  gap: var(--gold-space-10);
  padding: var(--gold-space-8);
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-surface);
  border: var(--gold-border-card);
  margin-bottom: var(--gold-space-24);
}
.segment-item {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--gold-space-10);
  padding: var(--gold-space-16) var(--gold-space-12);
  border-radius: var(--gold-radius-round);
}
.segment-item-active { background: var(--gold-color-accent); }
.segment-text {
  font-size: var(--gold-font-28);
  font-weight: var(--gold-weight-medium);
  color: var(--gold-color-text-secondary);
}
.segment-text-active {
  color: var(--gold-color-on-accent);
  font-weight: var(--gold-weight-bold);
}
.segment-badge {
  padding: var(--gold-space-2) var(--gold-space-12);
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-accent-bg);
}
.segment-badge-active { background: var(--gold-color-on-accent); }
.segment-badge-text {
  font-size: var(--gold-font-22);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-accent-soft);
}
.segment-badge-text-active { color: var(--gold-color-accent); }
.stretch-wrap {
  display: flex;
  flex-direction: column;
  align-items: stretch;
}
.history-tab {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-24);
}
.section-label {
  font-size: var(--gold-font-26);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-text-secondary);
  padding-left: var(--gold-space-8);
}
.error-banner {
  padding: var(--gold-space-18) var(--gold-space-20);
  border-radius: var(--gold-radius-sm);
  background: var(--gold-color-up-bg);
  border: var(--gold-border-width) solid var(--gold-color-danger);
}
.error-banner-text {
  font-size: var(--gold-font-24);
  color: var(--gold-color-danger);
  line-height: var(--gold-leading-relaxed);
}
.success-banner {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--gold-space-12);
  padding: var(--gold-space-18) var(--gold-space-20);
  border-radius: var(--gold-radius-sm);
  background: var(--gold-color-down-bg);
  border: var(--gold-border-width) solid var(--gold-color-success);
}
.success-banner-text {
  flex: 1;
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-primary);
  line-height: var(--gold-leading-relaxed);
}
.banner-close {
  font-size: var(--gold-font-32);
  color: var(--gold-color-text-secondary);
  padding: 0 var(--gold-space-8);
}
.history-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.refresh-link {
  font-size: var(--gold-font-24);
  color: var(--gold-color-accent);
  padding: var(--gold-space-6) var(--gold-space-12);
}
.history-list {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-20);
}
.state-card {
  background: var(--gold-component-card-bg);
  border: var(--gold-component-card-border);
  border-radius: var(--gold-component-card-radius);
  padding: var(--gold-space-48) var(--gold-space-32);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--gold-space-16);
}
.state-title {
  font-size: var(--gold-font-30);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-text-primary);
}
.state-sub {
  font-size: var(--gold-font-26);
  color: var(--gold-color-text-secondary);
  text-align: center;
  line-height: var(--gold-leading-relaxed);
}
.state-btn {
  width: 60%;
  margin-top: var(--gold-space-10);
}
</style>
