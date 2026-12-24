<script setup lang="ts">
/**
 * HomeTemperatureCard —— 首页黄金温度计摘要卡（纯展示组件）。
 * 接收 temperature / treasury props，支持空态、加载态、错误态与已加载态；
 * 点击卡片触发 open-macro，点击 ? 触发 open-knowledge("gold-temperature")。
 */
import { computed } from "vue";
import type {
  MacroRegimeKind,
  MacroTemperatureLevel,
  MacroTemperatureReport,
  MacroTreasurySummary,
} from "@/types/macro";

const props = withDefaults(
  defineProps<{
    temperature?: MacroTemperatureReport | null;
    treasury?: MacroTreasurySummary | null;
    loading?: boolean;
    error?: string | null;
  }>(),
  {
    temperature: null,
    treasury: null,
    loading: false,
    error: null,
  },
);

const emit = defineEmits<{
  (e: "open-macro"): void;
  (e: "open-knowledge", articleId: string): void;
  (e: "retry"): void;
}>();

const hasValidReport = computed(() => {
  const report = props.temperature;
  if (!report || !Number.isFinite(report.score)) return false;
  if (Array.isArray(report.dimensions) && report.dimensions.length > 0) {
    return report.dimensions.some((d) => d.available);
  }
  return true;
});

const ticks = Array.from({ length: 37 }, (_, i) => ({
  angle: "rotate(" + (i * 5 - 90) + "deg)",
  tone: ["freezing", "cool", "neutral", "warm", "hot"][Math.floor((i * 5) / 37)],
}));
const needle = computed(
  () => "rotate(" + (Math.min(100, Math.max(0, props.temperature?.score ?? 0)) * 1.8 - 90) + "deg)",
);
const clampedScoreText = computed(() => {
  if (!props.temperature || !Number.isFinite(props.temperature.score)) return "—";
  const clamped = Math.min(100, Math.max(0, props.temperature.score));
  return `${clamped.toFixed(1)}°`;
});

function levelLabelOf(level: MacroTemperatureLevel, fallback?: string): string {
  if (fallback && fallback.trim()) return fallback;
  switch (level) {
    case "freezing":
      return "极冷";
    case "cool":
      return "偏冷";
    case "neutral":
      return "中性";
    case "warm":
      return "偏热";
    case "hot":
      return "极热";
  }
}

function regimeLabelOf(kind: MacroRegimeKind, fallback?: string): string {
  if (fallback && fallback.trim()) return fallback;
  switch (kind) {
    case "tailwind":
      return "长期顺风";
    case "headwind":
      return "长期逆风";
    default:
      return "长期中性";
  }
}

const tempLevelLabel = computed(() => {
  if (!props.temperature) return "";
  return levelLabelOf(props.temperature.level, props.temperature.level_label);
});

const tempToneClass = computed(() => {
  const level = props.temperature?.level;
  return level ? `tone-temp-${level}` : "tone-temp-neutral";
});

const regimeLabel = computed(() => {
  const regime = props.temperature?.macro_regime;
  if (!regime) return "—";
  return regimeLabelOf(regime.regime, regime.label);
});

const regimeToneClass = computed(() => {
  const kind = props.temperature?.macro_regime?.regime;
  if (kind === "tailwind") return "tone-regime-tailwind";
  if (kind === "headwind") return "tone-regime-headwind";
  return "tone-regime-neutral";
});

const debtText = computed(() => {
  const val = props.treasury?.total_debt_trillion_usd;
  return val !== null && val !== undefined && Number.isFinite(val) ? `$${val.toFixed(2)}T` : "—";
});

const realYieldText = computed(() => {
  const val = props.treasury?.yield_10y_real_pct;
  return val !== null && val !== undefined && Number.isFinite(val) ? `${val.toFixed(2)}%` : "—";
});

const ma200DevText = computed(() => {
  const val = props.temperature?.action_guide?.ma200_deviation_pct;
  if (val === null || val === undefined || !Number.isFinite(val)) return "—";
  const prefix = val > 0 ? "+" : "";
  return `${prefix}${val.toFixed(2)}%`;
});
</script>

<template>
  <view class="temp-card">
    <view class="temp-header">
      <view class="temp-header-left" @tap="emit('open-macro')">
        <text class="temp-title">黄金温度</text>
        <view
          class="guide-btn"
          hover-class="guide-btn-hover"
          @tap.stop="emit('open-knowledge', 'gold-temperature')"
        >
          <text class="guide-btn-text">?</text>
        </view>
      </view>
      <view class="temp-header-right" hover-class="temp-tap-hover" @tap="emit('open-macro')">
        <text class="temp-entry-text">宏观看板 ›</text>
      </view>
    </view>

    <view class="temp-body" hover-class="temp-tap-hover" @tap="emit('open-macro')">
      <template v-if="loading && !temperature">
        <text class="empty-title">正在同步黄金温度与美债数据…</text>
        <text class="empty-desc">点击可进入黄金温度计与美国国债全景看板</text>
      </template>

      <template v-else-if="error && !temperature">
        <view class="error-row">
          <view class="error-texts">
            <text class="empty-title">{{ error }}</text>
            <text class="empty-desc">不影响行情查看，可重试或进入宏观看板</text>
          </view>
          <view class="retry-pill" @tap.stop="emit('retry')">
            <text class="retry-text">重试</text>
          </view>
        </view>
      </template>

      <template v-else-if="temperature && hasValidReport">
        <view class="loaded-main">
          <view
            ><text class="horizon-tag">短期热度</text
            ><view class="score-badge" :class="tempToneClass">
              <text class="score-value">{{ clampedScoreText }}</text>
              <text class="score-level">{{ tempLevelLabel }}</text>
            </view>
          </view>
          <view class="dial" aria-hidden="true">
            <view
              v-for="(tick, i) in ticks"
              :key="i"
              class="tick"
              :class="'tone-temp-' + tick.tone"
              :style="{ transform: tick.angle }"
            />
            <view class="needle" :style="{ transform: needle }" /> </view
        ></view>
        <view class="horizon-list">
          <view class="horizon-item">
            <text class="horizon-tag">短期热度</text>
            <text class="horizon-title" :class="tempToneClass">
              {{ temperature.action_guide?.title || tempLevelLabel }}
            </text>
          </view>
          <text v-if="temperature.action_guide?.summary" class="horizon-note">
            {{ temperature.action_guide.summary }}
          </text>

          <view class="horizon-divider" />

          <view class="horizon-item">
            <text class="horizon-tag">长期宏观</text>
            <text class="horizon-title" :class="regimeToneClass">{{ regimeLabel }}</text>
            <text v-if="Number.isFinite(temperature.macro_regime?.score)" class="horizon-score">
              {{ Math.round(temperature.macro_regime.score) }}分
            </text>
          </view>
          <text v-if="temperature.macro_regime?.summary" class="horizon-note">
            {{ temperature.macro_regime.summary }}
          </text>
        </view>

        <view v-if="temperature.volatility_alert || temperature.degraded" class="flag-row">
          <text v-if="temperature.volatility_alert" class="flag-pill flag-vol">短期高波动</text>
          <text v-if="temperature.degraded" class="flag-pill flag-degraded">部分因子降级</text>
        </view>

        <view class="quick-strip">
          <view class="quick-cell">
            <text class="quick-label">美债总规模</text>
            <text class="quick-value quick-accent">{{ debtText }}</text>
          </view>
          <view class="quick-cell">
            <text class="quick-label">10Y 实际利率</text>
            <text class="quick-value">{{ realYieldText }}</text>
          </view>
          <view class="quick-cell">
            <text class="quick-label">距年线偏离</text>
            <text class="quick-value">{{ ma200DevText }}</text>
          </view>
        </view>
      </template>

      <template v-else>
        <text class="empty-title">查看黄金温度与美债宏观看板</text>
        <text class="empty-desc"> 整合 0–100° 短期热度、长期宏观五支柱、美债财政压力与 CFTC 持仓 </text>
      </template>
    </view>
  </view>
</template>

<style scoped>
.temp-card {
  margin-bottom: var(--gold-space-32);
}
.temp-body {
  margin-top: var(--gold-space-24);
  background: var(--gold-card);
  padding: var(--gold-space-32);
  border-radius: var(--gold-radius-panel);
}
.temp-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--gold-space-12);
}

.temp-header-left {
  display: flex;
  align-items: center;
  gap: var(--gold-space-8);
}

.temp-title {
  font-size: var(--gold-font-30);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-ink);
}

.guide-btn {
  width: 34rpx;
  height: 34rpx;
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-surface-elevated);
  border: var(--gold-border-card);
  display: flex;
  align-items: center;
  justify-content: center;
}

.guide-btn-hover {
  opacity: 0.72;
}

.guide-btn-text {
  font-size: var(--gold-font-20);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-text-muted);
  line-height: var(--gold-leading-none);
}

.temp-header-right {
  display: flex;
  align-items: center;
}

.temp-entry-text {
  font-size: var(--gold-font-24);
  color: var(--gold-accent);
}

.temp-tap-hover {
  opacity: 0.82;
}

.temp-body {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-16);
}

.empty-title {
  font-size: var(--gold-font-26);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-text-primary);
}

.empty-desc {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-muted);
  line-height: var(--gold-leading-relaxed);
}

.error-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--gold-space-16);
}

.error-texts {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-6);
}

.retry-pill {
  padding: var(--gold-space-10) var(--gold-space-22);
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-surface-elevated);
  border: var(--gold-border-card);
  flex-shrink: 0;
}

.retry-text {
  font-size: var(--gold-font-24);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-accent-soft);
}

.loaded-main,
.score-badge {
  display: flex;
  align-items: center;
  gap: var(--gold-space-12);
}
.loaded-main {
  justify-content: space-between;
}
.score-value {
  font-size: var(--gold-font-52);
  color: var(--gold-ink);
  font-weight: var(--gold-weight-semibold);
}
.dial {
  position: relative;
  width: 244rpx;
  height: 124rpx;
  overflow: hidden;
}
.tick,
.needle {
  position: absolute;
  left: 50%;
  bottom: 0;
  width: 5rpx;
  height: 120rpx;
  border-radius: var(--gold-radius-xs);
  transform-origin: bottom center;
}
.tick::before {
  content: "";
  display: block;
  height: 22rpx;
  background: currentColor;
  border-radius: var(--gold-radius-xs);
}
.needle {
  background: var(--gold-ink);
  height: 94rpx;
}
.score-level {
  font-size: var(--gold-font-22);
  font-weight: var(--gold-weight-semibold);
  line-height: var(--gold-leading-none);
}

.horizon-list {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-8);
}

.horizon-item {
  display: flex;
  align-items: center;
  gap: var(--gold-space-8);
}

.horizon-tag {
  font-size: var(--gold-font-20);
  color: var(--gold-color-text-secondary);
  background: var(--gold-color-surface-elevated);
  padding: var(--gold-space-4) var(--gold-space-10);
  border-radius: var(--gold-radius-2xs);
  flex-shrink: 0;
}

.horizon-title {
  font-size: var(--gold-font-26);
  font-weight: var(--gold-weight-bold);
}

.horizon-score {
  margin-left: auto;
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-faint);
}

.horizon-note {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-muted);
  line-height: var(--gold-leading-normal);
}

.horizon-divider {
  height: var(--gold-border-width);
  background: var(--gold-color-border);
}

.flag-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--gold-space-10);
}

.flag-pill {
  font-size: var(--gold-font-20);
  font-weight: var(--gold-weight-semibold);
  padding: var(--gold-space-4) var(--gold-space-14);
  border-radius: var(--gold-radius-round);
}

.flag-vol {
  color: var(--gold-color-up);
  background: var(--gold-color-up-bg);
}

.flag-degraded {
  color: var(--gold-color-accent-soft);
  background: var(--gold-color-accent-bg);
}

.quick-strip {
  display: flex;
  align-items: stretch;
  gap: var(--gold-space-12);
}

.quick-cell {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-6);
  padding: var(--gold-space-14) var(--gold-space-16);
  border-radius: var(--gold-radius-xs);
  background: var(--gold-color-bg);
  border: var(--gold-border-card);
}

.quick-label {
  font-size: var(--gold-font-20);
  color: var(--gold-color-text-muted);
}

.quick-value {
  font-size: var(--gold-font-26);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-text-primary);
}

.quick-accent {
  color: var(--gold-color-accent-soft);
}

.tone-temp-freezing {
  color: var(--gold-color-temp-freezing);
}

.tone-temp-cool {
  color: var(--gold-color-temp-cool);
}

.tone-temp-neutral {
  color: var(--gold-color-temp-neutral);
}

.tone-temp-warm {
  color: var(--gold-color-temp-warm);
}

.tone-temp-hot {
  color: var(--gold-color-temp-hot);
}

.tone-regime-tailwind {
  color: var(--gold-color-up);
}

.tone-regime-headwind {
  color: var(--gold-color-down);
}

.tone-regime-neutral {
  color: var(--gold-color-accent-soft);
}
</style>
