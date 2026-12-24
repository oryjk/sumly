<script setup lang="ts">
/**
 * 黄金课堂列表文章卡片（对齐 iOS `GoldKnowledgeArticleRow`）。
 */
import { computed } from "vue";
import type { KnowledgeArticle } from "@/types/knowledge";
import { knowledgeCategoryLabel } from "@/utils/knowledge/catalog";
import { knowledgeCategoryGlyph } from "../helpers";

const props = defineProps<{
  article: KnowledgeArticle;
}>();

const emit = defineEmits<{
  (e: "select", article: KnowledgeArticle): void;
}>();

const categoryLabel = computed(() => knowledgeCategoryLabel(props.article.category));
const categoryGlyph = computed(() => knowledgeCategoryGlyph(props.article.category));

function handleSelect(): void {
  emit("select", props.article);
}
</script>

<template>
  <view class="article-card" hover-class="article-card--hover" @tap="handleSelect">
    <view class="article-icon">
      <text class="article-icon-text">{{ categoryGlyph }}</text>
    </view>

    <view class="article-main">
      <view class="article-head">
        <text class="article-title">{{ article.title }}</text>
        <text class="article-chevron">›</text>
      </view>

      <text v-if="article.subtitle" class="article-subtitle">{{ article.subtitle }}</text>

      <view class="article-meta">
        <text class="article-category">{{ categoryLabel }}</text>
        <text v-if="article.example_badge" class="article-badge">{{ article.example_badge }}</text>
      </view>
    </view>
  </view>
</template>

<style scoped>
.article-card {
  display: flex;
  flex-direction: row;
  align-items: flex-start;
  gap: var(--gold-space-24);
  background: var(--gold-component-card-bg);
  border: var(--gold-component-card-border);
  border-radius: var(--gold-component-card-radius);
  padding: var(--gold-space-28);
}

.article-card--hover {
  opacity: 0.84;
}

.article-icon {
  flex-shrink: 0;
  width: 72rpx;
  height: 72rpx;
  border-radius: var(--gold-radius-sm);
  background: var(--gold-color-accent-bg);
  border: var(--gold-border-width) solid var(--gold-color-accent-border);
  display: flex;
  align-items: center;
  justify-content: center;
}

.article-icon-text {
  font-size: var(--gold-font-30);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-accent);
}

.article-main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-12);
}

.article-head {
  display: flex;
  flex-direction: row;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--gold-space-12);
}

.article-title {
  flex: 1;
  min-width: 0;
  font-size: var(--gold-font-32);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-text-primary);
  line-height: var(--gold-leading-snug);
}

.article-chevron {
  flex-shrink: 0;
  font-size: var(--gold-font-34);
  color: var(--gold-color-text-faint);
  line-height: var(--gold-leading-none);
}

.article-subtitle {
  font-size: var(--gold-font-26);
  color: var(--gold-color-text-muted);
  line-height: var(--gold-leading-relaxed);
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.article-meta {
  display: flex;
  flex-direction: row;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--gold-space-16);
}

.article-category {
  font-size: var(--gold-font-22);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-accent-soft);
  background: var(--gold-color-accent-bg);
  border-radius: var(--gold-radius-round);
  padding: var(--gold-space-6) var(--gold-space-16);
}

.article-badge {
  font-size: var(--gold-font-22);
  font-weight: var(--gold-weight-medium);
  font-variant-numeric: tabular-nums;
  color: var(--gold-color-text-muted);
}
</style>
