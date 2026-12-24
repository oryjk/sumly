<script setup lang="ts">
/**
 * 买前计算器与情景测算。
 * 沿用持仓收益内核，自动打开当前登录/游客工作区与行情订阅，支持一键保存为对应账本持仓。
 */
import { computed, ref } from "vue";
import { onHide, onShow } from "@dcloudio/uni-app";
import { ASSET_TYPES, createDraft, draftToRecord } from "@/utils/holdings/draft";
import { scenarioPrices, scenarioReturn } from "@/utils/holdings/scenario";
import { estimateBreakdown } from "@/utils/holdings/breakdown";
import { formatMoney, formatPercent, formatSignedMoney } from "@/utils/holdings/presentation";
import { useHoldingsStore } from "@/stores/holdings";
import { useMarketStore } from "@/stores/market";
import { usePreferencesStore } from "@/stores/preferences";
import { getSession } from "@/utils/sessionBridge";
import { DEFAULT_BOOK } from "@/types/holdings";
import PurchaseFields from "./components/PurchaseFields.vue";
import RecoveryFields from "./components/RecoveryFields.vue";
import ProfitBreakdown from "./components/ProfitBreakdown.vue";

const holdings = useHoldingsStore();
const market = useMarketStore();
const preferences = usePreferencesStore();
const session = getSession();

const draft = ref(createDraft());
const selectedBook = ref<string>(DEFAULT_BOOK);
const customPrice = ref("");
const expanded = ref<string | null>(null);
const saving = ref(false);

const marketPrice = computed(() => market.quote.value?.cny_per_gram ?? null);
const books = computed(() => holdings.document.value.books);

/** 用户输入的参考价；未填时用当前报价。 */
const activePrice = computed(() => {
  const typed = Number(customPrice.value.trim());
  if (customPrice.value.trim() !== "" && Number.isFinite(typed) && typed > 0) return typed;
  return marketPrice.value;
});

const result = computed(() => {
  const input = draft.value.input();
  if (!input) return null;
  return scenarioReturn(input, activePrice.value);
});

const breakdown = computed(() => {
  const input = draft.value.input();
  if (!input || activePrice.value === null) return null;
  return estimateBreakdown([input], activePrice.value);
});

const scenarios = computed(() => {
  const base = activePrice.value;
  if (base === null) return [];
  const input = draft.value.input();
  return scenarioPrices(base).map((item) => ({
    ...item,
    result: input ? scenarioReturn(input, item.price) : null,
  }));
});

const trendClass = computed(() => {
  const profit = result.value?.profit;
  if (profit === null || profit === undefined || profit === 0) return "";
  return profit > 0 ? "gold-up" : "gold-down";
});

const canSave = computed(() => !saving.value && draft.value.input() !== null);

function readValue(event: unknown): string {
  return (event as { detail?: { value?: string } })?.detail?.value ?? "";
}

function onPriceInput(event: unknown) {
  customPrice.value = readValue(event);
}

function fillMarketPriceToPurchase() {
  if (marketPrice.value === null) return;
  draft.value.priceText = marketPrice.value.toFixed(2);
}

/** 把测算结果保存为一条持仓记录。 */
function saveAsHolding() {
  if (saving.value) return;
  const input = draft.value.input();
  if (!input) {
    uni.showToast({ title: "请先完善克数与购入单价", icon: "none" });
    return;
  }
  saving.value = true;
  try {
    const userID = session.currentUser.value?.id;
    holdings.openWorkspace(userID === undefined ? "guest" : `user:${userID}`);
    const now = Date.now();
    const record = draftToRecord(draft.value, null, now);
    record.unitPriceCNY = input.unitPrice;
    record.bookName = selectedBook.value.trim() || DEFAULT_BOOK;
    const ok = holdings.mutate((current) => ({
      ...current,
      books: current.books.includes(record.bookName) ? current.books : [...current.books, record.bookName],
      records: [...current.records, record],
    }));
    if (!ok) {
      uni.showToast({ title: holdings.saveError.value ?? "保存失败", icon: "none" });
      return;
    }
    uni.showToast({ title: `已保存到「${record.bookName}」`, icon: "success" });
    setTimeout(() => uni.navigateBack(), 600);
  } finally {
    saving.value = false;
  }
}

onShow(() => {
  const userID = session.currentUser.value?.id;
  holdings.openWorkspace(userID === undefined ? "guest" : `user:${userID}`);
  const prefBook = preferences.currentBook.value;
  selectedBook.value =
    prefBook && holdings.document.value.books.includes(prefBook)
      ? prefBook
      : holdings.document.value.books[0] ?? DEFAULT_BOOK;
  market.start("holdings");
});

onHide(() => {
  market.stop("holdings");
});
</script>

<template>
  <view class="page-container calculator-page">
    <text class="calculator-title">买前计算器</text>

    <view class="gold-card">
      <view class="calculator-card-head">
        <text class="gold-card-title calculator-card-title">参考行情</text>
        <text
          v-if="marketPrice !== null"
          class="calculator-fill-link"
          @tap="fillMarketPriceToPurchase"
        >
          填入购入单价
        </text>
      </view>
      <view class="calculator-price-row">
        <text class="calculator-price-label">自定义参考价（元/克）</text>
        <input
          class="calculator-price-input"
          type="digit"
          :value="customPrice"
          placeholder="留空用当前报价"
          placeholder-class="calculator-placeholder"
          @input="onPriceInput"
        />
      </view>
      <text class="gold-hint">
        当前行情 {{ marketPrice === null ? "暂无报价" : `${formatMoney(marketPrice, false)} 元/克` }}
      </text>
    </view>

    <view class="gold-card">
      <text class="gold-card-title">资产类型与目标账本</text>
      <view class="calculator-chips">
        <view
          v-for="item in ASSET_TYPES"
          :key="item"
          class="gold-capsule calculator-chip"
          :class="{ 'gold-capsule-active': draft.assetType === item }"
          @tap="draft.assetType = item"
        >
          {{ item }}
        </view>
      </view>
      <view class="calculator-book-row">
        <text class="calculator-book-label">保存至账本</text>
        <scroll-view scroll-x class="calculator-books-scroll" :show-scrollbar="false">
          <view class="calculator-books-inner">
            <view
              v-for="bookItem in books"
              :key="bookItem"
              class="gold-capsule calculator-chip"
              :class="{ 'gold-capsule-active': selectedBook === bookItem }"
              @tap="selectedBook = bookItem"
            >
              {{ bookItem }}
            </view>
          </view>
        </scroll-view>
      </view>
    </view>

    <view class="gold-card">
      <text class="gold-card-title">购入参数</text>
      <PurchaseFields :draft="draft" />
    </view>

    <view class="gold-card">
      <text class="gold-card-title">回收参数</text>
      <RecoveryFields :draft="draft" />
    </view>

    <view v-if="result" class="gold-card">
      <text class="gold-card-title">测算结果</text>
      <view class="calculator-highlight">
        <view class="calculator-highlight-col">
          <text class="calculator-highlight-label">预计真实盈亏</text>
          <text class="calculator-profit" :class="trendClass">
            {{ formatSignedMoney(result.profit, false) }}
          </text>
          <text class="calculator-percent" :class="trendClass">
            {{ formatPercent(result.profitPercent, false) }}
          </text>
        </view>
        <view class="calculator-highlight-col calculator-highlight-right">
          <text class="calculator-highlight-label">保本金价</text>
          <text class="calculator-breakeven">{{ formatMoney(result.breakEvenPrice, false) }}</text>
          <text class="calculator-unit">元/克</text>
        </view>
      </view>

      <view class="gold-field-row">
        <text class="gold-field-label">总投入</text>
        <text class="gold-field-value">{{ formatMoney(result.totalCost, false) }}</text>
      </view>
      <view class="gold-field-row">
        <text class="gold-field-label">综合单价</text>
        <text class="gold-field-value">{{ formatMoney(result.comprehensiveUnitCost, false) }} 元/克</text>
      </view>
      <view class="gold-field-row">
        <text class="gold-field-label">预计到手</text>
        <text class="gold-field-value">{{ formatMoney(result.proceeds, false) }}</text>
      </view>
      <view v-if="result.requiredRisePercent !== null" class="gold-field-row">
        <text class="gold-field-label">距保本还需涨幅</text>
        <text class="gold-field-value">{{ formatPercent(result.requiredRisePercent, false) }}</text>
      </view>
    </view>

    <view v-if="scenarios.length > 0" class="gold-card">
      <text class="gold-card-title">情景测算</text>
      <text class="gold-hint">仅按不同金价推演，不会修改已有记录。</text>
      <view v-for="item in scenarios" :key="item.label" class="calculator-scenario">
        <text class="calculator-scenario-label">{{ item.label }}</text>
        <text class="calculator-scenario-price">{{ formatMoney(item.price, false) }} 元/克</text>
        <text
          class="calculator-scenario-profit"
          :class="(item.result?.profit ?? 0) >= 0 ? 'gold-up' : 'gold-down'"
        >
          {{ item.result ? formatSignedMoney(item.result.profit, false) : "--" }}
        </text>
      </view>
    </view>

    <view v-if="breakdown" class="gold-card">
      <text class="gold-card-title">盈亏拆解</text>
      <ProfitBreakdown
        :breakdown="breakdown"
        :expanded="expanded"
        @toggle="expanded = expanded === $event ? null : $event"
      />
    </view>

    <button
      class="gold-primary-button calculator-save"
      :class="{ 'calculator-save-disabled': !canSave }"
      :disabled="!canSave"
      @tap="saveAsHolding"
    >
      {{ saving ? "保存中…" : `一键保存至「${selectedBook}」` }}
    </button>
  </view>
</template>

<style scoped>
.calculator-page {
  padding-bottom: var(--gold-space-64);
}

.calculator-title {
  display: block;
  font-size: var(--gold-font-40);
  font-weight: var(--gold-weight-extrabold);
  color: var(--gold-color-text-primary);
  padding: var(--gold-space-24) 0 var(--gold-space-20);
}

.calculator-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: var(--gold-space-14);
}

.calculator-card-title {
  margin-bottom: 0;
}

.calculator-fill-link {
  font-size: var(--gold-font-24);
  color: var(--gold-color-accent);
  font-weight: var(--gold-weight-semibold);
}

.calculator-price-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--gold-space-12);
}

.calculator-price-label {
  font-size: var(--gold-font-26);
  color: var(--gold-color-text-muted);
}

.calculator-price-input {
  width: 240rpx;
  height: var(--gold-input-h);
  background: var(--gold-color-surface-elevated);
  border: var(--gold-border-card);
  border-radius: var(--gold-radius-input);
  padding: 0 var(--gold-space-20);
  font-size: var(--gold-font-28);
  color: var(--gold-color-text-primary);
  text-align: right;
}

.calculator-placeholder {
  color: var(--gold-color-text-faint);
}

.calculator-chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--gold-space-10);
  margin-bottom: var(--gold-space-16);
}

.calculator-chip {
  padding: var(--gold-space-10) var(--gold-space-20);
  font-size: var(--gold-font-24);
}

.calculator-book-row {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-10);
}

.calculator-book-label {
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-muted);
}

.calculator-books-scroll {
  width: 100%;
  white-space: nowrap;
}

.calculator-books-inner {
  display: inline-flex;
  gap: var(--gold-space-10);
}

.calculator-highlight {
  display: flex;
  justify-content: space-between;
  padding: var(--gold-space-20);
  border-radius: var(--gold-radius-sm);
  background: var(--gold-color-bg);
  border: var(--gold-border-card);
  margin-bottom: var(--gold-space-14);
}

.calculator-highlight-col {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-6);
}

.calculator-highlight-right {
  align-items: flex-end;
}

.calculator-highlight-label {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-muted);
}

.calculator-profit {
  font-size: var(--gold-font-36);
  font-weight: var(--gold-weight-extrabold);
}

.calculator-percent {
  font-size: var(--gold-font-22);
}

.calculator-breakeven {
  font-size: var(--gold-font-34);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-accent);
}

.calculator-unit {
  font-size: var(--gold-font-20);
  color: var(--gold-color-text-faint);
}

.calculator-scenario {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  padding: var(--gold-space-14) 0;
  border-bottom: var(--gold-border-divider);
}

.calculator-scenario-label {
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-muted);
  width: 100rpx;
}

.calculator-scenario-price {
  flex: 1;
  font-size: var(--gold-font-26);
  color: var(--gold-color-text-primary);
}

.calculator-scenario-profit {
  font-size: var(--gold-font-26);
  font-weight: var(--gold-weight-bold);
}

.calculator-save {
  margin-top: var(--gold-space-32);
}

.calculator-save-disabled {
  opacity: 0.45;
}

.gold-up {
  color: var(--gold-color-up);
}

.gold-down {
  color: var(--gold-color-down);
}
</style>
