<script setup lang="ts">
/**
 * Tab 3：宏观全景（板块评分/顺风分位总览、CFTC COT 专题卡与全部宏观板块指标列表）。
 */
import { computed, ref } from "vue";
import type {
  MacroGoldCotReport,
  MacroHistoryRange,
  MacroIndicatorsList,
  MacroTemperatureReport,
} from "@/types/macro";
import {
  hasAvailableTemperatureData,
  regimeLabel,
  sectionDisplayName,
  sectionScorePresentation,
} from "@/utils/macro/presentation";
import CotSectionCard from "./CotSectionCard.vue";
import IndicatorRowCard from "./IndicatorRowCard.vue";

const props = defineProps<{
  temperature: MacroTemperatureReport | null;
  indicators: MacroIndicatorsList | null;
  loadingIndicators: boolean;
  indicatorsError: string | null;
  cot: MacroGoldCotReport | null;
  cotRange: MacroHistoryRange;
  loadingCot: boolean;
  cotError: string | null;
}>();

const emit = defineEmits<{
  (e: "retry-indicators"): void;
  (e: "retry-cot"): void;
  (e: "select-cot-range", range: MacroHistoryRange): void;
  (e: "select-indicator", seriesId: string): void;
  (e: "open-knowledge", articleId: string): void;
}>();

const selectedSectionId = ref<string | null>(null);

const sections = computed(() => props.indicators?.sections ?? []);
const scoredSections = computed(() =>
  sections.value.filter(
    (s) => s.kind === "percentile" || s.kind === "momentum" || s.score !== undefined,
  ),
);
const visibleSections = computed(() => {
  if (!selectedSectionId.value) return sections.value;
  return sections.value.filter((s) => s.id === selectedSectionId.value);
});

const longTermRegime = computed(() =>
  hasAvailableTemperatureData(props.temperature) ? props.temperature?.macro_regime ?? null : null,
);

function toggleSection(id: string) {
  selectedSectionId.value = selectedSectionId.value === id ? null : id;
}
</script>

<template>
  <view class="tab-stack">
    <!-- 1. 长期宏观支撑与板块评分总览卡 -->
    <view v-if="longTermRegime || scoredSections.length > 0" class="gold-card overview-card">
      <view class="card-header">
        <text class="card-title-gold">黄金长期宏观支撑</text>
        <text class="source-pill">{{ longTermRegime ? "长期宏观同源" : "板块全景" }}</text>
      </view>

      <view v-if="longTermRegime" class="regime-brief">
        <view class="regime-brief-left">
          <text class="regime-brief-score">{{ longTermRegime.score.toFixed(1) }}</text>
          <text class="regime-brief-label">
            {{ regimeLabel(longTermRegime.regime, longTermRegime.label) }}
          </text>
        </view>
        <text class="regime-brief-summary">{{ longTermRegime.summary }}</text>
      </view>

      <view v-if="scoredSections.length > 0" class="pillar-grid">
        <view
          v-for="sec in scoredSections"
          :key="sec.id"
          class="pillar-tile"
          :class="{ 'pillar-tile-active': selectedSectionId === sec.id }"
          @tap="toggleSection(sec.id)"
        >
          <view class="pillar-tile-top">
            <text class="pillar-tile-name">{{ sectionDisplayName(sec) }}</text>
            <text
              class="pillar-tile-score"
              :style="{ color: sectionScorePresentation(sec).colorToken }"
            >
              {{ sectionScorePresentation(sec).scoreText }}
            </text>
          </view>
          <view class="pillar-tile-bottom">
            <text
              class="pillar-tile-basis"
              :style="{ color: sectionScorePresentation(sec).colorToken }"
            >
              {{ sectionScorePresentation(sec).basisLabel }}
            </text>
            <text class="pillar-tile-count">{{ sec.scored_count ?? sec.indicators.length }} 项</text>
          </view>
        </view>
      </view>
    </view>

    <!-- 2. CFTC 黄金期货 COT 专题卡 -->
    <CotSectionCard
      :cot="cot"
      :range="cotRange"
      :loading="loadingCot"
      :error="cotError"
      @retry="emit('retry-cot')"
      @select-range="emit('select-cot-range', $event)"
      @open-knowledge="emit('open-knowledge', $event)"
    />

    <!-- 3. 板块筛选条与全部板块指标列表 -->
    <view v-if="loadingIndicators && sections.length === 0" class="gold-card state-card">
      <text class="state-title">正在加载宏观板块指标…</text>
    </view>

    <view v-else-if="indicatorsError && sections.length === 0" class="gold-card state-card">
      <text class="state-title">宏观指标目录加载失败</text>
      <text class="state-desc">{{ indicatorsError }}</text>
      <view class="state-action" @tap="emit('retry-indicators')">
        <text class="state-action-text">重新加载</text>
      </view>
    </view>

    <template v-else-if="sections.length > 0">
      <scroll-view scroll-x class="filter-scroll">
        <view class="filter-row">
          <view
            class="filter-chip"
            :class="{ 'filter-chip-active': selectedSectionId === null }"
            @tap="selectedSectionId = null"
          >
            <text class="filter-chip-text">全部板块</text>
          </view>
          <view
            v-for="sec in sections"
            :key="sec.id"
            class="filter-chip"
            :class="{ 'filter-chip-active': selectedSectionId === sec.id }"
            @tap="toggleSection(sec.id)"
          >
            <text class="filter-chip-text">{{ sectionDisplayName(sec) }}</text>
          </view>
        </view>
      </scroll-view>

      <view
        v-for="sec in visibleSections"
        :key="sec.id"
        class="section-block"
      >
        <view class="section-head">
          <view class="section-head-top">
            <text class="section-name">{{ sectionDisplayName(sec) }}</text>
            <view class="section-head-right">
              <text
                v-if="sectionScorePresentation(sec).hasScore"
                class="section-score-pill"
                :style="{
                  color: sectionScorePresentation(sec).colorToken,
                  backgroundColor: sectionScorePresentation(sec).bgToken,
                }"
              >
                {{ sectionScorePresentation(sec).basisLabel }} {{ sectionScorePresentation(sec).scoreText }}
              </text>
              <text class="section-count">{{ sec.indicators.length }} 项</text>
            </view>
          </view>
          <text v-if="sec.description" class="section-desc">{{ sec.description }}</text>
        </view>

        <view class="section-list">
          <IndicatorRowCard
            v-for="item in sec.indicators"
            :key="item.series_id"
            :summary="item"
            @select="emit('select-indicator', $event)"
          />
        </view>
      </view>
    </template>

    <view v-else class="gold-card state-card">
      <text class="state-title">宏观指标目录暂为空</text>
      <text class="state-desc">待后端完成元数据初始化后即可查看全部宏观板块与历史走势。</text>
      <view class="state-action" @tap="emit('retry-indicators')">
        <text class="state-action-text">刷新看看</text>
      </view>
    </view>
  </view>
</template>

<style scoped>
.tab-stack {
  display: flex;
  flex-direction: column;
}

.overview-card {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-16);
}

.card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--gold-space-12);
}

.card-title-gold {
  font-size: var(--gold-font-30);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-accent);
}

.source-pill {
  font-size: var(--gold-font-20);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-accent-soft);
  background: var(--gold-color-accent-bg);
  padding: var(--gold-space-4) var(--gold-space-14);
  border-radius: var(--gold-radius-round);
}

.regime-brief {
  display: flex;
  align-items: center;
  gap: var(--gold-space-20);
  background: var(--gold-color-bg);
  border: var(--gold-border-card);
  border-radius: var(--gold-radius-sm);
  padding: var(--gold-space-18);
}

.regime-brief-left {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--gold-space-4);
  min-width: 120rpx;
}

.regime-brief-score {
  font-size: var(--gold-font-44);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-accent);
  font-variant-numeric: tabular-nums;
}

.regime-brief-label {
  font-size: var(--gold-font-22);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-accent-soft);
}

.regime-brief-summary {
  flex: 1;
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-muted);
  line-height: var(--gold-leading-relaxed);
}

.pillar-grid {
  display: flex;
  flex-wrap: wrap;
  gap: var(--gold-space-12);
}

.pillar-tile {
  width: calc(50% - 6rpx);
  background: var(--gold-color-bg);
  border: var(--gold-border-card);
  border-radius: var(--gold-radius-xs);
  padding: var(--gold-space-16);
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-8);
}

.pillar-tile-active {
  background: var(--gold-color-accent-bg);
  border-color: var(--gold-color-accent);
}

.pillar-tile-top,
.pillar-tile-bottom {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--gold-space-6);
}

.pillar-tile-name {
  font-size: var(--gold-font-24);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-text-primary);
}

.pillar-tile-score {
  font-size: var(--gold-font-26);
  font-weight: var(--gold-weight-bold);
  font-variant-numeric: tabular-nums;
}

.pillar-tile-basis,
.pillar-tile-count {
  font-size: var(--gold-font-20);
  color: var(--gold-color-text-faint);
}

.filter-scroll {
  width: 100%;
  white-space: nowrap;
  margin-bottom: var(--gold-space-20);
}

.filter-row {
  display: inline-flex;
  gap: var(--gold-space-12);
}

.filter-chip {
  background: var(--gold-color-surface);
  border: var(--gold-border-card);
  border-radius: var(--gold-radius-round);
  padding: var(--gold-space-12) var(--gold-space-22);
}

.filter-chip-active {
  background: var(--gold-color-accent);
  border-color: var(--gold-color-accent);
}

.filter-chip-text {
  font-size: var(--gold-font-24);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-text-muted);
}

.filter-chip-active .filter-chip-text {
  color: var(--gold-color-on-accent);
}

.section-block {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-14);
  margin-bottom: var(--gold-space-28);
}

.section-head {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-6);
}

.section-head-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--gold-space-12);
}

.section-name {
  font-size: var(--gold-font-30);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-accent);
}

.section-head-right {
  display: flex;
  align-items: center;
  gap: var(--gold-space-10);
}

.section-score-pill {
  font-size: var(--gold-font-20);
  font-weight: var(--gold-weight-semibold);
  padding: var(--gold-space-4) var(--gold-space-12);
  border-radius: var(--gold-radius-round);
}

.section-count {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-faint);
}

.section-desc {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-muted);
  line-height: var(--gold-leading-normal);
}

.section-list {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-14);
}

.state-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--gold-space-14);
  padding: var(--gold-space-32);
}

.state-title {
  font-size: var(--gold-font-28);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-text-primary);
}

.state-desc {
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-muted);
  text-align: center;
  line-height: var(--gold-leading-relaxed);
}

.state-action {
  background: var(--gold-color-accent);
  padding: var(--gold-space-12) var(--gold-space-32);
  border-radius: var(--gold-radius-round);
}

.state-action-text {
  font-size: var(--gold-font-24);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-on-accent);
}
</style>
