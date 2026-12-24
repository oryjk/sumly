<script setup lang="ts">
import GoldIcon from "@/components/GoldIcon/GoldIcon.vue";
/**
 * 持仓页头部编排组件：云同步状态/冲突横幅、持仓总览卡与多账本切换/新建条。
 * 纯展示 + 意图 emit，不直接访问 API 或认证存储。
 */
import { computed, ref } from "vue";
import { formatGrams, formatMoney, formatPercent, formatSignedMoney } from "@/utils/holdings/presentation";
import type { GoldPortfolioReturn } from "@/utils/holdings/returns";
import type { SyncStatus } from "@/stores/holdingsSync";

const props = defineProps<{
  showSyncBanner: boolean;
  syncStatus: SyncStatus;
  conflictCount: number;
  syncError: string | null;
  panelOpen: boolean;
  price: number | null;
  basis: string;
  overview: GoldPortfolioReturn | null;
  hidden: boolean;
  book: string;
  books: string[];
}>();

const emit = defineEmits<{
  (e: "toggle-books"): void;
  (e: "change-basis"): void;
  (e: "sync-now"): void;
  (e: "open-settings"): void;
  (e: "toggle-hidden"): void;
  (e: "copy-summary"): void;
  (e: "select-book", book: string): void;
  (e: "create-book", name: string): void;
}>();

const showBookInput = ref(false);
const newBookName = ref("");

const trendClass = computed(() => {
  const profit = props.overview?.profit;
  if (props.hidden || profit === null || profit === undefined || profit === 0) return "";
  return profit > 0 ? "gold-up" : "gold-down";
});

function onBookNameInput(event: unknown) {
  newBookName.value = (event as { detail?: { value?: string } })?.detail?.value ?? "";
}

function submitCreateBook() {
  const name = newBookName.value.trim();
  if (!name) return;
  emit("create-book", name);
  newBookName.value = "";
  showBookInput.value = false;
}
</script>

<template>
  <view class="overview-section">
    <view v-if="showSyncBanner" class="sync-banner" :class="`sync-banner-${syncStatus}`">
      <view class="sync-banner-copy">
        <text v-if="syncStatus === 'conflict'" class="sync-banner-text">
          云同步发现 {{ conflictCount }} 处冲突，请前往设置处理
        </text>
        <text v-else-if="syncStatus === 'error'" class="sync-banner-text">
          同步暂未完成：{{ syncError ?? "网络异常" }}
        </text>
        <text v-else-if="syncStatus === 'syncing'" class="sync-banner-text"> 正在与云端同步持仓… </text>
        <text v-else class="sync-banner-text"> 有本地修改待同步到云端 </text>
      </view>
      <view class="sync-banner-actions">
        <text v-if="syncStatus === 'conflict'" class="sync-banner-btn" @tap="emit('open-settings')"> 去设置 </text>
        <template v-else-if="syncStatus !== 'syncing'">
          <text class="sync-banner-btn" @tap="emit('sync-now')">立即同步</text>
          <text class="sync-banner-link" @tap="emit('open-settings')">设置</text>
        </template>
      </view>
    </view>

    <view class="gold-page-head">
      <text class="gold-page-title">我的黄金</text>
      <view class="book-link" @tap="emit('toggle-books')">{{ book || "全部账本" }} ﹀</view>
    </view>
    <view v-if="panelOpen">
      <view class="holdings-toolbar">
        <scroll-view scroll-x class="holdings-books" :show-scrollbar="false">
          <view class="holdings-books-inner">
            <view
              class="gold-capsule"
              :class="{ 'gold-capsule-active': book === '' }"
              @tap="emit('select-book', '')"
            >
              全部
            </view>
            <view
              v-for="item in books"
              :key="item"
              class="gold-capsule"
              :class="{ 'gold-capsule-active': book === item }"
              @tap="emit('select-book', item)"
            >
              {{ item }}
            </view>
            <view class="gold-capsule" @tap="showBookInput = true">＋ 新建</view>
          </view>
        </scroll-view>
      </view>

      <view v-if="showBookInput" class="gold-card holdings-book-create">
        <input
          class="holdings-book-input"
          :value="newBookName"
          placeholder="输入新账本名称"
          placeholder-class="holdings-book-placeholder"
          @input="onBookNameInput"
        />
        <view class="holdings-book-actions">
          <button class="gold-plain-button holdings-book-action" @tap="showBookInput = false">取消</button>
          <button class="gold-primary-button holdings-book-action" @tap="submitCreateBook">创建</button>
        </view>
      </view>

      <view class="holdings-toolbar book-link" @tap="emit('copy-summary')">复制持仓摘要</view>
    </view>
    <view class="gold-card holdings-overview">
      <view class="gold-row holdings-overview-label">
        <view
          class="holdings-overview-ops"
          role="button"
          :aria-label="hidden ? '显示金额' : '隐藏金额'"
          @tap="emit('toggle-hidden')"
          >预计到手 (元) <view class="eye"><GoldIcon :name="hidden ? 'hidden' : 'eye'" /></view
        ></view>
        <view @tap="emit('change-basis')"
          >{{ basis === "domestic" ? "国内金" : "伦敦金" }} {{ formatMoney(price, false) }} ﹀</view
        >
      </view>
      <view class="holdings-total">{{ formatMoney(overview?.proceeds ?? null, hidden) }}</view>
      <view class="holdings-overview-row">
        <text class="holdings-overview-label">持有盈亏</text>
        <text class="holdings-overview-profit" :class="trendClass">
          {{ formatSignedMoney(overview?.profit ?? null, hidden) }}
          <text class="holdings-overview-percent">{{ formatPercent(overview?.profitPercent, hidden) }}</text>
        </text>
      </view>
      <view class="holdings-facts">
        <view
          ><text class="holdings-overview-label">总持有</text
          ><view class="holdings-overview-value">{{ formatGrams(overview?.grams ?? null, hidden) }}</view></view
        >
        <view
          ><text class="holdings-overview-label">累计投入</text
          ><view class="holdings-overview-value">{{ formatMoney(overview?.totalCost ?? null, hidden) }}</view></view
        >
        <view
          ><text class="holdings-overview-label">保本价 / 克</text
          ><view class="holdings-overview-value">{{
            formatMoney(overview?.breakEvenPrice ?? null, hidden)
          }}</view></view
        >
      </view>
    </view>
  </view>
</template>

<style scoped>
.sync-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--gold-space-12);
  padding: var(--gold-space-16) var(--gold-space-20);
  margin-bottom: var(--gold-space-20);
  border-radius: var(--gold-radius-sm);
  background: var(--gold-color-surface);
  border: var(--gold-border-card);
}

.sync-banner-conflict {
  background: var(--gold-color-up-bg);
  border-color: var(--gold-color-up);
}

.sync-banner-error {
  background: var(--gold-color-warm-bg);
  border-color: var(--gold-color-temp-warm);
}

.sync-banner-copy {
  flex: 1;
  min-width: 0;
}

.sync-banner-text {
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-primary);
}

.sync-banner-actions {
  display: flex;
  align-items: center;
  gap: var(--gold-space-12);
  flex-shrink: 0;
}

.sync-banner-btn {
  padding: var(--gold-space-8) var(--gold-space-16);
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-accent);
  color: var(--gold-color-on-accent);
  font-size: var(--gold-font-22);
  font-weight: var(--gold-weight-bold);
}

.sync-banner-link {
  font-size: var(--gold-font-22);
  color: var(--gold-color-accent-soft);
}

.book-link {
  max-width: 54%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--gold-service-text);
  font-size: var(--gold-font-26);
  padding: var(--gold-space-16) 0;
}
.eye {
  font-size: var(--gold-font-40);
}
.holdings-overview {
  margin-bottom: 0;
}
.holdings-total {
  color: var(--gold-color-accent);
  margin-top: var(--gold-space-14);
  font-size: var(--gold-font-display);
  font-weight: var(--gold-weight-bold);
  line-height: var(--gold-leading-snug);
  overflow-wrap: anywhere;
}

.holdings-facts {
  display: grid;
  grid-template-columns: 1fr 1.45fr 1fr;
  gap: var(--gold-space-12);
  padding-top: var(--gold-space-22);
  border-top: var(--gold-border-card);
  margin-top: var(--gold-space-12);
  overflow-wrap: anywhere;
}

.holdings-facts > view:last-child {
  text-align: right;
}

.holdings-overview-ops {
  display: flex;
  align-items: center;
  gap: var(--gold-space-10);
}

.holdings-overview-row {
  display: flex;
  gap: var(--gold-space-14);
  align-items: baseline;
  padding: var(--gold-space-12) 0;
}

.holdings-overview-label {
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-muted);
}

.holdings-overview-value {
  font-size: var(--gold-font-28);
  margin-top: var(--gold-space-6);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-text-primary);
}

.holdings-overview-profit {
  font-size: var(--gold-font-32);
  font-weight: var(--gold-weight-bold);
}

.holdings-overview-percent {
  font-size: var(--gold-font-22);
  font-weight: var(--gold-weight-normal);
  margin-left: var(--gold-space-10);
}

.holdings-toolbar {
  margin-bottom: var(--gold-space-16);
}

.holdings-books-inner {
  display: inline-flex;
  gap: var(--gold-space-12);
  padding-bottom: var(--gold-space-8);
}

.holdings-book-create {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-16);
}

.holdings-book-input {
  height: var(--gold-input-h);
  background: var(--gold-color-surface-elevated);
  border: var(--gold-border-card);
  border-radius: var(--gold-radius-input);
  padding: 0 var(--gold-space-24);
  font-size: var(--gold-font-28);
  color: var(--gold-color-text-primary);
}

.holdings-book-placeholder {
  color: var(--gold-color-text-faint);
}

.holdings-book-actions {
  display: flex;
  gap: var(--gold-space-16);
}

.holdings-book-action {
  flex: 1;
  margin: 0;
  padding: var(--gold-space-18) 0;
  font-size: var(--gold-font-28);
}

.gold-up {
  color: var(--gold-color-up);
}

.gold-down {
  color: var(--gold-color-down);
}
</style>
