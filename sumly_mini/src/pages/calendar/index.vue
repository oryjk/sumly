<script setup lang="ts">
/**
 * 记金日历（独立第 3 Tab，对齐 iOS 1.0.11 HoldingsCalendarSheet）。
 * 支持日/月/年/全部 4 视图、月历打点网格、账本/类型/搜索筛选、区间统计、
 * 全局隐私遮罩同步与暗黑金 Canvas 分享海报。
 */
import { computed, ref } from "vue";
import { onHide, onShow } from "@dcloudio/uni-app";
import { useHoldingsStore } from "@/stores/holdings";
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

const holdings = useHoldingsStore();
const market = useMarketStore();
const preferences = usePreferencesStore();
const session = getSession();

const period = ref<CalendarPeriod>("month");
const anchorMs = ref<number>(Date.now());
const selectedBook = ref<string | null>(null);
const kind = ref<string>("all");
const keyword = ref("");
const showPoster = ref(false);

const hidden = computed(() => preferences.hideAmounts.value);
const price = computed(() => market.quote.value?.cny_per_gram ?? null);
const pageLockStyle = computed(() => (showPoster.value ? "overflow: hidden;" : ""));

const PERIODS: { key: CalendarPeriod; label: string }[] = [
  { key: "day", label: "日" },
  { key: "month", label: "月" },
  { key: "year", label: "年" },
  { key: "all", label: "全部" },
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

const periodEvents = computed(() =>
  selectCalendarEvents(filteredEvents.value, period.value, anchorMs.value),
);

const summary = computed(() =>
  calendarSummary(periodEvents.value, companion.value.activeGrams, price.value),
);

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
  anchorMs.value = Date.now();
}

function openEventDetail(event: CalendarEvent) {
  navigateToHoldingDetail(recordIdFromCalendarEvent(event));
}

function openAdd() {
  navigateToHoldingEdit();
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
  <view class="page-container page-body">
    <view class="gold-card calendar-hero">
      <view class="calendar-hero-top">
        <view class="calendar-hero-info">
          <text class="calendar-hero-title">记金日历</text>
          <view class="calendar-hero-badges">
            <text class="calendar-companion-badge">
              {{ companion.companionDays > 0 ? `陪伴第 ${companion.companionDays} 天` : "开启攒金之旅" }}
            </text>
            <text v-if="!hidden" class="calendar-tier-badge">{{ companion.milestoneTitle }}</text>
          </view>
        </view>
        <view class="calendar-hero-ops">
          <text class="calendar-op-btn" @tap="preferences.toggleHideAmounts()">
            {{ hidden ? "已隐藏" : "隐私" }}
          </text>
          <text class="calendar-poster-btn" @tap="showPoster = true">分享海报</text>
        </view>
      </view>

      <view class="calendar-periods">
        <view
          v-for="item in PERIODS"
          :key="item.key"
          class="calendar-period-tab"
          :class="{ 'calendar-period-active': period === item.key }"
          @tap="period = item.key"
        >
          <text class="calendar-period-text">{{ item.label }}</text>
        </view>
      </view>

      <view v-if="period !== 'all'" class="calendar-stepper">
        <text class="calendar-step-btn" @tap="shiftPeriod(-1)">
          ‹ 上一{{ period === "day" ? "日" : period === "month" ? "月" : "年" }}
        </text>
        <text class="calendar-step-title">{{ headline }}</text>
        <text class="calendar-step-btn" @tap="shiftPeriod(1)">
          下一{{ period === "day" ? "日" : period === "month" ? "月" : "年" }} ›
        </text>
      </view>
    </view>

    <CalendarMonthGrid
      v-if="period === 'day' || period === 'month'"
      :year="anchorYear"
      :month="anchorMonth"
      :cells="monthCells"
      :selected-key="selectedDayKey"
      :hide-amounts="hidden"
      @select-day="onSelectDay"
      @prev-month="anchorMs = shiftCalendarAnchor(anchorMs, 'month', -1)"
      @next-month="anchorMs = shiftCalendarAnchor(anchorMs, 'month', 1)"
      @today="goToday"
    />

    <CalendarPeriodSummary
      :summary="summary"
      :active-grams="companion.activeGrams"
      :price="price"
      :hide-amounts="hidden"
      :headline="headline"
    />

    <view class="gold-card calendar-filters">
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
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-18);
}

.calendar-hero-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--gold-space-12);
}

.calendar-hero-info {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-10);
}

.calendar-hero-title {
  font-size: var(--gold-font-36);
  font-weight: var(--gold-weight-extrabold);
  color: var(--gold-color-text-primary);
}

.calendar-hero-badges {
  display: flex;
  flex-wrap: wrap;
  gap: var(--gold-space-8);
}

.calendar-companion-badge {
  padding: var(--gold-space-4) var(--gold-space-14);
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-accent);
  color: var(--gold-color-on-accent);
  font-size: var(--gold-font-20);
  font-weight: var(--gold-weight-bold);
}

.calendar-tier-badge {
  padding: var(--gold-space-4) var(--gold-space-14);
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-accent-bg);
  border: var(--gold-border-width) solid var(--gold-color-accent-border);
  color: var(--gold-color-accent-soft);
  font-size: var(--gold-font-20);
  font-weight: var(--gold-weight-semibold);
}

.calendar-hero-ops {
  display: flex;
  align-items: center;
  gap: var(--gold-space-10);
  flex-shrink: 0;
}

.calendar-op-btn {
  padding: var(--gold-space-8) var(--gold-space-16);
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-surface-elevated);
  border: var(--gold-border-card);
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-secondary);
}

.calendar-poster-btn {
  padding: var(--gold-space-8) var(--gold-space-18);
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-accent);
  color: var(--gold-color-on-accent);
  font-size: var(--gold-font-22);
  font-weight: var(--gold-weight-bold);
}

.calendar-periods {
  display: flex;
  padding: var(--gold-space-6);
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-bg);
  border: var(--gold-border-card);
}

.calendar-period-tab {
  flex: 1;
  text-align: center;
  padding: var(--gold-space-10) 0;
  border-radius: var(--gold-radius-round);
}

.calendar-period-active {
  background: var(--gold-color-accent);
}

.calendar-period-text {
  font-size: var(--gold-font-26);
  color: var(--gold-color-text-muted);
  font-weight: var(--gold-weight-medium);
}

.calendar-period-active .calendar-period-text {
  color: var(--gold-color-on-accent);
  font-weight: var(--gold-weight-bold);
}

.calendar-stepper {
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
