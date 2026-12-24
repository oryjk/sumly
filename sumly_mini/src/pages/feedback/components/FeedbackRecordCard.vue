<script setup lang="ts">
/**
 * 单条历史反馈记录卡片展示组件（分类、状态标签、截图缩略图、预留联系与开发者回复）。
 */
import { computed } from "vue";
import type { FeedbackItem } from "@/types/feedback";
import {
  FEEDBACK_MAX_ATTACHMENTS,
  formatFeedbackTime,
  getFeedbackCategoryLabel,
  getFeedbackStatusMeta,
  resolveAttachmentImageUrl,
} from "@/utils/feedback";

const props = defineProps<{
  item: FeedbackItem;
}>();

const emit = defineEmits<{
  (e: "preview-image", payload: { urls: string[]; current: string }): void;
}>();

const categoryLabel = computed(() => getFeedbackCategoryLabel(props.item.category));
const statusMeta = computed(() => getFeedbackStatusMeta(props.item.status));
const createdText = computed(() => formatFeedbackTime(props.item.created_at));
const repliedText = computed(() => formatFeedbackTime(props.item.replied_at));
const trimmedContact = computed(() => (props.item.contact ?? "").trim());
const trimmedReply = computed(() => (props.item.admin_reply ?? "").trim());

const resolvedAttachments = computed(() =>
  (props.item.attachments ?? [])
    .slice(0, FEEDBACK_MAX_ATTACHMENTS)
    .map((attachment) => ({
      key: attachment.object_key || attachment.url,
      url: resolveAttachmentImageUrl(attachment.url),
    }))
    .filter((entry) => Boolean(entry.url)),
);

function handleTapAttachment(url: string) {
  const urls = resolvedAttachments.value.map((entry) => entry.url);
  if (urls.length === 0) return;
  emit("preview-image", { urls, current: url });
}
</script>

<template>
  <view class="record-card">
    <view class="record-header">
      <view class="record-badges">
        <view class="category-pill">
          <text class="category-pill-text">{{ categoryLabel }}</text>
        </view>
        <view class="status-pill" :class="`status-pill-${statusMeta.tone}`">
          <text class="status-pill-text" :class="`status-text-${statusMeta.tone}`">
            {{ statusMeta.label }}
          </text>
        </view>
      </view>
      <text v-if="createdText" class="record-time">{{ createdText }}</text>
    </view>

    <text class="record-content">{{ props.item.content }}</text>

    <view v-if="resolvedAttachments.length > 0" class="attachment-strip">
      <view
        v-for="entry in resolvedAttachments"
        :key="entry.key"
        class="thumb-box"
        hover-class="thumb-hover"
        @tap="handleTapAttachment(entry.url)"
      >
        <image class="thumb-img" :src="entry.url" mode="aspectFill" />
      </view>
    </view>

    <text v-if="trimmedContact" class="record-contact">预留联系：{{ trimmedContact }}</text>

    <view v-if="trimmedReply" class="reply-card">
      <view class="reply-header">
        <text class="reply-title">✦ 开发者回复</text>
        <text v-if="repliedText" class="reply-time">{{ repliedText }}</text>
      </view>
      <text class="reply-body">{{ trimmedReply }}</text>
    </view>
  </view>
</template>

<style scoped>
.record-card {
  background: var(--gold-component-card-bg);
  border: var(--gold-component-card-border);
  border-radius: var(--gold-component-card-radius);
  padding: var(--gold-space-28);
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-18);
}

.record-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--gold-space-12);
}

.record-badges {
  display: flex;
  align-items: center;
  gap: var(--gold-space-10);
  flex-wrap: wrap;
}

.category-pill {
  padding: var(--gold-space-6) var(--gold-space-16);
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-accent-bg);
  border: var(--gold-border-width) solid var(--gold-color-accent-border);
}

.category-pill-text {
  font-size: var(--gold-font-22);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-accent-soft);
}

.status-pill {
  padding: var(--gold-space-6) var(--gold-space-16);
  border-radius: var(--gold-radius-round);
  border: var(--gold-border-card);
}

.status-pill-pending {
  background: var(--gold-color-accent-bg);
  border-color: var(--gold-color-accent-border);
}

.status-pill-progress {
  background: var(--gold-color-freezing-bg);
  border-color: var(--gold-color-temp-freezing);
}

.status-pill-resolved {
  background: var(--gold-color-down-bg);
  border-color: var(--gold-color-success);
}

.status-pill-archived {
  background: var(--gold-color-surface-elevated);
}

.status-pill-text {
  font-size: var(--gold-font-22);
  font-weight: var(--gold-weight-semibold);
}

.status-text-pending {
  color: var(--gold-color-accent-soft);
}

.status-text-progress {
  color: var(--gold-color-temp-freezing);
}

.status-text-resolved {
  color: var(--gold-color-success);
}

.status-text-archived {
  color: var(--gold-color-text-muted);
}

.record-time {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-faint);
  flex-shrink: 0;
}

.record-content {
  font-size: var(--gold-font-28);
  color: var(--gold-color-text-primary);
  line-height: var(--gold-leading-loose);
}

.attachment-strip {
  display: flex;
  flex-wrap: wrap;
  gap: var(--gold-space-14);
}

.thumb-box {
  width: 140rpx;
  height: 140rpx;
  border-radius: var(--gold-radius-xs);
  overflow: hidden;
  border: var(--gold-border-card);
  background: var(--gold-color-bg);
}

.thumb-hover {
  opacity: 0.8;
}

.thumb-img {
  width: 100%;
  height: 100%;
}

.record-contact {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-faint);
}

.reply-card {
  padding: var(--gold-space-20);
  border-radius: var(--gold-radius-sm);
  background: var(--gold-color-bg);
  border: var(--gold-border-width) solid var(--gold-color-accent-border);
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-10);
}

.reply-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--gold-space-12);
}

.reply-title {
  font-size: var(--gold-font-24);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-accent-soft);
}

.reply-time {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-faint);
}

.reply-body {
  font-size: var(--gold-font-26);
  color: var(--gold-color-text-primary);
  line-height: var(--gold-leading-relaxed);
}
</style>
