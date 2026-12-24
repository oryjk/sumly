<script setup lang="ts">
/**
 * 提交反馈表单展示组件：4 分类选择、正文计数校验、截图附件网格、联系方式与排障摘要。
 * 所有上传与提交接口由 pages/feedback/index.vue 编排。
 */
import { computed } from "vue";
import type { FeedbackAttachment, FeedbackCategory } from "@/types/feedback";
import {
  FEEDBACK_CATEGORIES,
  FEEDBACK_MAX_ATTACHMENTS,
  FEEDBACK_MAX_CONTACT_LENGTH,
  FEEDBACK_MAX_CONTENT_LENGTH,
  getFeedbackCategoryPlaceholder,
  type FeedbackDiagnosticContext,
  type FeedbackValidationResult,
} from "@/utils/feedback";
import FeedbackDiagnosticCard from "./FeedbackDiagnosticCard.vue";

export interface FeedbackDraftAttachment {
  id: string;
  localPath: string;
  status: "uploading" | "uploaded" | "failed";
  uploaded: FeedbackAttachment | null;
  errorMessage: string;
}

const props = defineProps<{
  category: FeedbackCategory;
  content: string;
  contact: string;
  draftAttachments: FeedbackDraftAttachment[];
  diagnosticContext: FeedbackDiagnosticContext;
  validation: FeedbackValidationResult;
  submitting: boolean;
  canSubmit: boolean;
  hasUploading: boolean;
  formError: string;
}>();

const emit = defineEmits<{
  (e: "select-category", value: FeedbackCategory): void;
  (e: "update-content", value: string): void;
  (e: "update-contact", value: string): void;
  (e: "choose-images"): void;
  (e: "preview-draft", draft: FeedbackDraftAttachment): void;
  (e: "remove-draft", id: string): void;
  (e: "retry-draft", id: string): void;
  (e: "submit"): void;
}>();

const contentPlaceholder = computed(() => getFeedbackCategoryPlaceholder(props.category));
const contentLength = computed(() => props.content.trim().length);
const remainingSlots = computed(() =>
  Math.max(0, FEEDBACK_MAX_ATTACHMENTS - props.draftAttachments.length),
);

function onContentInput(event: unknown) {
  emit("update-content", (event as { detail?: { value?: string } })?.detail?.value ?? "");
}

function onContactInput(event: unknown) {
  emit("update-contact", (event as { detail?: { value?: string } })?.detail?.value ?? "");
}
</script>

<template>
  <view class="form-body">
    <view v-if="props.formError" class="error-banner">
      <text class="error-banner-text">{{ props.formError }}</text>
    </view>

    <view class="section-block">
      <text class="section-label">反馈类型</text>
      <view class="category-grid">
        <view
          v-for="item in FEEDBACK_CATEGORIES"
          :key="item.value"
          class="category-tile"
          :class="{ 'category-tile-active': props.category === item.value }"
          @tap="emit('select-category', item.value)"
        >
          <text
            class="category-tile-title"
            :class="{ 'category-tile-title-active': props.category === item.value }"
          >
            {{ item.label }}
          </text>
          <text v-if="props.category === item.value" class="category-check">✓</text>
        </view>
      </view>
    </view>

    <view class="section-block">
      <text class="section-label">详细描述</text>
      <view class="form-card">
        <textarea
          class="content-textarea"
          :value="props.content"
          :placeholder="contentPlaceholder"
          placeholder-class="input-placeholder"
          :maxlength="FEEDBACK_MAX_CONTENT_LENGTH"
          :disabled="props.submitting"
          @input="onContentInput"
        />
        <view class="editor-footer">
          <text class="editor-hint" :class="{ 'editor-hint-ok': props.validation.valid }">
            {{ props.validation.message }}
          </text>
          <text
            class="editor-count"
            :class="{ 'editor-count-limit': contentLength >= FEEDBACK_MAX_CONTENT_LENGTH }"
          >
            {{ contentLength }} / {{ FEEDBACK_MAX_CONTENT_LENGTH }}
          </text>
        </view>
      </view>
    </view>

    <view class="section-block">
      <view class="section-header-row">
        <text class="section-label">截图附件</text>
        <text class="section-optional">选填，最多 {{ FEEDBACK_MAX_ATTACHMENTS }} 张</text>
      </view>
      <view class="form-card">
        <view class="attachments-grid">
          <view v-for="draft in props.draftAttachments" :key="draft.id" class="draft-tile">
            <image
              class="draft-img"
              :src="draft.localPath"
              mode="aspectFill"
              @tap="emit('preview-draft', draft)"
            />
            <view v-if="draft.status === 'uploading'" class="draft-overlay">
              <text class="draft-overlay-text">上传中</text>
            </view>
            <view
              v-else-if="draft.status === 'failed'"
              class="draft-overlay"
              @tap="emit('retry-draft', draft.id)"
            >
              <text class="draft-overlay-error-text">点击重试</text>
            </view>
            <view v-else class="draft-ok-badge">
              <text class="draft-ok-text">✓</text>
            </view>
            <view
              v-if="!props.submitting"
              class="draft-remove"
              @tap.stop="emit('remove-draft', draft.id)"
            >
              <text class="draft-remove-text">×</text>
            </view>
          </view>

          <view
            v-if="remainingSlots > 0"
            class="add-tile"
            hover-class="tile-hover"
            @tap="emit('choose-images')"
          >
            <text class="add-plus">+</text>
            <text class="add-label">添加截图</text>
          </view>
        </view>
        <text class="gold-hint">图片仅用于辅助排查问题，单张不超过 3MB。</text>
      </view>
    </view>

    <view class="section-block">
      <view class="section-header-row">
        <text class="section-label">联系方式</text>
        <text class="section-optional">选填</text>
      </view>
      <view class="form-card">
        <input
          class="contact-input"
          :value="props.contact"
          placeholder="微信号或邮箱，方便一对一回复"
          placeholder-class="input-placeholder"
          :maxlength="FEEDBACK_MAX_CONTACT_LENGTH"
          :disabled="props.submitting"
          @input="onContactInput"
        />
      </view>
    </view>

    <view class="diag-wrap">
      <FeedbackDiagnosticCard :context="props.diagnosticContext" />
    </view>

    <button
      class="gold-primary-button submit-btn"
      :class="{ 'is-disabled': !props.canSubmit }"
      :disabled="!props.canSubmit"
      @tap="emit('submit')"
    >
      {{ props.submitting ? "正在提交反馈…" : props.hasUploading ? "截图上传中…" : "提交反馈" }}
    </button>
  </view>
</template>

<style scoped>
.form-body {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-24);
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
.section-block {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-12);
}
.section-header-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.section-label {
  font-size: var(--gold-font-26);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-text-secondary);
  padding-left: var(--gold-space-8);
}
.section-optional {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-faint);
}
.category-grid {
  display: flex;
  flex-wrap: wrap;
  gap: var(--gold-space-14);
}
.category-tile {
  width: 48%;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--gold-space-20) var(--gold-space-24);
  border-radius: var(--gold-radius-sm);
  background: var(--gold-color-surface);
  border: var(--gold-border-card);
}
.category-tile-active {
  background: var(--gold-color-accent);
  border-color: var(--gold-color-accent-soft);
}
.category-tile-title {
  font-size: var(--gold-font-28);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-text-primary);
}
.category-tile-title-active {
  color: var(--gold-color-on-accent);
  font-weight: var(--gold-weight-bold);
}
.category-check {
  font-size: var(--gold-font-26);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-on-accent);
}
.form-card {
  background: var(--gold-component-card-bg);
  border: var(--gold-component-card-border);
  border-radius: var(--gold-component-card-radius);
  padding: var(--gold-space-24);
}
.content-textarea {
  width: 100%;
  height: 240rpx;
  padding: var(--gold-space-18);
  border-radius: var(--gold-radius-sm);
  background: var(--gold-color-bg);
  border: var(--gold-border-card);
  font-size: var(--gold-font-28);
  color: var(--gold-color-text-primary);
  line-height: var(--gold-leading-relaxed);
}
.input-placeholder {
  color: var(--gold-color-text-faint);
}
.editor-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: var(--gold-space-14);
}
.editor-hint {
  font-size: var(--gold-font-24);
  color: var(--gold-color-accent-soft);
}
.editor-hint-ok { color: var(--gold-color-text-faint); }
.editor-count {
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-secondary);
}
.editor-count-limit { color: var(--gold-color-danger); }
.attachments-grid {
  display: flex;
  flex-wrap: wrap;
  gap: var(--gold-space-16);
}
.draft-tile,
.add-tile {
  position: relative;
  width: 184rpx;
  height: 184rpx;
  border-radius: var(--gold-radius-sm);
  overflow: hidden;
}
.draft-tile {
  border: var(--gold-border-card);
  background: var(--gold-color-bg);
}
.draft-img {
  width: 100%;
  height: 100%;
}
.draft-overlay {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: var(--gold-color-overlay);
  display: flex;
  align-items: center;
  justify-content: center;
}
.draft-overlay-text {
  font-size: var(--gold-font-22);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-accent-soft);
}
.draft-overlay-error-text {
  font-size: var(--gold-font-22);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-danger);
}
.draft-ok-badge {
  position: absolute;
  right: 10rpx;
  bottom: 10rpx;
  width: 34rpx;
  height: 34rpx;
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-success);
  display: flex;
  align-items: center;
  justify-content: center;
}
.draft-ok-text {
  font-size: var(--gold-font-22);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-on-accent);
  line-height: var(--gold-leading-none);
}
.draft-remove {
  position: absolute;
  top: 8rpx;
  right: 8rpx;
  width: 40rpx;
  height: 40rpx;
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-overlay);
  display: flex;
  align-items: center;
  justify-content: center;
}
.draft-remove-text {
  font-size: var(--gold-font-28);
  color: var(--gold-color-text-primary);
  line-height: var(--gold-leading-none);
}
.add-tile {
  background: var(--gold-color-bg);
  border: var(--gold-border-width) dashed var(--gold-color-accent-border);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--gold-space-8);
}
.tile-hover { opacity: 0.78; }
.add-plus {
  font-size: var(--gold-font-44);
  color: var(--gold-color-accent);
  line-height: var(--gold-leading-none);
}
.add-label {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-secondary);
}
.contact-input {
  width: 100%;
  height: var(--gold-component-input-height);
  padding: 0 var(--gold-space-18);
  border-radius: var(--gold-component-input-radius);
  background: var(--gold-color-bg);
  border: var(--gold-border-card);
  font-size: var(--gold-font-28);
  color: var(--gold-color-text-primary);
}
.diag-wrap {
  display: flex;
  flex-direction: column;
  align-items: stretch;
}
.submit-btn { width: 100%; }
.is-disabled { opacity: 0.45; }
</style>
