<script setup lang="ts">
/**
 * MarketRegimeBanner —— 日线近 20 日走势形态胶囊栏（对齐 iOS MarketRegimeBanner）：
 * 展示箱体震荡 / 单边偏强 / 单边偏弱 / 方向过渡、箱体人民币区间、破箱提示、
 * `?` 科普入口（market-regime）及箱体线开关。
 */
import { computed } from "vue";
import type { RegimePresentation } from "@/utils/market/technicals";

const props = withDefaults(
  defineProps<{
    presentation: RegimePresentation;
    showsBox: boolean;
    boxInViewport?: boolean;
  }>(),
  { boxInViewport: true },
);

const emit = defineEmits<{
  (e: "toggle-box"): void;
  (e: "open-knowledge", articleId: string): void;
}>();

const toneClass = computed(() => {
  switch (props.presentation.state) {
    case "ranging":
      return "regime-tone-ranging";
    case "trending_up":
      return "regime-tone-up";
    case "trending_down":
      return "regime-tone-down";
    default:
      return "regime-tone-transition";
  }
});

const badgeSymbol = computed(() => {
  switch (props.presentation.state) {
    case "ranging":
      return "↔";
    case "trending_up":
      return "↗";
    case "trending_down":
      return "↘";
    default:
      return "⇄";
  }
});
</script>

<template>
  <view class="regime-banner">
    <view
      class="regime-main"
      hover-class="regime-main-hover"
      @tap="emit('open-knowledge', 'market-regime')"
    >
      <text class="regime-symbol" :class="toneClass">{{ badgeSymbol }}</text>
      <text class="regime-heading">
        {{ presentation.windowTitle }} · {{ presentation.stateTitle }}
      </text>
      <text
        class="regime-detail"
        :class="{ 'regime-detail-breakout': presentation.isBreakout }"
      >
        {{ presentation.bannerDetail }}
      </text>
      <view class="regime-guide">
        <text class="regime-guide-text">?</text>
      </view>
    </view>

    <view
      v-if="presentation.canShowBox"
      class="box-toggle"
      :class="{
        'box-toggle-on': showsBox,
        'box-toggle-dimmed': showsBox && !boxInViewport,
      }"
      @tap.stop="emit('toggle-box')"
    >
      <text class="box-toggle-text">{{ showsBox ? "箱体已开" : "箱体线" }}</text>
    </view>
  </view>
</template>

<style scoped>
.regime-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--gold-space-10);
  padding: var(--gold-space-10) var(--gold-space-16);
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-bg);
  border: var(--gold-border-card);
  margin-bottom: var(--gold-space-12);
}

.regime-main {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: var(--gold-space-8);
}

.regime-main-hover {
  opacity: 0.78;
}

.regime-symbol {
  font-size: var(--gold-font-24);
  font-weight: var(--gold-weight-bold);
  line-height: var(--gold-leading-none);
  flex-shrink: 0;
}

.regime-tone-ranging {
  color: var(--gold-color-accent-soft);
}

.regime-tone-up {
  color: var(--gold-color-up);
}

.regime-tone-down {
  color: var(--gold-color-down);
}

.regime-tone-transition {
  color: var(--gold-color-temp-warm);
}

.regime-heading {
  font-size: var(--gold-font-22);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-text-primary);
  white-space: nowrap;
  flex-shrink: 0;
}

.regime-detail {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-secondary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
}

.regime-detail-breakout {
  color: var(--gold-color-temp-warm);
  font-weight: var(--gold-weight-semibold);
}

.regime-guide {
  width: 30rpx;
  height: 30rpx;
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-surface-elevated);
  border: var(--gold-border-card);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.regime-guide-text {
  font-size: var(--gold-font-20);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-text-muted);
  line-height: var(--gold-leading-none);
}

.box-toggle {
  padding: var(--gold-space-6) var(--gold-space-14);
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-surface);
  border: var(--gold-border-card);
  color: var(--gold-color-accent-soft);
  flex-shrink: 0;
}

.box-toggle-on {
  background: var(--gold-color-accent);
  border-color: var(--gold-color-accent);
  color: var(--gold-color-on-accent);
}

.box-toggle-dimmed {
  opacity: 0.6;
}

.box-toggle-text {
  font-size: var(--gold-font-20);
  font-weight: var(--gold-weight-semibold);
  line-height: var(--gold-leading-none);
  white-space: nowrap;
}
</style>
