<script setup lang="ts">
import { formatVaultGrams } from "@/utils/holdings/vault";
import { tabPageInsets } from "@/utils/tabPageInsets";
import GoldIcon from "@/components/GoldIcon/GoldIcon.vue";
/**
 * 记金日历（第 06 版）。
 * 支持日/月/年/全部 4 视图、月历打点网格、账本/类型/搜索筛选、区间统计、
 * 全局隐私遮罩同步与暗黑金 Canvas 分享海报。
 */
import { computed, ref } from "vue";
import { onHide, onShow } from "@dcloudio/uni-app";
import { useHoldingsStore } from "@/stores/holdings";
import { useMacroStore } from "@/stores/macro";
import { calendarQuotes } from "@/utils/holdings/calendarProfit";
import { useMarketStore } from "@/stores/market";
import { usePreferencesStore } from "@/stores/preferences";
import { navigateToHoldingDetail, navigateToHoldingEdit } from "@/stores/navigation";
import { getSession } from "@/utils/sessionBridge";
import {
  buildCalendarMonthGrid,
  buildCalendarPosterData,
  calendarEvents,
  calendarPeriodHeadline,
  calendarSummary,
  computeCompanionStats,
  recordIdFromCalendarEvent,
  selectCalendarEvents,
  shiftCalendarAnchor,
  utcDayKey,
  type CalendarEvent,
  type CalendarPeriod,
} from "@/utils/holdings/calendar";
import GoldTabBar from "@/components/GoldTabBar/GoldTabBar.vue";
import CalendarEventList from "./components/CalendarEventList.vue";
import CalendarMonthGrid from "./components/CalendarMonthGrid.vue";
import CalendarPeriodSummary from "./components/CalendarPeriodSummary.vue";
import CalendarPosterModal from "./components/CalendarPosterModal.vue";

const insets = tabPageInsets();
const holdings = useHoldingsStore();
const market = useMarketStore();
const preferences = usePreferencesStore();
const session = getSession();

const filtersOpen = ref(false);
const macro = useMacroStore();
const temperatures = computed(() =>
  Object.fromEntries(
    (macro.temperatureHistory.value?.points ?? [])
      .filter((p) => Number.isFinite(p.score))
      .map((p) => [p.date, p.score]),
  ),
);
const period = ref<CalendarPeriod>("day");
const anchorMs = ref<number>(Date.now());
const selectedBook = ref<string | null>(null);
const kind = ref<string>("all");
const keyword = ref("");
const showPoster = ref(false);

const hidden = computed(() => preferences.hideAmounts.value);
const price = computed(() => market.quote.value?.cny_per_gram ?? null);
const pageLockStyle = computed(() => (showPoster.value ? "overflow: hidden;" : ""));

const PERIODS: { key: CalendarPeriod; label: string }[] = [
  { key: "month", label: "日历" },
  { key: "year", label: "年览" },
  { key: "all", label: "统计" },
];

const KINDS: { key: string; label: string }[] = [
  { key: "all", label: "全部" },
  { key: "holding", label: "购入" },
  { key: "sold", label: "卖出" },
  { key: "gift", label: "赠送" },
];

const books = computed(() => holdings.document.value.books);

const scopedRecords = computed(() => {
  const all = holdings.document.value.records;
  if (selectedBook.value === null) return all;
  return all.filter((record) => record.bookName === selectedBook.value);
});

const companion = computed(() => computeCompanionStats(scopedRecords.value, Date.now()));

const filteredEvents = computed(() =>
  calendarEvents(holdings.document.value.records, {
    keyword: keyword.value,
    kind: kind.value,
    book: selectedBook.value,
  }),
);

const anchorDate = computed(() => new Date(anchorMs.value));
const anchorYear = computed(() => anchorDate.value.getUTCFullYear());
const anchorMonth = computed(() => anchorDate.value.getUTCMonth() + 1);
const selectedDayKey = computed(() => utcDayKey(anchorMs.value));
const headline = computed(() => calendarPeriodHeadline(period.value, anchorMs.value));

const monthCells = computed(() =>
  buildCalendarMonthGrid(anchorYear.value, anchorMonth.value, filteredEvents.value, Date.now()),
);

const quotes = computed(() =>
  calendarQuotes(
    scopedRecords.value,
    market.dailyBars.value,
    selectedDayKey.value.slice(0, 7),
    utcDayKey(Date.now()),
  ),
);
const periodEvents = computed(() => selectCalendarEvents(filteredEvents.value, period.value, anchorMs.value));

const yearMonths = computed(() => {
  const months = Array.from({ length: 12 }, (_, i) => ({ number: i + 1, grams: 0, count: 0 }));
  for (const event of periodEvents.value) {
    const month = months[new Date(event.date).getUTCMonth()];
    month.count++;
    if (event.kind === "buy") month.grams += event.grams;
  }
  return months;
});
function selectMonth(number: number) {
  anchorMs.value = Date.UTC(anchorYear.value, number - 1, 1, 12);
  period.value = "month";
}
const summary = computed(() => calendarSummary(periodEvents.value, companion.value.activeGrams, price.value));

const posterData = computed(() =>
  buildCalendarPosterData({
    period: period.value,
    anchorMs: anchorMs.value,
    summary: summary.value,
    companion: companion.value,
    monthCells: monthCells.value,
    hideAmounts: hidden.value,
  }),
);

function onSearchInput(event: unknown) {
  keyword.value = (event as { detail?: { value?: string } })?.detail?.value ?? "";
}

function shiftPeriod(delta: number) {
  anchorMs.value = shiftCalendarAnchor(anchorMs.value, period.value, delta);
}

function onSelectDay(dateMs: number) {
  anchorMs.value = dateMs;
  if (period.value !== "day") {
    period.value = "day";
  }
}

function goToday() {
  period.value = "day";
  anchorMs.value = Date.now();
}

function openEventDetail(event: CalendarEvent) {
  navigateToHoldingDetail(recordIdFromCalendarEvent(event));
}

function openAdd() {
  navigateToHoldingEdit(undefined, period.value === "day" ? anchorMs.value : undefined);
}

function handleSavePermissionDenied() {
  uni.showModal({
    title: "需要相册权限",
    content: "请在系统设置中开启相册写入权限后重新保存海报。",
    confirmText: "去设置",
    success: (res) => {
      if (res.confirm) {
        uni.openSetting();
      }
    },
  });
}

onShow(() => {
  const userID = session.currentUser.value?.id;
  holdings.openWorkspace(userID === undefined ? "guest" : `user:${userID}`);
  const prefBook = preferences.currentBook.value;
  if (selectedBook.value === null && prefBook && holdings.document.value.books.includes(prefBook)) {
    selectedBook.value = prefBook;
  } else if (selectedBook.value && !holdings.document.value.books.includes(selectedBook.value)) {
    selectedBook.value = null;
  }
  market.start("holdings");
});

onHide(() => {
  market.stop("holdings");
});
</script>

<template>
  <page-meta :page-style="pageLockStyle" />
  <view class="page-container page-body" :style="insets">
    <view class="calendar-hero">
      <view class="gold-page-head">
        <text class="gold-page-title">攒金日历</text>
        <view class="gold-actions">
          <view
            class="gold-round-action"
            :class="{ 'filter-on': filtersOpen || keyword || kind !== 'all' || selectedBook }"
            aria-label="筛选"
            @tap="filtersOpen = !filtersOpen"
            ><GoldIcon name="sliders"
          /></view>
          <view
            class="gold-round-action"
            :aria-label="hidden ? '显示金额' : '隐藏金额'"
            @tap="preferences.toggleHideAmounts()"
            ><GoldIcon :name="hidden ? 'hidden' : 'eye'"
          /></view>
          <view class="gold-round-action" aria-label="海报" @tap="showPoster = true"
            ><GoldIcon name="share"
          /></view>
        </view>
      </view>
      <view v-if="filtersOpen" class="gold-card calendar-filters">
        <input
          class="calendar-search"
          :value="keyword"
          placeholder="搜索品牌、备注、渠道或交易方"
          placeholder-class="calendar-placeholder"
          @input="onSearchInput"
        />

        <scroll-view scroll-x class="calendar-scroll" :show-scrollbar="false">
          <view class="calendar-chips-row">
            <view
              class="gold-capsule calendar-chip"
              :class="{ 'gold-capsule-active': selectedBook === null }"
              @tap="selectedBook = null"
            >
              全部账本
            </view>
            <view
              v-for="item in books"
              :key="item"
              class="gold-capsule calendar-chip"
              :class="{ 'gold-capsule-active': selectedBook === item }"
              @tap="selectedBook = item"
            >
              {{ item }}
            </view>
          </view>
        </scroll-view>

        <view class="calendar-chips-row">
          <view
            v-for="item in KINDS"
            :key="item.key"
            class="gold-capsule calendar-chip"
            :class="{ 'gold-capsule-active': kind === item.key }"
            @tap="kind = item.key"
          >
            {{ item.label }}
          </view>
        </view>
      </view>

      <view class="gold-segments">
        <view
          v-for="item in PERIODS"
          :key="item.key"
          class="gold-segment"
          :class="{ 'calendar-period-active': period === item.key || (period === 'day' && item.key === 'month') }"
          @tap="period = item.key"
          >{{ item.label }}</view
        >
      </view>
      <view v-if="period === 'year'" class="calendar-stepper">
        <text class="calendar-step-btn" @tap="shiftPeriod(-1)"> ‹ 上一年 </text>
        <text class="calendar-step-title">{{ headline }}</text>
        <text class="calendar-step-btn" @tap="shiftPeriod(1)"> 下一年 › </text>
      </view>
    </view>

    <view v-if="period === 'year'" class="gold-card">
      <view class="gold-row year-header">每月购入 <text class="year-unit">点击月份查看明细</text></view>
      <view class="year-grid">
        <view
          v-for="m in yearMonths"
          :key="m.number"
          class="year-month"
          :class="{ 'year-record': m.count > 0 }"
          @tap="selectMonth(m.number)"
        >
          <text>{{ m.number }} 月</text>
          <text class="year-value">{{ hidden ? "••••" : m.count ? formatVaultGrams(m.grams) + " g" : "—" }}</text>
        </view>
      </view>
    </view>
    <CalendarMonthGrid
      v-if="period === 'day' || period === 'month'"
      :year="anchorYear"
      :month="anchorMonth"
      :cells="monthCells"
      :quotes="quotes"
      :temperatures="temperatures"
      :temperature-loading="macro.loadingHistory.value"
      @temperature="macro.loadTemperatureHistory()"
      :selected-key="selectedDayKey"
      :hide-amounts="hidden"
      @select-day="onSelectDay"
      @prev-month="anchorMs = shiftCalendarAnchor(anchorMs, 'month', -1)"
      @next-month="anchorMs = shiftCalendarAnchor(anchorMs, 'month', 1)"
      @today="goToday"
    />

    <CalendarPeriodSummary
      v-if="period !== 'day'"
      :summary="summary"
      :active-grams="companion.activeGrams"
      :price="price"
      :hide-amounts="hidden"
      :headline="headline"
    />

    <CalendarEventList
      :headline="headline"
      :events="periodEvents"
      :hidden="hidden"
      @select="openEventDetail"
      @add="openAdd"
    />

    <CalendarPosterModal
      :visible="showPoster"
      :poster="posterData"
      @close="showPoster = false"
      @toggle-privacy="preferences.toggleHideAmounts()"
      @save-permission-denied="handleSavePermissionDenied"
    />

    <GoldTabBar active="calendar" add-enabled />
  </view>
</template>

<style scoped>
.calendar-hero {
  margin-bottom: var(--gold-space-24);
}
.filter-on {
  color: var(--gold-accent);
}
.calendar-period-active {
  color: var(--gold-ink);
  background: var(--gold-cell);
  font-weight: var(--gold-weight-semibold);
}
.year-header {
  margin-bottom: var(--gold-space-24);
  font-weight: var(--gold-weight-semibold);
}
.year-unit,
.year-value {
  font-size: var(--gold-font-22);
  color: var(--gold-muted);
}
.year-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--gold-space-12);
}
.year-month {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--gold-space-6);
  padding: var(--gold-space-20) 0;
  background: var(--gold-cell);
  border-radius: var(--gold-radius-sm);
  color: var(--gold-muted);
}
.year-record {
  color: var(--gold-accent);
  background: var(--gold-color-accent-bg);
}
.calendar-stepper {
  margin-top: var(--gold-space-24);
  min-height: 72rpx;
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.calendar-step-btn {
  font-size: var(--gold-font-24);
  color: var(--gold-color-accent-soft);
}

.calendar-step-title {
  font-size: var(--gold-font-28);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-text-primary);
}

.calendar-filters {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-14);
}

.calendar-search {
  height: var(--gold-input-h);
  background: var(--gold-color-surface-elevated);
  border: var(--gold-border-card);
  border-radius: var(--gold-radius-input);
  padding: 0 var(--gold-space-20);
  font-size: var(--gold-font-26);
  color: var(--gold-color-text-primary);
}

.calendar-placeholder {
  color: var(--gold-color-text-faint);
}

.calendar-scroll {
  width: 100%;
  white-space: nowrap;
}

.calendar-chips-row {
  display: inline-flex;
  flex-wrap: wrap;
  gap: var(--gold-space-10);
}

.calendar-chip {
  padding: var(--gold-space-8) var(--gold-space-18);
  font-size: var(--gold-font-24);
}
</style>
