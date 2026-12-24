<script setup lang="ts">
/**
 * 添加 / 编辑持仓。
 *
 * 关键约束：
 * - 支持 5 类资产形态（金条 / 金豆 / 金饰 / 积存金 / 其他）及差异化提示；
 * - 接入当前账本选择；
 * - 选历史日期只用该交易日收盘价，休市显示缺失，不用现价顶替；
 * - 用户手动输入价格后，晚到的异步响应不得覆盖（由 purchaseReference 代际保护）；
 * - 编辑保留原 id、创建时间与处置关联。
 */
import { computed, ref } from "vue";
import { onLoad } from "@dcloudio/uni-app";
import { ASSET_TYPES, createDraft, draftFromRecord, draftToRecord } from "@/utils/holdings/draft";
import { assetFormProfile } from "@/utils/holdings/assetProfile";
import { calculateReturn } from "@/utils/holdings/returns";
import { formatMoney } from "@/utils/holdings/presentation";
import { useHoldingsStore } from "@/stores/holdings";
import { useMarketStore } from "@/stores/market";
import { usePreferencesStore } from "@/stores/preferences";
import { getSession } from "@/utils/sessionBridge";
import { createPurchaseReference } from "@/stores/purchaseReference";
import { GRAMS_PER_TROY_OUNCE } from "@/types/market";
import { DEFAULT_BOOK, type HoldingRecord } from "@/types/holdings";
import PurchaseFields from "./components/PurchaseFields.vue";
import RecoveryFields from "./components/RecoveryFields.vue";

const holdings = useHoldingsStore();
const market = useMarketStore();
const preferences = usePreferencesStore();

const draft = ref(createDraft());
const existing = ref<HoldingRecord | null>(null);
const selectedBook = ref<string>(DEFAULT_BOOK);
const selectedDay = ref(Date.now());
const saving = ref(false);

const price = computed(() => market.quote.value?.cny_per_gram ?? null);
const books = computed(() => holdings.document.value.books);
const profile = computed(() => assetFormProfile(draft.value.assetType));

const selectedDayText = computed(() => {
  const d = new Date(selectedDay.value);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
});

/** 参考价模型：手动输入与异步响应隔离由它内部保证。 */
const reference = createPurchaseReference({
  basis: "international",
  now: () => Date.now(),
  getCachedDaily: async () => null,
  getDaily: async () => {
    const rate = market.quote.value?.usd_cny ?? 0;
    if (rate <= 0) return [];
    const factor = GRAMS_PER_TROY_OUNCE / rate;
    return market.points.value
      .filter((point) => point.source !== "usgs")
      .map((point) => ({
        date: new Date(point.time).toISOString().slice(0, 10),
        close: point.price * factor,
      }));
  },
  getQuote: async () => {
    const quote = market.quote.value;
    if (!quote) throw new Error("暂无报价");
    return { cny_per_gram: quote.cny_per_gram, usd_cny: quote.usd_cny };
  },
  getCachedQuote: async () => {
    const quote = market.quote.value;
    return quote ? { cny_per_gram: quote.cny_per_gram, usd_cny: quote.usd_cny } : null;
  },
});

const preview = computed(() => {
  const input = draft.value.input();
  if (!input) return null;
  return calculateReturn(input, price.value);
});

const canSave = computed(() => draft.value.input() !== null && !saving.value);

const referenceHint = computed(() => {
  if (reference.issue.value === "missingDay") return "该日期休市或无收盘价，请手动填写买入价";
  if (reference.issue.value === "missingExchangeRate") return "缺少有效汇率，无法折算国际历史价，请手动填写";
  if (reference.issue.value === "unavailable") return "参考价暂不可用，可手动填写";
  if (reference.loading.value) return "正在获取参考价…";
  const value = reference.reference.value;
  if (!value) return "";
  return value.historical
    ? `参考价 ${formatMoney(value.price, false)} 元/克（该交易日收盘价折算）`
    : `参考价 ${formatMoney(value.price, false)} 元/克（当前报价）`;
});

function readValue(event: unknown): string {
  return (event as { detail?: { value?: string } })?.detail?.value ?? "";
}

function onPriceInput(event: unknown) {
  const value = readValue(event);
  draft.value.priceText = value;
  reference.editPrice(value);
}

function onTotalInput(event: unknown) {
  draft.value.totalText = readValue(event);
}

function onBrandInput(event: unknown) {
  draft.value.brand = readValue(event);
}

function onChannelInput(event: unknown) {
  draft.value.channel = readValue(event);
}

function onNoteInput(event: unknown) {
  draft.value.note = readValue(event);
}

function setAssetType(value: string) {
  draft.value.assetType = value;
  if (value === "积存金" && !existing.value && draft.value.laborText.trim() === "") {
    draft.value.laborText = "";
  }
}

function parseDateValue(raw: string): number | null {
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [y, m, d] = trimmed.split("-").map(Number);
    return Date.UTC(y, m - 1, d, 12, 0, 0);
  }
  const numeric = Number(trimmed);
  return Number.isFinite(numeric) ? numeric : null;
}

function onDayChange(event: unknown) {
  const parsed = parseDateValue(readValue(event));
  if (parsed === null) return;
  selectedDay.value = parsed;
  void reference.selectDate(parsed);
  void reference.load(Date.now());
}

function loadReference() {
  void reference.selectDate(selectedDay.value);
  void reference.load(Date.now());
}

function useReferencePrice() {
  reference.useReference();
  draft.value.priceText = reference.priceText.value;
}

function save() {
  if (saving.value) return;
  const input = draft.value.input();
  if (!input) {
    uni.showToast({ title: "请检查表单填写", icon: "none" });
    return;
  }
  saving.value = true;
  try {
    const record = draftToRecord(draft.value, existing.value, Date.now());
    record.timestamp = selectedDay.value;
    record.bookName = selectedBook.value.trim() || DEFAULT_BOOK;
    const ok = holdings.mutate((current) => {
      const exists = current.records.some((item) => item.id === record.id);
      return {
        ...current,
        books: current.books.includes(record.bookName) ? current.books : [...current.books, record.bookName],
        records: exists
          ? current.records.map((item) => (item.id === record.id ? record : item))
          : [...current.records, record],
      };
    });
    if (!ok) {
      uni.showToast({ title: holdings.saveError.value ?? "保存失败", icon: "none" });
      return;
    }
    uni.showToast({ title: "已保存", icon: "success" });
    setTimeout(() => uni.navigateBack(), 500);
  } finally {
    saving.value = false;
  }
}

onLoad((options) => {
  const userID = getSession().currentUser.value?.id;
  holdings.openWorkspace(userID === undefined ? "guest" : `user:${userID}`);
  market.start("market");

  const id = options?.id;
  if (typeof id === "string" && id) {
    const found = holdings.document.value.records.find(
      (item) => item.id.toLowerCase() === id.toLowerCase(),
    );
    if (found) {
      existing.value = found;
      draft.value = draftFromRecord(found);
      selectedBook.value = found.bookName;
      selectedDay.value = found.timestamp;
      reference.editPrice(String(found.unitPriceCNY));
      return;
    }
  }

  const prefBook = preferences.currentBook.value;
  selectedBook.value =
    prefBook && holdings.document.value.books.includes(prefBook)
      ? prefBook
      : holdings.document.value.books[0] ?? DEFAULT_BOOK;
  loadReference();
});
</script>

<template>
  <view class="page-container edit-page">
    <text class="edit-page-title">{{ existing ? "编辑持仓" : "添加黄金" }}</text>

    <view class="gold-card">
      <text class="gold-card-title">资产类型与账本</text>
      <view class="edit-types">
        <view
          v-for="item in ASSET_TYPES"
          :key="item"
          class="gold-capsule edit-chip"
          :class="{ 'gold-capsule-active': draft.assetType === item }"
          @tap="setAssetType(item)"
        >
          {{ item }}
        </view>
      </view>
      <text class="edit-profile-hint">{{ profile.headlineHint }}</text>

      <view class="edit-sub-section">
        <text class="edit-sub-label">所属账本</text>
        <scroll-view scroll-x class="edit-books-scroll" :show-scrollbar="false">
          <view class="edit-books-row">
            <view
              v-for="bookItem in books"
              :key="bookItem"
              class="gold-capsule edit-chip"
              :class="{ 'gold-capsule-active': selectedBook === bookItem }"
              @tap="selectedBook = bookItem"
            >
              {{ bookItem }}
            </view>
          </view>
        </scroll-view>
      </view>

      <view class="edit-row">
        <text class="edit-label">{{ profile.brandLabel }}</text>
        <input
          class="edit-input"
          :value="draft.brand"
          :placeholder="profile.brandPlaceholder"
          placeholder-class="edit-placeholder"
          @input="onBrandInput"
        />
      </view>
      <view v-if="profile.suggestedBrands.length > 0" class="edit-tags">
        <text
          v-for="tag in profile.suggestedBrands"
          :key="tag"
          class="edit-tag"
          @tap="draft.brand = tag"
        >
          {{ tag }}
        </text>
      </view>

      <view class="edit-row">
        <text class="edit-label">{{ profile.channelLabel }}</text>
        <input
          class="edit-input"
          :value="draft.channel"
          :placeholder="profile.channelPlaceholder"
          placeholder-class="edit-placeholder"
          @input="onChannelInput"
        />
      </view>
      <view v-if="profile.suggestedChannels.length > 0" class="edit-tags">
        <text
          v-for="tag in profile.suggestedChannels"
          :key="tag"
          class="edit-tag"
          @tap="draft.channel = tag"
        >
          {{ tag }}
        </text>
      </view>

      <view class="edit-row">
        <text class="edit-label">备注</text>
        <input
          class="edit-input"
          :value="draft.note"
          :placeholder="profile.notePlaceholder"
          placeholder-class="edit-placeholder"
          @input="onNoteInput"
        />
      </view>
    </view>

    <view class="gold-card">
      <view class="edit-card-head">
        <text class="gold-card-title edit-card-title">购入信息</text>
        <view class="edit-cost-modes">
          <text
            class="edit-mode-chip"
            :class="{ 'edit-mode-active': draft.costMode === 'unit' }"
            @tap="draft.costMode = 'unit'"
          >
            按单价
          </text>
          <text
            class="edit-mode-chip"
            :class="{ 'edit-mode-active': draft.costMode === 'total' }"
            @tap="draft.costMode = 'total'"
          >
            按实付总价
          </text>
        </view>
      </view>

      <picker mode="date" :value="selectedDayText" @change="onDayChange">
        <view class="edit-row">
          <text class="edit-label">购入日期</text>
          <text class="edit-value edit-date-link">{{ selectedDayText }} ›</text>
        </view>
      </picker>

      <view class="edit-row">
        <text class="edit-label">{{ draft.costMode === "total" ? "参考单价" : "买入单价" }}</text>
        <view class="edit-input-group">
          <input
            class="edit-input edit-input-narrow"
            type="digit"
            :value="draft.priceText"
            placeholder="0.00"
            placeholder-class="edit-placeholder"
            @input="onPriceInput"
          />
          <text class="edit-suffix">元/克</text>
        </view>
      </view>

      <view v-if="draft.costMode === 'total'" class="edit-row">
        <text class="edit-label">实付总价</text>
        <view class="edit-input-group">
          <input
            class="edit-input edit-input-narrow"
            type="digit"
            :value="draft.totalText"
            placeholder="0.00"
            placeholder-class="edit-placeholder"
            @input="onTotalInput"
          />
          <text class="edit-suffix">元</text>
        </view>
      </view>

      <text v-if="referenceHint" class="gold-hint">{{ referenceHint }}</text>
      <view v-if="reference.reference.value" class="edit-ref-wrap">
        <text class="edit-reference-link" @tap="useReferencePrice">填入参考价</text>
      </view>

      <PurchaseFields :draft="draft" :show-unit-price="false" />
    </view>

    <view class="gold-card">
      <text class="gold-card-title">回收参数</text>
      <text class="edit-profile-hint">{{ profile.recoveryHint }}</text>
      <RecoveryFields :draft="draft" />
    </view>

    <view v-if="preview" class="gold-card">
      <text class="gold-card-title">收益试算</text>
      <view class="edit-row">
        <text class="edit-label">总投入</text>
        <text class="edit-value">{{ formatMoney(preview.totalCost, false) }}</text>
      </view>
      <view class="edit-row">
        <text class="edit-label">预计到手</text>
        <text class="edit-value">{{ formatMoney(preview.proceeds, false) }}</text>
      </view>
      <view class="edit-row">
        <text class="edit-label">真实盈亏</text>
        <text class="edit-value">{{ formatMoney(preview.profit, false, true) }}</text>
      </view>
      <view class="edit-row">
        <text class="edit-label">保本价</text>
        <text class="edit-value">{{ formatMoney(preview.breakEvenPrice, false) }} 元/克</text>
      </view>
    </view>

    <button
      class="gold-primary-button edit-save"
      :class="{ 'edit-save-disabled': !canSave }"
      :disabled="!canSave"
      @tap="save"
    >
      {{ saving ? "保存中…" : "保存" }}
    </button>
  </view>
</template>

<style scoped>
.edit-page {
  padding-bottom: var(--gold-space-64);
}

.edit-page-title {
  display: block;
  font-size: var(--gold-font-40);
  font-weight: var(--gold-weight-extrabold);
  color: var(--gold-color-text-primary);
  padding: var(--gold-space-24) 0 var(--gold-space-20);
}

.edit-types {
  display: flex;
  flex-wrap: wrap;
  gap: var(--gold-space-10);
  margin-bottom: var(--gold-space-12);
}

.edit-chip {
  padding: var(--gold-space-10) var(--gold-space-20);
  font-size: var(--gold-font-24);
}

.edit-profile-hint {
  display: block;
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-faint);
  line-height: var(--gold-leading-relaxed);
  margin-bottom: var(--gold-space-14);
}

.edit-sub-section {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-10);
  margin-bottom: var(--gold-space-12);
}

.edit-sub-label {
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-muted);
}

.edit-books-scroll {
  width: 100%;
  white-space: nowrap;
}

.edit-books-row {
  display: inline-flex;
  gap: var(--gold-space-10);
}

.edit-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: var(--gold-space-12);
}

.edit-card-title {
  margin-bottom: 0;
}

.edit-cost-modes {
  display: flex;
  gap: var(--gold-space-8);
}

.edit-mode-chip {
  padding: var(--gold-space-6) var(--gold-space-14);
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-bg);
  border: var(--gold-border-card);
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-muted);
}

.edit-mode-active {
  background: var(--gold-color-accent-bg);
  border-color: var(--gold-color-accent-border);
  color: var(--gold-color-accent-soft);
  font-weight: var(--gold-weight-bold);
}

.edit-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--gold-space-14) 0;
}

.edit-label {
  font-size: var(--gold-font-28);
  color: var(--gold-color-text-muted);
  flex-shrink: 0;
  margin-right: var(--gold-space-20);
}

.edit-input {
  flex: 1;
  height: var(--gold-input-h);
  background: var(--gold-color-surface-elevated);
  border: var(--gold-border-card);
  border-radius: var(--gold-radius-input);
  padding: 0 var(--gold-space-20);
  font-size: var(--gold-font-28);
  color: var(--gold-color-text-primary);
  text-align: right;
}

.edit-input-narrow {
  max-width: 200rpx;
}

.edit-input-group {
  display: flex;
  align-items: center;
  gap: var(--gold-space-12);
  flex: 1;
  justify-content: flex-end;
}

.edit-value {
  font-size: var(--gold-font-28);
  color: var(--gold-color-text-primary);
  font-weight: var(--gold-weight-semibold);
}

.edit-date-link {
  color: var(--gold-color-accent-soft);
}

.edit-suffix {
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-faint);
}

.edit-placeholder {
  color: var(--gold-color-text-faint);
}

.edit-tags {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: var(--gold-space-8);
  padding-bottom: var(--gold-space-8);
}

.edit-tag {
  padding: var(--gold-space-6) var(--gold-space-14);
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-bg);
  border: var(--gold-border-card);
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-secondary);
}

.edit-ref-wrap {
  padding: var(--gold-space-8) 0;
}

.edit-reference-link {
  font-size: var(--gold-font-24);
  color: var(--gold-color-accent);
  font-weight: var(--gold-weight-semibold);
}

.edit-save {
  margin-top: var(--gold-space-32);
}

.edit-save-disabled {
  opacity: 0.45;
}
</style>
