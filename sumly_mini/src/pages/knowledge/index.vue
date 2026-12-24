<script setup lang="ts">
/**
 * 黄金课堂主分包页（对齐 iOS 1.0.11 `GoldKnowledgeHubView`）。
 * 支持路由 `q` 参数预填搜索、热搜词快选、分类胶囊筛选与离线兜底秒开。
 */
import { computed, ref } from "vue";
import { onLoad, onShow } from "@dcloudio/uni-app";
import { useKnowledgeStore } from "@/stores/knowledge";
import { navigateToKnowledgeDetail } from "@/stores/navigation";
import type { KnowledgeArticle } from "@/types/knowledge";
import {
  KNOWLEDGE_CATEGORY_OPTIONS,
  KNOWLEDGE_HOT_KEYWORDS,
  filterKnowledgeArticles,
  type KnowledgeCategoryFilter,
} from "@/utils/knowledge/catalog";
import KnowledgeArticleCard from "./components/KnowledgeArticleCard.vue";
import { decodeRouteParam } from "./helpers";

const store = useKnowledgeStore();

const query = ref("");
const selectedCategory = ref<KnowledgeCategoryFilter>("all");

const hasQuery = computed(() => query.value.trim().length > 0);

const filteredArticles = computed<KnowledgeArticle[]>(() =>
  filterKnowledgeArticles(store.articles.value, {
    category: selectedCategory.value,
    query: query.value,
  }),
);

function handleSearchInput(event: unknown): void {
  const detail = (event as { detail?: { value?: string } }).detail;
  query.value = detail?.value ?? "";
}

function handleClearQuery(): void {
  query.value = "";
}

function handleHotKeywordTap(word: string): void {
  query.value = word;
}

function handleSelectCategory(key: KnowledgeCategoryFilter): void {
  if (key === "all") {
    selectedCategory.value = "all";
    return;
  }
  selectedCategory.value = selectedCategory.value === key ? "all" : key;
}

function handleResetFilters(): void {
  query.value = "";
  selectedCategory.value = "all";
}

function handleOpenArticle(article: KnowledgeArticle): void {
  navigateToKnowledgeDetail(article.id);
}

onLoad((options) => {
  const initialQuery = decodeRouteParam(options?.q);
  if (initialQuery) {
    query.value = initialQuery;
  }
  void store.refreshIfNeeded();
});

onShow(() => {
  void store.refreshIfNeeded();
});
</script>

<template>
  <view class="page-container knowledge-page">
    <!-- 搜索框 -->
    <view class="search-box">
      <text class="search-icon">⌕</text>
      <input
        class="search-input"
        type="text"
        :value="query"
        placeholder="搜索指标或关键词，如 CFTC、MACD、沪伦价差…"
        placeholder-class="search-placeholder"
        confirm-type="search"
        @input="handleSearchInput"
      />
      <view
        v-if="hasQuery"
        class="search-clear"
        hover-class="search-clear--hover"
        @tap="handleClearQuery"
      >
        <text class="search-clear-text">×</text>
      </view>
    </view>

    <!-- 热搜词条（搜索为空时展示） -->
    <scroll-view v-if="!hasQuery" scroll-x class="hot-scroll" :show-scrollbar="false">
      <view class="hot-row">
        <text class="hot-label">热搜</text>
        <view
          v-for="word in KNOWLEDGE_HOT_KEYWORDS"
          :key="word"
          class="hot-chip"
          hover-class="hot-chip--hover"
          @tap="handleHotKeywordTap(word)"
        >
          <text class="hot-chip-text">{{ word }}</text>
        </view>
      </view>
    </scroll-view>

    <!-- 分类筛选胶囊 -->
    <scroll-view scroll-x class="category-scroll" :show-scrollbar="false">
      <view class="category-row">
        <view
          v-for="item in KNOWLEDGE_CATEGORY_OPTIONS"
          :key="item.key"
          class="category-chip"
          :class="selectedCategory === item.key ? 'category-chip--active' : ''"
          hover-class="category-chip--hover"
          @tap="handleSelectCategory(item.key)"
        >
          <text
            class="category-chip-text"
            :class="selectedCategory === item.key ? 'category-chip-text--active' : ''"
          >{{ item.label }}</text>
        </view>
      </view>
    </scroll-view>

    <!-- 文章列表 / 空状态 -->
    <view v-if="filteredArticles.length === 0" class="empty-card">
      <text class="empty-icon">◎</text>
      <text class="empty-title">没有找到相关知识文章</text>
      <text class="empty-subtitle">试试搜索 CFTC、MACD、RSI、沪伦价差、实际利率或保本价</text>
      <view class="empty-reset-btn" hover-class="empty-reset-btn--hover" @tap="handleResetFilters">
        <text class="empty-reset-text">清空筛选</text>
      </view>
    </view>

    <view v-else class="article-list">
      <KnowledgeArticleCard
        v-for="article in filteredArticles"
        :key="article.id"
        :article="article"
        @select="handleOpenArticle"
      />
    </view>
  </view>
</template>

<style scoped>
.knowledge-page {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-24);
  padding-bottom: calc(var(--gold-space-48) + env(safe-area-inset-bottom, 0px));
}

.search-box {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: var(--gold-space-16);
  background: var(--gold-component-card-bg);
  border: var(--gold-component-card-border);
  border-radius: var(--gold-radius-sm);
  padding: 0 var(--gold-space-24);
  height: var(--gold-component-input-height);
}

.search-icon {
  flex-shrink: 0;
  font-size: var(--gold-font-34);
  color: var(--gold-color-text-muted);
  line-height: var(--gold-leading-none);
}

.search-input {
  flex: 1;
  min-width: 0;
  height: var(--gold-component-input-height);
  font-size: var(--gold-font-28);
  color: var(--gold-color-text-primary);
}

.search-placeholder {
  color: var(--gold-color-text-faint);
}

.search-clear {
  flex-shrink: 0;
  width: 40rpx;
  height: 40rpx;
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-surface-elevated);
  display: flex;
  align-items: center;
  justify-content: center;
}

.search-clear--hover {
  opacity: 0.7;
}

.search-clear-text {
  font-size: var(--gold-font-28);
  color: var(--gold-color-text-muted);
  line-height: var(--gold-leading-none);
}

.hot-scroll,
.category-scroll {
  width: 100%;
  white-space: nowrap;
}

.hot-row,
.category-row {
  display: inline-flex;
  flex-direction: row;
  align-items: center;
  gap: var(--gold-space-14);
}

.hot-label {
  flex-shrink: 0;
  font-size: var(--gold-font-24);
  font-weight: var(--gold-weight-medium);
  color: var(--gold-color-text-muted);
}

.hot-chip {
  flex-shrink: 0;
  padding: var(--gold-space-10) var(--gold-space-20);
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-accent-bg);
}

.hot-chip--hover {
  opacity: 0.78;
}

.hot-chip-text {
  font-size: var(--gold-font-24);
  font-weight: var(--gold-weight-medium);
  color: var(--gold-color-accent-soft);
}

.category-chip {
  flex-shrink: 0;
  padding: var(--gold-space-12) var(--gold-space-26);
  border-radius: var(--gold-component-capsule-radius);
  background: var(--gold-component-capsule-bg);
  border: var(--gold-component-capsule-border);
}

.category-chip--active {
  background: var(--gold-component-capsule-active-bg);
  border-color: var(--gold-color-accent);
}

.category-chip--hover {
  opacity: 0.84;
}

.category-chip-text {
  font-size: var(--gold-font-26);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-component-capsule-text);
}

.category-chip-text--active {
  color: var(--gold-component-capsule-active-text);
  font-weight: var(--gold-weight-bold);
}

.article-list {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: var(--gold-space-20);
}

.empty-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: var(--gold-space-16);
  background: var(--gold-component-card-bg);
  border: var(--gold-component-card-border);
  border-radius: var(--gold-component-card-radius);
  padding: var(--gold-space-64) var(--gold-space-32);
}

.empty-icon {
  font-size: var(--gold-font-48);
  color: var(--gold-color-text-faint);
}

.empty-title {
  font-size: var(--gold-font-32);
  font-weight: var(--gold-weight-medium);
  color: var(--gold-color-text-secondary);
}

.empty-subtitle {
  font-size: var(--gold-font-26);
  color: var(--gold-color-text-muted);
  line-height: var(--gold-leading-relaxed);
}

.empty-reset-btn {
  margin-top: var(--gold-space-8);
  padding: var(--gold-space-14) var(--gold-space-32);
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-accent-bg);
  border: var(--gold-border-width) solid var(--gold-color-accent-border);
}

.empty-reset-btn--hover {
  opacity: 0.8;
}

.empty-reset-text {
  font-size: var(--gold-font-26);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-accent);
}
</style>
