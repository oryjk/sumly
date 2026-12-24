<script setup lang="ts">
import { tabPageInsets } from "@/utils/tabPageInsets";
/**
 * 持仓页 —— 总览、攒金盒、持仓洞察、多账本、云同步横幅、筛选排序、批量操作与部分赠卖。
 * 页面只做编排；成本、盈亏、攒金盒与洞察计算都在 utils/holdings 层，持久化由 store 负责。
 */
import { computed, ref } from "vue";
import GoldIcon from "@/components/GoldIcon/GoldIcon.vue";
import { displayName } from "@/utils/holdings/selection";
import { formatGrams, formatMoney } from "@/utils/holdings/presentation";
import { onHide, onShow, onLoad } from "@dcloudio/uni-app";
import { useHoldingsStore } from "@/stores/holdings";
import { useHoldingsSync } from "@/stores/holdingsSync";
import { useMarketStore } from "@/stores/market";
import { useHoldingAlerts } from "@/stores/holdingAlerts";
import { usePreferencesStore } from "@/stores/preferences";
import {
  type HoldingsPanel,
  navigateToCalculator,
  navigateToHoldingDetail,
  navigateToHoldingEdit,
  navigateToUserSettings,
  switchTab,
} from "@/stores/navigation";
import { getSession } from "@/utils/sessionBridge";
import { selectHoldings, type HoldingFilter, type HoldingSort } from "@/utils/holdings/selection";
import { aggregateReturn, returnInput } from "@/utils/holdings/returns";
import { formatHoldingsSummaryText } from "@/utils/holdings/insights";
import type { HoldingDisposition, HoldingRecord } from "@/types/holdings";
import GoldTabBar from "@/components/GoldTabBar/GoldTabBar.vue";
import DisposeHolding from "./components/DisposeHolding.vue";
import GoldVaultCard from "./components/GoldVaultCard.vue";
import HoldingsBatch from "./components/HoldingsBatch.vue";
import HoldingCard from "./components/HoldingCard.vue";
import HoldingsInsightsCard from "./components/HoldingsInsightsCard.vue";
import HoldingsOverviewBar from "./components/HoldingsOverviewBar.vue";

const insets = tabPageInsets();
const holdings = useHoldingsStore();
const sync = useHoldingsSync();
const market = useMarketStore();
const alerts = useHoldingAlerts();
const preferences = usePreferencesStore();
const session = getSession();

const panel = ref<HoldingsPanel | "history" | "insights" | null>(null);
const filtersOpen = ref(false);
function togglePanel(next: HoldingsPanel | "history" | "insights") {
  panel.value = panel.value === next ? null : next;
}
onLoad((options) => {
  const key = options?.panel;
  if (key === "vault" || key === "books" || key === "alerts") panel.value = key;
});
function changeBasis() {
  if (market.loading.value) return;
  uni.showActionSheet({
    itemList: ["国内金", "伦敦金"],
    success: ({ tapIndex }) => {
      void market.switchBasis(tapIndex === 0 ? "domestic" : "international");
    },
  });
}
const search = ref("");
const filter = ref<HoldingFilter>("all");
const sort = ref<HoldingSort>("newest");
const selectionMode = ref(false);
const selectedIds = ref<string[]>([]);
const disposalTarget = ref<HoldingRecord | null>(null);

const hidden = computed(() => preferences.hideAmounts.value);
const book = computed({
  get: () => preferences.currentBook.value,
  set: (next: string) => preferences.setCurrentBook(next),
});

const pageLockStyle = computed(() => (disposalTarget.value ? "overflow: hidden;" : ""));
const price = computed(() => market.quote.value?.cny_per_gram ?? null);

const FILTERS: { key: HoldingFilter; label: string }[] = [
  { key: "all", label: "全部" },
  { key: "profit", label: "盈利" },
  { key: "loss", label: "亏损" },
];

const SORTS: { key: HoldingSort; label: string }[] = [
  { key: "newest", label: "时间↓" },
  { key: "oldest", label: "时间↑" },
  { key: "heaviest", label: "重量↓" },
  { key: "costliest", label: "总价↓" },
];

const books = computed(() => holdings.document.value.books);

const bookScopedRecords = computed(() => {
  const currentBook = book.value;
  if (!currentBook) return holdings.document.value.records;
  return holdings.document.value.records.filter((record) => record.bookName === currentBook);
});

const panelRecords = computed(() =>
  bookScopedRecords.value
    .filter((record) =>
      panel.value === "alerts" ? record.disposition === "holding" : record.disposition !== "holding",
    )
    .sort((a, b) => (b.disposedAt ?? b.timestamp) - (a.disposedAt ?? a.timestamp)),
);
const visible = computed(() =>
  selectHoldings(holdings.document.value.records, {
    book: book.value,
    search: search.value,
    filter: filter.value,
    sort: sort.value,
    price: price.value,
  }),
);

const overview = computed(() => {
  const holding = bookScopedRecords.value.filter((record) => record.disposition === "holding");
  return aggregateReturn(holding.map(returnInput), price.value);
});

const showSyncBanner = computed(() => {
  if (!session.isLoggedIn.value) return false;
  return (
    sync.status.value === "conflict" ||
    sync.status.value === "error" ||
    sync.status.value === "syncing" ||
    holdings.pendingSync.value
  );
});

function onSearchInput(event: unknown) {
  search.value = (event as { detail?: { value?: string } })?.detail?.value ?? "";
}

function openWorkspaceForCurrentSession() {
  const userID = session.currentUser.value?.id;
  holdings.openWorkspace(userID === undefined ? "guest" : `user:${userID}`);
  const currentBook = preferences.currentBook.value;
  if (currentBook && !holdings.document.value.books.includes(currentBook)) {
    preferences.setCurrentBook("");
  }
}

let lastAutoSyncAt = 0;

async function triggerCloudSync(silent: boolean) {
  if (!session.isLoggedIn.value || sync.isSyncing.value) return;
  lastAutoSyncAt = Date.now();
  await sync.sync();
  if (session.isLoggedIn.value && sync.status.value === "idle") {
    openWorkspaceForCurrentSession();
    if (!silent) uni.showToast({ title: "云端已同步", icon: "success" });
  } else if (!silent) {
    if (sync.status.value === "conflict") {
      uni.showToast({ title: "发现同步冲突，请前往设置处理", icon: "none" });
    } else if (sync.lastError.value) {
      uni.showToast({ title: sync.lastError.value, icon: "none" });
    }
  }
}

function openAdd() {
  navigateToHoldingEdit();
}

function openMarketWithOverlay() {
  preferences.setShowHoldingOverlay(true);
  switchTab("market");
}

function copySummary() {
  const text = formatHoldingsSummaryText(bookScopedRecords.value, book.value, price.value, hidden.value);
  uni.setClipboardData({
    data: text,
    success: () => uni.showToast({ title: "持仓摘要已复制", icon: "success" }),
    fail: () => uni.showToast({ title: "复制失败，请稍后重试", icon: "none" }),
  });
}

function openDisposal(id: string) {
  if (selectionMode.value) {
    toggleSelect(id);
    return;
  }
  disposalTarget.value = holdings.document.value.records.find((record) => record.id === id) ?? null;
}

function openCalendar() {
  switchTab("calendar");
}

function openCalculator() {
  navigateToCalculator();
}

function openDetail(id: string) {
  navigateToHoldingDetail(id);
}

function openSettings() {
  navigateToUserSettings();
}

function isSelected(id: string): boolean {
  return selectedIds.value.some((item) => item.toLowerCase() === id.toLowerCase());
}

function enterSelectionWith(id: string) {
  selectionMode.value = true;
  if (!isSelected(id)) {
    selectedIds.value = [...selectedIds.value, id];
  }
}

function toggleSelect(id: string) {
  selectedIds.value = isSelected(id)
    ? selectedIds.value.filter((item) => item.toLowerCase() !== id.toLowerCase())
    : [...selectedIds.value, id];
}

function toggleSelectAll() {
  const ids = visible.value.map((record) => record.id);
  selectedIds.value = ids.every(isSelected) ? [] : ids;
}

function exitSelection() {
  selectionMode.value = false;
  selectedIds.value = [];
}

function confirmDelete() {
  if (selectedIds.value.length === 0) return;
  const count = selectedIds.value.length;
  uni.showModal({
    title: "删除持仓",
    content: `将删除 ${count} 条记录，关联的赠卖记录也会一并删除。`,
    confirmText: "删除",
    confirmColor: "#FF5D5D",
    success: (result) => {
      if (!result.confirm) return;
      if (!holdings.deleteRecords(selectedIds.value)) {
        uni.showToast({ title: holdings.saveError.value ?? "删除失败", icon: "none" });
        return;
      }
      exitSelection();
      uni.showToast({ title: "已删除", icon: "success" });
    },
  });
}

function moveSelectedTo(targetBook: string) {
  if (selectedIds.value.length === 0 || !targetBook) return;
  if (holdings.moveRecords(selectedIds.value, targetBook)) {
    exitSelection();
    uni.showToast({ title: `已迁移到「${targetBook}」`, icon: "success" });
  } else {
    uni.showToast({ title: holdings.saveError.value ?? "迁移失败", icon: "none" });
  }
}

function createBook(name: string) {
  if (holdings.addBook(name)) {
    book.value = name;
  } else {
    uni.showToast({ title: holdings.saveError.value ?? "创建失败", icon: "none" });
  }
}

function submitDisposal(payload: {
  grams: number;
  proceeds: number;
  kind: HoldingDisposition;
  disposedAt: number;
  counterparty: string;
}) {
  const target = disposalTarget.value;
  if (!target) return;
  const ok = holdings.dispose(
    target.id,
    payload.grams,
    payload.proceeds,
    payload.kind,
    payload.disposedAt,
    payload.counterparty,
    Date.now(),
  );
  if (!ok) {
    uni.showToast({ title: holdings.saveError.value ?? "处置失败", icon: "none" });
    return;
  }
  disposalTarget.value = null;
  uni.showToast({ title: payload.kind === "sold" ? "已记录卖出" : "已记录赠送", icon: "success" });
}

function runAlertMonitor() {
  const quote = market.quote.value;
  if (!quote) return;
  const now = Date.now();
  alerts.setWorkspace(holdings.workspace.value.key);
  alerts.evaluate(holdings.document.value.records, quote.cny_per_gram, now, now);
  for (const event of alerts.pending.value) {
    alerts.acknowledge(event.id, "delivered");
  }
}

let alertTimer: ReturnType<typeof setInterval> | null = null;

onShow(() => {
  openWorkspaceForCurrentSession();
  market.start("holdings");
  alerts.setWorkspace(holdings.workspace.value.key);
  alerts.start("holdings");
  if (alertTimer) clearInterval(alertTimer);
  runAlertMonitor();
  alertTimer = setInterval(runAlertMonitor, 3000);

  if (
    session.isLoggedIn.value &&
    !sync.isSyncing.value &&
    sync.status.value !== "conflict" &&
    (holdings.pendingSync.value || Date.now() - lastAutoSyncAt > 30_000)
  ) {
    void triggerCloudSync(true);
  }
});

onHide(() => {
  market.stop("holdings");
  alerts.stop("holdings");
  if (alertTimer) {
    clearInterval(alertTimer);
    alertTimer = null;
  }
});
</script>

<template>
  <page-meta :page-style="pageLockStyle" />
  <view class="page-container page-body" :style="insets">
    <HoldingsOverviewBar
      :show-sync-banner="showSyncBanner"
      :sync-status="sync.status.value"
      :conflict-count="sync.conflicts.value.length"
      :sync-error="sync.lastError.value"
      :overview="overview"
      :panel-open="panel === 'books'"
      :price="price"
      :basis="market.basis.value"
      @toggle-books="togglePanel('books')"
      @change-basis="changeBasis"
      :hidden="hidden"
      :book="book"
      :books="books"
      @sync-now="triggerCloudSync(false)"
      @open-settings="openSettings"
      @toggle-hidden="preferences.toggleHideAmounts()"
      @copy-summary="copySummary"
      @select-book="
        book = $event;
        panel = null;
      "
      @create-book="createBook"
    />

    <view class="gold-shortcuts">
      <view class="gold-shortcut" @tap="openCalculator"
        ><view class="gold-shortcut-icon"><GoldIcon name="calculator" /></view>算一算</view
      >
      <view
        class="gold-shortcut"
        :class="{ 'gold-shortcut-on': panel === 'insights' }"
        @tap="togglePanel('insights')"
        ><view class="gold-shortcut-icon"><GoldIcon name="pie" /></view>持仓分析</view
      >
      <view class="gold-shortcut" :class="{ 'gold-shortcut-on': panel === 'history' }" @tap="togglePanel('history')"
        ><view class="gold-shortcut-icon"><GoldIcon name="history" /></view>赠卖记录</view
      >
      <view class="gold-shortcut" :class="{ 'gold-shortcut-on': panel === 'alerts' }" @tap="togglePanel('alerts')"
        ><view class="gold-shortcut-icon"><GoldIcon name="bell" /></view>价格提醒</view
      >
    </view>
    <view v-if="panel === 'alerts' || panel === 'history'" class="gold-card">
      <view class="gold-row"
        ><text>{{ panel === "alerts" ? "选择持仓设置提醒" : "赠卖记录" }}</text
        ><text class="panel-link" @tap="panel = null">收起</text></view
      >
      <text v-if="!panelRecords.length" class="gold-hint">{{
        panel === "alerts" ? "暂无持仓，记一笔后可添加提醒" : "暂无赠卖记录"
      }}</text>
      <view
        v-for="item in panelRecords"
        :key="item.id"
        class="gold-field-row"
        @tap="navigateToHoldingDetail(item.id, panel === 'alerts')"
      >
        <text>{{ displayName(item) }} · {{ formatGrams(item.grams, hidden) }}</text>
        <text class="panel-link" v-if="panel === 'alerts'"
          >{{ item.alerts?.length ? "管理提醒" : "添加提醒" }} ›</text
        >
        <text v-else
          >{{ item.disposition === "sold" ? "卖出 " + formatMoney(item.disposalAmount, hidden) : "赠送" }} ›</text
        >
      </view>
    </view>
    <GoldVaultCard
      :expanded="panel === 'vault'"
      @toggle="togglePanel('vault')"
      :records="bookScopedRecords"
      :hide-amounts="hidden"
      @add="openAdd"
    />

    <HoldingsInsightsCard
      v-if="panel === 'insights'"
      :records="bookScopedRecords"
      :price="price"
      :hide-amounts="hidden"
      @open-market-overlay="openMarketWithOverlay"
    />

    <view class="gold-row list-heading">
      <view
        >持仓明细 <text class="panel-link">{{ hidden ? "••" : visible.length }} 笔</text></view
      >
      <view class="gold-actions panel-link" @tap="filtersOpen = !filtersOpen"
        >{{ filtersOpen ? "收起" : search || filter !== "all" || sort !== "newest" ? "已筛选" : "筛选" }}
        <GoldIcon name="sliders"
      /></view>
    </view>
    <view class="gold-card" v-if="filtersOpen">
      <view class="holdings-search">
        <input
          class="holdings-search-field"
          :value="search"
          placeholder="搜索品牌或备注"
          placeholder-class="holdings-placeholder"
          @input="onSearchInput"
        />
        <view class="gold-capsule" @tap="selectionMode = true">批量管理</view>
      </view>

      <view class="holdings-filters">
        <view
          v-for="item in FILTERS"
          :key="item.key"
          class="gold-capsule holdings-filter-chip"
          :class="{ 'gold-capsule-active': filter === item.key }"
          @tap="filter = item.key"
        >
          {{ item.label }}
        </view>
      </view>
      <view class="holdings-filters">
        <view
          v-for="item in SORTS"
          :key="item.key"
          class="gold-capsule holdings-filter-chip"
          :class="{ 'gold-capsule-active': sort === item.key }"
          @tap="sort = item.key"
        >
          {{ item.label }}
        </view>
      </view>
    </view>

    <HoldingsBatch
      v-if="selectionMode"
      :books="books"
      :count="selectedIds.length"
      @all="toggleSelectAll"
      @exit="exitSelection"
      @delete="confirmDelete"
      @move="moveSelectedTo"
    />
    <view v-if="holdings.saveError.value" class="holdings-error">
      <text class="gold-hint gold-error">{{ holdings.saveError.value }}</text>
    </view>

    <view v-if="visible.length === 0" class="holdings-empty">
      <text class="gold-hint">
        {{
          holdings.document.value.records.length === 0
            ? "还没有持仓记录，点击下方加号开始记金。"
            : "当前筛选条件下没有记录。"
        }}
      </text>
    </view>

    <view v-else>
      <HoldingCard
        v-for="record in visible"
        :key="record.id"
        :record="record"
        :managing="filtersOpen && !selectionMode"
        :price="price"
        :hidden="hidden"
        :selected="isSelected(record.id)"
        @select="enterSelectionWith"
        @detail="selectionMode ? toggleSelect($event) : openDetail($event)"
        @dispose="openDisposal"
      />
      <view v-if="!selectionMode" class="holdings-select-hint" @tap="selectionMode = true">
        <text class="gold-hint">长按进入批量管理，点筛选可赠卖</text>
      </view>
    </view>

    <view class="holdings-entries">
      <view class="gold-capsule" @tap="openCalendar">攒金日历</view>
      <view class="gold-capsule" @tap="openAdd">＋ 记一笔</view>
    </view>

    <DisposeHolding
      :record="disposalTarget"
      :now="Date.now()"
      @cancel="disposalTarget = null"
      @submit="submitDisposal"
    />

    <GoldTabBar active="holdings" add-enabled />
  </view>
</template>

<style scoped>
.list-heading {
  font-size: var(--gold-font-32);
  font-weight: var(--gold-weight-semibold);
  min-height: 68rpx;
}
.panel-link {
  color: var(--gold-muted);
  font-size: var(--gold-font-24);
  font-weight: var(--gold-weight-normal);
}

.holdings-search {
  display: flex;
  align-items: center;
  gap: var(--gold-space-14);
}

.holdings-search-field {
  flex: 1;
  height: var(--gold-input-h);
  background: var(--gold-color-surface-elevated);
  border: var(--gold-border-card);
  border-radius: var(--gold-radius-input);
  padding: 0 var(--gold-space-24);
  font-size: var(--gold-font-28);
  color: var(--gold-color-text-primary);
}

.holdings-placeholder {
  color: var(--gold-color-text-faint);
}

.holdings-filters {
  display: flex;
  flex-wrap: wrap;
  gap: var(--gold-space-10);
  margin-top: var(--gold-space-18);
}

.holdings-filter-chip {
  padding: var(--gold-space-10) var(--gold-space-20);
  font-size: var(--gold-font-24);
}

.holdings-entries {
  display: flex;
  flex-wrap: wrap;
  gap: var(--gold-space-12);
  margin-bottom: var(--gold-space-16);
}

.holdings-select-hint {
  margin-bottom: var(--gold-space-8);
}

.holdings-empty {
  padding: var(--gold-space-64) 0;
  text-align: center;
}

.holdings-error {
  margin-bottom: var(--gold-space-16);
}

.gold-error {
  color: var(--gold-color-up);
}
</style>
