<script setup lang="ts">
/**
 * 黄金温度计与宏观看板主分包页（普通分包 src/pages/macro/index.vue）。
 * 负责顶部工具条、3 分段 Tab 切换、生命周期按需懒加载与跨页路由编排。
 */
import { computed, ref } from "vue";
import { onLoad, onPullDownRefresh } from "@dcloudio/uni-app";
import type { KnowledgeArticle } from "@/types/knowledge";
import type { MacroDashboardTab, MacroExtendedRange, MacroHistoryRange } from "@/types/macro";
import { useKnowledgeStore } from "@/stores/knowledge";
import { useMacroStore } from "@/stores/macro";
import {
  navigateToKnowledgeDetail,
  navigateToKnowledgeHub,
  navigateToMacroDetail,
} from "@/stores/navigation";
import { MACRO_DASHBOARD_TABS } from "@/utils/macro/presentation";
import GoldKnowledgeSheet from "@/components/GoldKnowledgeSheet/GoldKnowledgeSheet.vue";
import { parseDashboardTab } from "./helpers";
import PanoramaTab from "./components/PanoramaTab.vue";
import TemperatureTab from "./components/TemperatureTab.vue";
import TreasuryTab from "./components/TreasuryTab.vue";

const store = useMacroStore();
const knowledge = useKnowledgeStore();
const activeTab = ref<MacroDashboardTab>("temperature");
const activeKnowledgeId = ref<string | null>(null);

const isRefreshing = computed(() => store.isTabRefreshing(activeTab.value));
const activeKnowledgeArticle = computed<KnowledgeArticle | null>(() =>
  activeKnowledgeId.value ? knowledge.articleById(activeKnowledgeId.value) : null,
);
const activeKnowledgeBandId = computed<string | null>(() => {
  if (activeKnowledgeId.value === "gold-temperature") return store.temperature.value?.level ?? null;
  if (activeKnowledgeId.value === "us-debt-fiscal") return store.treasury.value?.summary.fiscal_level ?? null;
  if (activeKnowledgeId.value === "real-yield-10y") return store.treasury.value?.summary.real_yield_level ?? null;
  if (activeKnowledgeId.value === "cftc-cot") return store.cot.value?.summary?.crowding_level ?? null;
  return null;
});
const pageLockStyle = computed(() => (activeKnowledgeArticle.value ? "overflow: hidden;" : ""));

function selectTab(tab: MacroDashboardTab) {
  if (activeTab.value === tab) return;
  activeTab.value = tab;
  void store.loadTab(tab);
}

async function handleRefresh() {
  await store.refreshTab(activeTab.value);
}

function handleOpenKnowledgeHub() {
  navigateToKnowledgeHub();
}

function handleOpenKnowledgeDetail(articleId: string) {
  const found = knowledge.articleById(articleId);
  if (!found) {
    navigateToKnowledgeDetail(articleId);
    return;
  }
  activeKnowledgeId.value = articleId;
  void knowledge.refreshIfNeeded();
}

function handleCloseKnowledgeSheet() {
  activeKnowledgeId.value = null;
}

function handleOpenKnowledgeFromSheet() {
  activeKnowledgeId.value = null;
  navigateToKnowledgeHub();
}

function handleSelectIndicator(seriesId: string) {
  navigateToMacroDetail(seriesId);
}

function handleTempRange(range: MacroHistoryRange) {
  void store.selectTemperatureRange(range);
}

function handleTreasuryRange(range: MacroExtendedRange) {
  void store.selectTreasuryRange(range);
}

function handleCotRange(range: MacroHistoryRange) {
  void store.selectCotRange(range);
}

onLoad((options) => {
  activeTab.value = parseDashboardTab(options?.tab);
  void store.loadTab(activeTab.value);
});

onPullDownRefresh(() => {
  void store.refreshTab(activeTab.value).finally(() => {
    uni.stopPullDownRefresh();
  });
});
</script>

<template>
  <page-meta :page-style="pageLockStyle" />
  <view class="page-container macro-page">
    <!-- 顶部工具条 -->
    <view class="toolbar-row">
      <view class="toolbar-left">
        <text class="toolbar-title">黄金温度与宏观</text>
      </view>
      <view class="toolbar-actions">
        <view
          class="toolbar-btn"
          hover-class="toolbar-btn-hover"
          @tap="handleOpenKnowledgeHub"
        >
          <text class="toolbar-btn-accent">黄金课堂</text>
        </view>
        <view
          class="toolbar-btn"
          :class="{ 'toolbar-btn-busy': isRefreshing }"
          hover-class="toolbar-btn-hover"
          @tap="handleRefresh"
        >
          <text class="toolbar-btn-text">{{ isRefreshing ? "刷新中…" : "刷新" }}</text>
        </view>
      </view>
    </view>

    <!-- 3 分段胶囊切换 -->
    <view class="segment-bar">
      <view
        v-for="tab in MACRO_DASHBOARD_TABS"
        :key="tab.key"
        class="segment-pill"
        :class="{ 'segment-pill-active': activeTab === tab.key }"
        @tap="selectTab(tab.key)"
      >
        <text class="segment-text">{{ tab.label }}</text>
      </view>
    </view>

    <!-- Tab 1：黄金温度 -->
    <TemperatureTab
      v-if="activeTab === 'temperature'"
      :report="store.temperature.value"
      :loading="store.loadingTemperature.value"
      :error="store.temperatureError.value"
      :history="store.temperatureHistory.value"
      :history-range="store.temperatureRange.value"
      :loading-history="store.loadingHistory.value"
      :history-error="store.historyError.value"
      @retry-temperature="store.loadTemperature(true)"
      @retry-history="store.loadTemperatureHistory(store.temperatureRange.value, true)"
      @select-range="handleTempRange"
      @open-knowledge="handleOpenKnowledgeDetail"
    />

    <!-- Tab 2：美国国债 -->
    <TreasuryTab
      v-else-if="activeTab === 'treasury'"
      :report="store.treasury.value"
      :range="store.treasuryRange.value"
      :loading="store.loadingTreasury.value"
      :error="store.treasuryError.value"
      @retry="store.loadTreasury(store.treasuryRange.value, true)"
      @select-range="handleTreasuryRange"
      @select-indicator="handleSelectIndicator"
      @open-knowledge="handleOpenKnowledgeDetail"
    />

    <!-- Tab 3：宏观全景 -->
    <PanoramaTab
      v-else
      :temperature="store.temperature.value"
      :indicators="store.indicators.value"
      :loading-indicators="store.loadingIndicators.value"
      :indicators-error="store.indicatorsError.value"
      :cot="store.cot.value"
      :cot-range="store.cotRange.value"
      :loading-cot="store.loadingCot.value"
      :cot-error="store.cotError.value"
      @retry-indicators="store.loadIndicators(true)"
      @retry-cot="store.loadCot(store.cotRange.value, true)"
      @select-cot-range="handleCotRange"
      @select-indicator="handleSelectIndicator"
      @open-knowledge="handleOpenKnowledgeDetail"
    />

    <GoldKnowledgeSheet
      :visible="activeKnowledgeArticle !== null"
      :article="activeKnowledgeArticle"
      :current-band-id="activeKnowledgeBandId"
      @close="handleCloseKnowledgeSheet"
      @open-hub="handleOpenKnowledgeFromSheet"
    />
  </view>
</template>

<style scoped>
.macro-page {
  padding-bottom: calc(var(--gold-space-48) + env(safe-area-inset-bottom, 0px));
}

.toolbar-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--gold-space-12);
  margin-bottom: var(--gold-space-20);
}

.toolbar-left {
  display: flex;
  align-items: center;
}

.toolbar-title {
  font-size: var(--gold-font-34);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-text-primary);
}

.toolbar-actions {
  display: flex;
  align-items: center;
  gap: var(--gold-space-12);
}

.toolbar-btn {
  background: var(--gold-color-surface);
  border: var(--gold-border-card);
  border-radius: var(--gold-radius-round);
  padding: var(--gold-space-10) var(--gold-space-20);
}

.toolbar-btn-busy {
  opacity: 0.65;
}

.toolbar-btn-hover {
  opacity: 0.8;
}

.toolbar-btn-accent {
  font-size: var(--gold-font-24);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-accent-soft);
}

.toolbar-btn-text {
  font-size: var(--gold-font-24);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-accent);
}

.segment-bar {
  display: flex;
  gap: var(--gold-space-12);
  margin-bottom: var(--gold-space-24);
}

.segment-pill {
  flex: 1;
  display: flex;
  justify-content: center;
  align-items: center;
  background: var(--gold-component-capsule-bg);
  border: var(--gold-component-capsule-border);
  border-radius: var(--gold-component-capsule-radius);
  padding: var(--gold-space-14) 0;
}

.segment-pill-active {
  background: var(--gold-component-capsule-active-bg);
  border-color: var(--gold-color-accent);
}

.segment-text {
  font-size: var(--gold-font-26);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-component-capsule-text);
}

.segment-pill-active .segment-text {
  color: var(--gold-component-capsule-active-text);
  font-weight: var(--gold-weight-bold);
}
</style>
