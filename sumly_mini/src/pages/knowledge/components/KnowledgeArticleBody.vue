<script setup lang="ts">
/**
 * 黄金课堂详情正文四段式卡片（对齐 iOS 1.0.11 `GoldKnowledgeArticleBody`）。
 * 复用全局 `GoldMarkdown.vue` 渲染概念、举例、核心要点与分档参考。
 */
import { computed } from "vue";
import GoldMarkdown from "@/components/GoldMarkdown/GoldMarkdown.vue";
import type {
  KnowledgeArticle,
  KnowledgeBandTone,
  KnowledgePointAccent,
} from "@/types/knowledge";
import { knowledgeCategoryLabel } from "@/utils/knowledge/catalog";
import { DEFAULT_KNOWLEDGE_DISCLAIMER } from "@/utils/knowledge/fallback";

const props = withDefaults(
  defineProps<{
    article: KnowledgeArticle;
    dynamicExample?: string | null;
    currentBandId?: string | null;
    disclaimer?: string;
  }>(),
  {
    dynamicExample: null,
    currentBandId: null,
    disclaimer: "",
  },
);

const categoryLabel = computed(() => knowledgeCategoryLabel(props.article.category));

const resolvedExample = computed(() => {
  const custom = props.dynamicExample?.trim();
  return custom || props.article.default_example_md;
});

const hasDynamicExample = computed(() => Boolean(props.dynamicExample?.trim()));

const resolvedDisclaimer = computed(() => {
  const custom = props.disclaimer?.trim();
  return custom || DEFAULT_KNOWLEDGE_DISCLAIMER;
});

function accentClass(accent: KnowledgePointAccent): string {
  return `point-dot--${accent}`;
}

function bandToneClass(tone: KnowledgeBandTone): string {
  return `band-item--${tone}`;
}

function isCurrentBand(bandId: string): boolean {
  return Boolean(props.currentBandId && props.currentBandId === bandId);
}
</script>

<template>
  <view class="article-body">
    <!-- 顶部摘要信息 -->
    <view class="article-hero">
      <view class="hero-tags">
        <text class="hero-category">{{ categoryLabel }}</text>
        <text v-if="article.example_badge" class="hero-badge">{{ article.example_badge }}</text>
      </view>
      <text class="hero-title">{{ article.title }}</text>
      <text v-if="article.subtitle" class="hero-subtitle">{{ article.subtitle }}</text>
    </view>

    <!-- 1. 概念讲解 -->
    <view class="section-card">
      <view class="section-head">
        <text class="section-marker">◆</text>
        <text class="section-title">{{ article.what_title }}</text>
      </view>
      <GoldMarkdown :content="article.what_it_is_md" />
    </view>

    <!-- 2. 举例说明 -->
    <view class="section-card">
      <view class="section-head section-head--between">
        <view class="section-head-left">
          <text class="section-marker">✦</text>
          <text class="section-title">{{ article.example_title }}</text>
        </view>
        <text v-if="hasDynamicExample" class="example-badge example-badge--live">实时测算</text>
        <text v-else-if="article.example_badge" class="example-badge">{{ article.example_badge }}</text>
      </view>
      <view class="example-box">
        <GoldMarkdown :content="resolvedExample" />
      </view>
    </view>

    <!-- 3. 核心要点 -->
    <view v-if="article.points.length > 0" class="section-card">
      <view v-if="article.points_title" class="section-head">
        <text class="section-marker">●</text>
        <text class="section-title">{{ article.points_title }}</text>
      </view>
      <view class="points-list">
        <view v-for="point in article.points" :key="point.id" class="point-row">
          <view class="point-dot" :class="accentClass(point.accent)" />
          <view class="point-content">
            <text class="point-title">{{ point.title }}</text>
            <GoldMarkdown :content="point.detail_md" tone="secondary" compact />
          </view>
        </view>
      </view>
    </view>

    <!-- 4. 分档参考 -->
    <view v-if="article.bands.length > 0" class="section-card">
      <view v-if="article.bands_title" class="section-head">
        <text class="section-marker">◈</text>
        <text class="section-title">{{ article.bands_title }}</text>
      </view>
      <GoldMarkdown v-if="article.bands_intro_md" :content="article.bands_intro_md" />
      <view class="bands-list">
        <view
          v-for="band in article.bands"
          :key="band.id"
          class="band-item"
          :class="[bandToneClass(band.tone), isCurrentBand(band.id) ? 'band-item--active' : '']"
        >
          <text class="band-range">{{ band.range }}</text>
          <view class="band-content">
            <view class="band-head">
              <text class="band-title">{{ band.title }}</text>
              <text v-if="isCurrentBand(band.id)" class="band-current-tag">当前</text>
            </view>
            <GoldMarkdown
              v-if="band.note_md"
              :content="band.note_md"
              tone="secondary"
              size="sm"
              compact
            />
          </view>
        </view>
      </view>
    </view>

    <!-- 5. 免责声明 -->
    <view class="disclaimer-row">
      <text class="disclaimer-icon">i</text>
      <text class="disclaimer-text">{{ resolvedDisclaimer }}</text>
    </view>
  </view>
</template>

<style scoped>
.article-body {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-24);
}

.article-hero {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-12);
  padding: var(--gold-space-8) var(--gold-space-4);
}

.hero-tags {
  display: flex;
  flex-direction: row;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--gold-space-12);
}

.hero-category {
  font-size: var(--gold-font-22);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-accent-soft);
  background: var(--gold-color-accent-bg);
  border-radius: var(--gold-radius-round);
  padding: var(--gold-space-6) var(--gold-space-16);
}

.hero-badge {
  font-size: var(--gold-font-22);
  font-variant-numeric: tabular-nums;
  color: var(--gold-color-text-muted);
}

.hero-title {
  font-size: var(--gold-font-40);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-text-primary);
  line-height: var(--gold-leading-snug);
}

.hero-subtitle {
  font-size: var(--gold-font-26);
  color: var(--gold-color-text-muted);
  line-height: var(--gold-leading-relaxed);
}

.section-card {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-18);
  background: var(--gold-component-card-bg);
  border: var(--gold-component-card-border);
  border-radius: var(--gold-component-card-radius);
  padding: var(--gold-space-28);
}

.section-head {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: var(--gold-space-10);
}

.section-head--between {
  justify-content: space-between;
}

.section-head-left {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: var(--gold-space-10);
  flex: 1;
  min-width: 0;
}

.section-marker {
  font-size: var(--gold-font-22);
  color: var(--gold-color-accent);
}

.section-title {
  font-size: var(--gold-font-30);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-accent);
  line-height: var(--gold-leading-snug);
}

.example-badge {
  flex-shrink: 0;
  font-size: var(--gold-font-22);
  font-weight: var(--gold-weight-semibold);
  font-variant-numeric: tabular-nums;
  color: var(--gold-color-accent-soft);
  background: var(--gold-color-accent-bg);
  border-radius: var(--gold-radius-round);
  padding: var(--gold-space-6) var(--gold-space-16);
}

.example-badge--live {
  border: var(--gold-border-width) solid var(--gold-color-accent-border);
  color: var(--gold-color-accent);
}

.example-box {
  background: var(--gold-color-surface-elevated);
  border-radius: var(--gold-radius-sm);
  padding: var(--gold-space-22);
}

.points-list {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-22);
}

.point-row {
  display: flex;
  flex-direction: row;
  align-items: flex-start;
  gap: var(--gold-space-16);
}

.point-dot {
  flex-shrink: 0;
  width: 14rpx;
  height: 14rpx;
  border-radius: var(--gold-radius-round);
  margin-top: var(--gold-space-12);
}

.point-dot--gold {
  background: var(--gold-color-accent);
}

.point-dot--up {
  background: var(--gold-color-up);
}

.point-dot--down {
  background: var(--gold-color-down);
}

.point-dot--secondary {
  background: var(--gold-color-chart-secondary);
}

.point-dot--tertiary {
  background: var(--gold-color-chart-tertiary);
}

.point-content {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-8);
}

.point-title {
  font-size: var(--gold-font-28);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-text-primary);
  line-height: var(--gold-leading-normal);
}

.bands-list {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-14);
}

.band-item {
  display: flex;
  flex-direction: row;
  align-items: flex-start;
  gap: var(--gold-space-16);
  padding: var(--gold-space-16) var(--gold-space-20);
  border-radius: var(--gold-radius-xs);
  background: var(--gold-color-surface-elevated);
  border: var(--gold-border-subtle);
}

.band-range {
  flex-shrink: 0;
  min-width: 112rpx;
  font-size: var(--gold-font-24);
  font-weight: var(--gold-weight-semibold);
  font-variant-numeric: tabular-nums;
  line-height: var(--gold-leading-normal);
}

.band-content {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-6);
}

.band-head {
  display: flex;
  flex-direction: row;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--gold-space-10);
}

.band-title {
  font-size: var(--gold-font-28);
  font-weight: var(--gold-weight-semibold);
  line-height: var(--gold-leading-normal);
}

.band-current-tag {
  font-size: var(--gold-font-20);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-on-accent);
  border-radius: var(--gold-radius-round);
  padding: var(--gold-space-2) var(--gold-space-12);
}

.band-item--cool .band-range,
.band-item--cool .band-title {
  color: var(--gold-color-temp-cool);
}

.band-item--cool .band-current-tag {
  background: var(--gold-color-temp-cool);
}

.band-item--cool.band-item--active {
  background: var(--gold-color-down-bg);
  border-color: var(--gold-color-temp-cool);
}

.band-item--neutral .band-range,
.band-item--neutral .band-title {
  color: var(--gold-color-temp-neutral);
}

.band-item--neutral .band-current-tag {
  background: var(--gold-color-temp-neutral);
}

.band-item--neutral.band-item--active {
  background: var(--gold-color-accent-bg);
  border-color: var(--gold-color-accent-border);
}

.band-item--warm .band-range,
.band-item--warm .band-title {
  color: var(--gold-color-temp-warm);
}

.band-item--warm .band-current-tag {
  background: var(--gold-color-temp-warm);
}

.band-item--warm.band-item--active {
  background: var(--gold-color-warm-bg);
  border-color: var(--gold-color-temp-warm);
}

.band-item--hot .band-range,
.band-item--hot .band-title {
  color: var(--gold-color-temp-hot);
}

.band-item--hot .band-current-tag {
  background: var(--gold-color-temp-hot);
}

.band-item--hot.band-item--active {
  background: var(--gold-color-up-bg);
  border-color: var(--gold-color-temp-hot);
}

.disclaimer-row {
  display: flex;
  flex-direction: row;
  align-items: flex-start;
  gap: var(--gold-space-12);
  padding: 0 var(--gold-space-8);
}

.disclaimer-icon {
  flex-shrink: 0;
  width: 28rpx;
  height: 28rpx;
  line-height: 28rpx;
  text-align: center;
  border-radius: var(--gold-radius-round);
  border: var(--gold-border-card);
  font-size: var(--gold-font-20);
  color: var(--gold-color-text-muted);
  margin-top: var(--gold-space-4);
}

.disclaimer-text {
  flex: 1;
  font-size: var(--gold-font-24);
  line-height: var(--gold-leading-relaxed);
  color: var(--gold-color-text-muted);
}
</style>
