<script setup lang="ts">
/**
 * 黄金课堂详情分包页（对齐 iOS 1.0.11 `GoldKnowledgeArticleDetailView`）。
 * 按 `id` 展示完整 Markdown 科普内容，支持可选 `band` 参数高亮命中档位。
 */
import { computed, ref, watch } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import { useKnowledgeStore } from "@/stores/knowledge";
import { navigateToKnowledgeHub } from "@/stores/navigation";
import KnowledgeArticleBody from "./components/KnowledgeArticleBody.vue";
import { decodeRouteParam } from "./helpers";

const store = useKnowledgeStore();

const articleId = ref("");
const currentBandId = ref<string | null>(null);
const dynamicExample = ref<string | null>(null);

const article = computed(() => (articleId.value ? store.articleById(articleId.value) : null));

watch(
  article,
  (next) => {
    if (!next) return;
    if (typeof uni !== "undefined" && typeof uni.setNavigationBarTitle === "function") {
      uni.setNavigationBarTitle({ title: next.title });
    }
  },
  { immediate: true },
);

function handleOpenHub(): void {
  navigateToKnowledgeHub();
}

onLoad((options) => {
  articleId.value = decodeRouteParam(options?.id);
  const band = decodeRouteParam(options?.band);
  currentBandId.value = band || null;
  const example = decodeRouteParam(options?.example);
  dynamicExample.value = example || null;
  void store.refreshIfNeeded();
});
</script>

<template>
  <view class="page-container detail-page">
    <view v-if="!article" class="empty-card">
      <text class="empty-title">未找到该知识词条</text>
      <text class="empty-subtitle">可前往黄金课堂搜索或浏览全部黄金指标科普内容</text>
      <view class="empty-btn" hover-class="empty-btn--hover" @tap="handleOpenHub">
        <text class="empty-btn-text">前往黄金课堂</text>
      </view>
    </view>

    <template v-else>
      <KnowledgeArticleBody
        :article="article"
        :dynamic-example="dynamicExample"
        :current-band-id="currentBandId"
      />

      <view class="hub-footer-card" hover-class="hub-footer-card--hover" @tap="handleOpenHub">
        <view class="hub-footer-copy">
          <text class="hub-footer-title">浏览全部黄金课堂词条</text>
          <text class="hub-footer-subtitle">按行情基础、技术指标、宏观利率与记账分类查找</text>
        </view>
        <text class="hub-footer-arrow">›</text>
      </view>
    </template>
  </view>
</template>

<style scoped>
.detail-page {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-24);
  padding-bottom: calc(var(--gold-space-64) + env(safe-area-inset-bottom, 0px));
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

.empty-title {
  font-size: var(--gold-font-32);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-text-primary);
}

.empty-subtitle {
  font-size: var(--gold-font-26);
  color: var(--gold-color-text-muted);
  line-height: var(--gold-leading-relaxed);
}

.empty-btn {
  margin-top: var(--gold-space-10);
  padding: var(--gold-space-16) var(--gold-space-40);
  border-radius: var(--gold-component-btn-radius);
  background: var(--gold-component-btn-primary-bg);
}

.empty-btn--hover {
  opacity: 0.85;
}

.empty-btn-text {
  font-size: var(--gold-font-28);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-component-btn-primary-text);
}

.hub-footer-card {
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  gap: var(--gold-space-16);
  background: var(--gold-component-card-bg);
  border: var(--gold-border-width) solid var(--gold-color-accent-border);
  border-radius: var(--gold-component-card-radius);
  padding: var(--gold-space-24) var(--gold-space-28);
}

.hub-footer-card--hover {
  opacity: 0.82;
}

.hub-footer-copy {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-6);
}

.hub-footer-title {
  font-size: var(--gold-font-28);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-text-primary);
}

.hub-footer-subtitle {
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-muted);
}

.hub-footer-arrow {
  flex-shrink: 0;
  font-size: var(--gold-font-36);
  color: var(--gold-color-accent-soft);
}
</style>
