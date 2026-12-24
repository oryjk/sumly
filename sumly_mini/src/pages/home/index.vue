<script setup lang="ts">
import { tabPageInsets } from "@/utils/tabPageInsets";
/**
 * 首页 —— 行情仪表盘（全面对齐 sumly_ios 1.0.11）。
 * 只做生命周期、状态组合、导航与弹框滚动锁编排。
 */
import { computed, onUnmounted, ref, watch } from "vue";
import { onHide, onShow } from "@dcloudio/uni-app";
import { useHoldingsStore } from "@/stores/holdings";
import { useKnowledgeStore } from "@/stores/knowledge";
import { useMacroStore } from "@/stores/macro";
import { useMarketStore } from "@/stores/market";
import {
  navigateToCalculator,
  navigateToHoldingDetail,
  navigateToKnowledgeDetail,
  navigateToKnowledgeHub,
  navigateToMacroDashboard,
} from "@/stores/navigation";
import { usePreferencesStore } from "@/stores/preferences";
import { getSession } from "@/utils/sessionBridge";
import type { KnowledgeArticle } from "@/types/knowledge";
import type { ChartPoint, MarketBasis, TechnicalKind } from "@/types/market";
import { displayUnitFactor } from "@/utils/market/conversion";
import {
  buildMarketHoldingOverlay,
  countOutOfViewportPurchases,
  resolveHoldingMarkers,
  type ResolvedHoldingMarker,
} from "@/utils/market/holdingOverlay";
import { buildQuoteDisplayView } from "@/utils/market/quoteDisplay";
import {
  MARKET_RANGES,
  dataBounds,
  isDailyRange,
  rangeWindow,
  type MarketRange,
} from "@/utils/market/ranges";
import type { PriceScaleKind } from "@/utils/market/scale";
import { emptyStatistics, windowStatistics } from "@/utils/market/statistics";
import {
  buildIndicatorPlot,
  buildRegimePresentation,
  computeRegimeBoxGeometry,
  oscillatorRegimeBadge,
  type IndicatorPlotData,
} from "@/utils/market/technicals";
import { formatUtcDate } from "@/utils/market/timing";
import type { ChartWindow } from "@/utils/market/viewport";
import GoldKnowledgeSheet from "@/components/GoldKnowledgeSheet/GoldKnowledgeSheet.vue";
import GoldTabBar from "@/components/GoldTabBar/GoldTabBar.vue";
import ChartNavigator from "./components/ChartNavigator.vue";
import GoldChart from "./components/GoldChart.vue";
import HomeKnowledgeCard from "./components/HomeKnowledgeCard.vue";
import HomeMetricsCard from "./components/HomeMetricsCard.vue";
import HomeTemperatureCard from "./components/HomeTemperatureCard.vue";
import HomeTopBar from "./components/HomeTopBar.vue";
import IndicatorPanelChart from "./components/IndicatorPanelChart.vue";
import MarketRegimeBanner from "./components/MarketRegimeBanner.vue";
import MarketSources from "./components/MarketSources.vue";
import PurchaseMarkerSheet from "./components/PurchaseMarkerSheet.vue";
import QuoteHeader from "./components/QuoteHeader.vue";
import TechnicalToolbar from "./components/TechnicalToolbar.vue";
import {
  computeCombinedChartDomain,
  formatHomePrice,
  formatHomeStatTime,
  homeTrendClass,
} from "./helpers";

const insets = tabPageInsets();
const market = useMarketStore();
const macro = useMacroStore();
const knowledge = useKnowledgeStore();
const holdings = useHoldingsStore();
const preferences = usePreferencesStore();
const session = getSession();

const selectedRange = ref<MarketRange>("realtime");
const scaleKind = ref<PriceScaleKind>("linear");
const manualWindow = ref<ChartWindow | null>(null);
const selectedPoint = ref<ChartPoint | null>(null);
const selectedMarker = ref<ResolvedHoldingMarker | null>(null);
const activeKnowledgeId = ref<string | null>(null);

const activeKnowledgeArticle = computed<KnowledgeArticle | null>(() =>
  activeKnowledgeId.value ? knowledge.articleById(activeKnowledgeId.value) : null,
);
const activeKnowledgeExample = computed<string | null>(() => {
  if (activeKnowledgeId.value !== "shanghai-premium") return null;
  const spreadView = quoteDisplay.value.spread;
  if (!spreadView) return null;
  const spread = spreadView.spreadCny;
  const pct = spreadView.spreadPct;
  const label = spreadView.label;
  const sign = spread >= 0 ? "+" : "";
  const pctText = Number.isFinite(pct) ? `（${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%）` : "";
  const diff100 = Math.abs(spread * 100).toFixed(2);
  const verb = spread >= 0 ? "多花" : "少花";
  return `举例：当前${label} ${sign}${spread.toFixed(2)} 元/克${pctText}，意味着国内按此价差购买 100 克实物金条，相比国际伦敦金换算基准大约${verb} ${diff100} 元。`;
});
const activeKnowledgeBandId = computed<string | null>(() => {
  if (activeKnowledgeId.value === "market-regime") return market.regime.value?.state ?? null;
  if (activeKnowledgeId.value === "gold-temperature") return macro.temperature.value?.level ?? null;
  return null;
});

const pageLockStyle = computed(() =>
  selectedMarker.value || activeKnowledgeArticle.value ? "overflow: hidden;" : "",
);
const dailyMode = computed(() => isDailyRange(selectedRange.value));

const quoteDisplay = computed(() =>
  buildQuoteDisplayView(market.quote.value, market.basis.value, market.domesticQuote.value),
);
const displayFactor = computed(() =>
  displayUnitFactor(market.basis.value, market.quote.value?.usd_cny),
);
const activePoints = computed<ChartPoint[]>(() =>
  dailyMode.value ? market.points.value : market.realtimePoints.value,
);
const bounds = computed(() => dataBounds(activePoints.value));
const activeWindow = computed<ChartWindow | null>(() =>
  manualWindow.value ?? rangeWindow(selectedRange.value, activePoints.value, Date.now()),
);
const visiblePoints = computed<ChartPoint[]>(() => {
  const win = activeWindow.value;
  if (!win) return [];
  return activePoints.value.filter((point) => point.time >= win.start && point.time <= win.end);
});
const statistics = computed(() => windowStatistics(visiblePoints.value) ?? emptyStatistics());
const statisticsRows = computed(() => {
  const stats = statistics.value;
  if (!stats.high) return [];
  return [
    { label: "最高", price: stats.high.price, time: stats.high.time },
    { label: "最低", price: stats.low?.price ?? null, time: stats.low?.time ?? null },
  ];
});

const holdingOverlay = computed(() =>
  buildMarketHoldingOverlay(holdings.document.value.records, preferences.currentBook.value),
);
const regimePresentation = computed(() =>
  dailyMode.value ? buildRegimePresentation(market.regime.value, displayFactor.value) : null,
);
const showsBox = computed(
  () => dailyMode.value && market.showRegimeBox.value && Boolean(regimePresentation.value?.canShowBox),
);
const mainIndicator = computed<IndicatorPlotData | null>(() => {
  const mainKind = market.technicalSelection.value.main;
  if (!dailyMode.value || !mainKind || Object.keys(market.technicals.value).length === 0) return null;
  return buildIndicatorPlot(
    mainKind,
    visiblePoints.value,
    market.technicals.value,
    displayFactor.value,
    selectedPoint.value?.time ?? null,
  );
});
const subPanels = computed(() => {
  if (!dailyMode.value || Object.keys(market.technicals.value).length === 0) return [];
  return market.technicalSelection.value.panels.map((kind) => ({
    plot: buildIndicatorPlot(
      kind,
      visiblePoints.value,
      market.technicals.value,
      displayFactor.value,
      selectedPoint.value?.time ?? null,
    ),
    badge: oscillatorRegimeBadge(market.regime.value, kind),
  }));
});
const chartDomain = computed(() =>
  computeCombinedChartDomain({
    visiblePoints: visiblePoints.value,
    window: activeWindow.value,
    daily: dailyMode.value,
    scaleKind: scaleKind.value,
    prevCloseCny: quoteDisplay.value.prevCloseCny,
    mainIndicator: mainIndicator.value,
    holdingOverlay: holdingOverlay.value,
    showHoldingOverlay: preferences.showHoldingOverlay.value,
    showsBox: showsBox.value,
    regime: market.regime.value,
    displayFactor: displayFactor.value,
  }),
);
const boxGeometry = computed(() => {
  if (!showsBox.value || !activeWindow.value) return null;
  return computeRegimeBoxGeometry(
    market.regime.value,
    activeWindow.value,
    chartDomain.value,
    scaleKind.value,
    displayFactor.value,
  );
});
const resolvedMarkers = computed<ResolvedHoldingMarker[]>(() => {
  if (!dailyMode.value || !preferences.showHoldingOverlay.value || !holdingOverlay.value) return [];
  return resolveHoldingMarkers(
    holdingOverlay.value.markers,
    visiblePoints.value,
    scaleKind.value,
    chartDomain.value,
    activeWindow.value,
  );
});
const outOfViewportPurchaseCount = computed(() => {
  if (!dailyMode.value || !preferences.showHoldingOverlay.value || !holdingOverlay.value) return 0;
  return countOutOfViewportPurchases(holdingOverlay.value.markers, resolvedMarkers.value);
});
const activeDailyBar = computed(() => {
  if (!dailyMode.value) return null;
  const target = selectedPoint.value ?? visiblePoints.value[visiblePoints.value.length - 1];
  if (!target || target.granularity !== "daily") return null;
  const dateKey = formatUtcDate(target.time);
  return market.dailyBars.value.find((bar) => bar.date === dateKey) ?? null;
});

function syncTechnicals() {
  void market.refreshTechnicals({
    basis: market.basis.value,
    dailyRange: dailyMode.value,
    pointCount: market.points.value.length,
  });
}

function onSelectRange(range: MarketRange) {
  selectedRange.value = range;
  manualWindow.value = null;
  selectedPoint.value = null;
  selectedMarker.value = null;
}

function onWindowChange(next: ChartWindow) {
  manualWindow.value = next;
}

function onResetViewport() {
  manualWindow.value = null;
  selectedPoint.value = null;
}

function onSwitchBasis(nextBasis: MarketBasis) {
  selectedPoint.value = null;
  selectedMarker.value = null;
  void market.switchBasis(nextBasis).then((ok) => {
    if (ok) {
      void market.refreshHistory(nextBasis);
      syncTechnicals();
    }
  });
}

function onToggleTechnical(kind: TechnicalKind) {
  market.toggleTechnical(kind);
}

function onRetryQuote() {
  void market.refreshQuote().then(() => market.refreshRealtime());
}

function onOpenHoldingDetail(id: string) {
  selectedMarker.value = null;
  navigateToHoldingDetail(id);
}

function onOpenKnowledgeSheet(articleId: string) {
  const found = knowledge.articleById(articleId);
  if (!found) {
    navigateToKnowledgeDetail(articleId);
    return;
  }
  activeKnowledgeId.value = articleId;
  void knowledge.refreshIfNeeded();
}

function onCloseKnowledgeSheet() {
  activeKnowledgeId.value = null;
}

function onOpenKnowledgeFromSheet() {
  activeKnowledgeId.value = null;
  navigateToKnowledgeHub();
}

watch([activePoints, selectedRange], () => {
  const win = manualWindow.value;
  const limit = bounds.value;
  if (!win || !limit) return;
  if (win.start < limit.start - 1 || win.end > limit.end + 1) {
    manualWindow.value = null;
  }
});

watch(
  [dailyMode, () => market.basis.value, () => market.technicalSelection.value, () => market.points.value.length],
  () => {
    syncTechnicals();
  },
  { deep: true },
);

onShow(() => {
  const userID = session.currentUser.value?.id;
  holdings.openWorkspace(userID === undefined ? "guest" : `user:${userID}`);
  market.start("market");
  void macro.loadSummary();
  if (dailyMode.value) syncTechnicals();
});
onHide(() => {
  market.stop("market");
  selectedMarker.value = null;
  activeKnowledgeId.value = null;
});
onUnmounted(() => {
  market.stop("market");
});
</script>

<template>
  <page-meta :page-style="pageLockStyle" />
  <view class="page-container page-body" :style="insets">
    <HomeTopBar
      :basis="market.basis.value"
      :switching="market.loading.value"
      :temperature="macro.temperature.value"
      @open-macro="navigateToMacroDashboard()"
      @switch-basis="onSwitchBasis"
      @open-calculator="navigateToCalculator()"
    />

    <QuoteHeader
      :quote="market.quote.value"
      :basis="market.basis.value"
      :status="market.status.value"
      :switching="market.loading.value"
      :error="market.error.value"
    />

    <view class="gold-card chart-card">
      <view class="range-picker">
        <scroll-view scroll-x class="range-picker-scroll" :show-scrollbar="false">
          <view class="range-picker-inner">
            <view
              v-for="item in MARKET_RANGES"
              :key="item.key"
              class="gold-capsule"
              :class="{ 'gold-capsule-active': selectedRange === item.key }"
              @tap="onSelectRange(item.key)"
            >
              {{ item.label }}
            </view>
          </view>
        </scroll-view>
      </view>

      <TechnicalToolbar
        :daily="dailyMode"
        :scale-kind="scaleKind"
        :selection="market.technicalSelection.value"
        :can-show-box="Boolean(regimePresentation?.canShowBox)"
        :show-regime-box="market.showRegimeBox.value"
        :has-holdings="holdingOverlay !== null"
        :show-holding-overlay="preferences.showHoldingOverlay.value"
        :can-reset="manualWindow !== null"
        :loading="market.technicalsLoading.value"
        :error="market.technicalsError.value"
        @update-scale="scaleKind = $event"
        @toggle-technical="onToggleTechnical"
        @toggle-regime-box="market.toggleRegimeBox"
        @toggle-holding-overlay="preferences.toggleHoldingOverlay"
        @reset-viewport="onResetViewport"
        @retry-technicals="syncTechnicals"
        @open-knowledge="onOpenKnowledgeSheet"
      />

      <MarketRegimeBanner
        v-if="dailyMode && regimePresentation"
        :presentation="regimePresentation"
        :shows-box="market.showRegimeBox.value"
        :box-in-viewport="boxGeometry !== null"
        @toggle-box="market.toggleRegimeBox"
        @open-knowledge="onOpenKnowledgeSheet"
      />

      <view v-if="!bounds" class="chart-empty">
        <text class="gold-hint">
          {{
            market.error.value
              ? market.error.value
              : dailyMode
                ? "该品种暂无历史数据"
                : "暂无实时走势，请稍候或重试"
          }}
        </text>
        <button v-if="market.error.value" class="gold-plain-button chart-retry" @click="onRetryQuote">
          重试
        </button>
      </view>

      <template v-else-if="activeWindow">
        <GoldChart
          :points="activePoints"
          :window="activeWindow"
          :domain="chartDomain"
          :daily="dailyMode"
          :scale-kind="scaleKind"
          :reference-close="quoteDisplay.prevCloseCny"
          :main-indicator="mainIndicator"
          :box-geometry="boxGeometry"
          :break-even-price="holdingOverlay?.breakEvenPrice ?? null"
          :resolved-markers="resolvedMarkers"
          :out-of-viewport-purchase-count="outOfViewportPurchaseCount"
          :show-holding-overlay="preferences.showHoldingOverlay.value"
          :active-bar="activeDailyBar"
          @select="selectedPoint = $event"
          @window-change="onWindowChange"
          @select-marker="selectedMarker = $event"
        />

        <IndicatorPanelChart
          v-for="panel in subPanels"
          :key="panel.plot.kind"
          :plot="panel.plot"
          :window="activeWindow"
          :selected-time="selectedPoint?.time ?? null"
          :regime-badge="panel.badge"
          @open-knowledge="onOpenKnowledgeSheet"
        />

        <view class="chart-statistics">
          <view class="chart-statistics-row">
            <text class="gold-field-label">区间涨跌</text>
            <view class="chart-statistics-values">
              <text class="chart-statistics-change" :class="homeTrendClass(statistics.change)">
                {{
                  statistics.change === null
                    ? "—"
                    : `${statistics.change >= 0 ? "+" : ""}${formatHomePrice(statistics.change)}`
                }}
              </text>
              <text class="chart-statistics-change" :class="homeTrendClass(statistics.percent)">
                {{
                  statistics.percent === null
                    ? "—"
                    : `${statistics.percent >= 0 ? "+" : ""}${formatHomePrice(statistics.percent)}%`
                }}
              </text>
            </view>
          </view>
          <view v-for="row in statisticsRows" :key="row.label" class="chart-statistics-row">
            <text class="gold-field-label">{{ row.label }}</text>
            <text class="chart-statistics-extreme">
              ¥{{ formatHomePrice(row.price) }}
              <text class="chart-statistics-time">{{ formatHomeStatTime(row.time, dailyMode) }}</text>
            </text>
          </view>
        </view>

        <ChartNavigator
          :points="activePoints"
          :bounds="bounds"
          :window="activeWindow"
          @window-change="onWindowChange"
        />
      </template>
    </view>

    <HomeMetricsCard
      :quote="market.quote.value"
      :basis="market.basis.value"
      :fallback-spread-quote="market.domesticQuote.value"
      @open-knowledge="onOpenKnowledgeSheet"
    />

    <HomeTemperatureCard
      :temperature="macro.temperature.value"
      :treasury="macro.treasury.value?.summary ?? null"
      :loading="macro.loadingTemperature.value"
      :error="macro.temperatureError.value"
      @open-macro="navigateToMacroDashboard()"
      @open-knowledge="onOpenKnowledgeSheet"
      @retry="macro.loadSummary(true)"
    />

    <HomeKnowledgeCard @open-knowledge-hub="navigateToKnowledgeHub()" />

    <view class="gold-card">
      <text class="gold-card-title">数据说明</text>
      <MarketSources :basis="market.basis.value" :quote="market.quote.value" />
    </view>

    <PurchaseMarkerSheet
      :resolved="selectedMarker"
      :hide-amounts="preferences.hideAmounts.value"
      @close="selectedMarker = null"
      @open-detail="onOpenHoldingDetail"
    />

    <GoldKnowledgeSheet
      :visible="activeKnowledgeArticle !== null"
      :article="activeKnowledgeArticle"
      :dynamic-example="activeKnowledgeExample"
      :current-band-id="activeKnowledgeBandId"
      @close="onCloseKnowledgeSheet"
      @open-hub="onOpenKnowledgeFromSheet"
    />

    <GoldTabBar active="market" add-enabled />
  </view>
</template>

<style scoped>
.range-picker {
  margin-bottom: var(--gold-space-18);
}

.range-picker-scroll {
  white-space: nowrap;
}

.chart-card {
  padding: var(--gold-space-24);
}

.range-picker-inner .gold-capsule {
  padding: var(--gold-space-12) var(--gold-space-20);
  border-color: transparent;
}

.range-picker-inner {
  display: inline-flex;
  gap: var(--gold-space-4);
  padding-bottom: var(--gold-space-8);
}

.chart-empty {
  padding: var(--gold-space-64) 0;
  text-align: center;
}

.chart-retry {
  margin-top: var(--gold-space-24);
}

.chart-statistics {
  margin-top: var(--gold-space-24);
  border-top: var(--gold-border-divider);
  padding-top: var(--gold-space-16);
}

.chart-statistics-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: var(--gold-space-10) 0;
}

.chart-statistics-values {
  display: flex;
  gap: var(--gold-space-20);
}

.chart-statistics-change {
  font-size: var(--gold-font-28);
  font-weight: var(--gold-weight-bold);
}

.chart-statistics-extreme {
  font-size: var(--gold-font-26);
  color: var(--gold-color-text-primary);
  font-weight: var(--gold-weight-semibold);
}

.chart-statistics-time {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-faint);
  margin-left: var(--gold-space-12);
  font-weight: var(--gold-weight-normal);
}

.gold-up {
  color: var(--gold-color-up);
}

.gold-down {
  color: var(--gold-color-down);
}
</style>
