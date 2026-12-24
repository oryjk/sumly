<script setup lang="ts">
/**
 * 持仓详情：真实盈亏、成本与保本、情景测算、目标提醒与 BigInt 精确盈亏拆解。
 * 接入全局 hideAmounts 隐私状态；支持直接进入编辑并同步刷新。
 */
import { computed, ref } from "vue";
import { onLoad, onShow, onReady } from "@dcloudio/uni-app";
import { useHoldingsStore } from "@/stores/holdings";
import { useMarketStore } from "@/stores/market";
import { useHoldingAlerts } from "@/stores/holdingAlerts";
import { usePreferencesStore } from "@/stores/preferences";
import { navigateToHoldingEdit } from "@/stores/navigation";
import { calculateReturn, returnInput } from "@/utils/holdings/returns";
import { estimateBreakdown, saleBreakdown } from "@/utils/holdings/breakdown";
import { totalPurchaseCost } from "@/utils/holdings/disposal";
import { displayName } from "@/utils/holdings/selection";
import { scenarioPrices, scenarioReturn } from "@/utils/holdings/scenario";
import { formatGrams, formatMoney, formatPercent, formatSignedMoney } from "@/utils/holdings/presentation";
import type { HoldingAlert, HoldingRecord } from "@/types/holdings";
import { getSession } from "@/utils/sessionBridge";
import HoldingAlerts from "./components/HoldingAlerts.vue";
import ProfitBreakdown from "./components/ProfitBreakdown.vue";

const holdings = useHoldingsStore();
const market = useMarketStore();
const alerts = useHoldingAlerts();
const preferences = usePreferencesStore();
const session = getSession();

const recordId = ref<string>("");
const record = ref<HoldingRecord | null>(null);
const expanded = ref<string | null>(null);
const showScenario = ref(false);
const customScenarioPrice = ref("");

const hidden = computed(() => preferences.hideAmounts.value);
const price = computed(() => market.quote.value?.cny_per_gram ?? null);

const isDisposed = computed(() => record.value !== null && record.value.disposition !== "holding");

/** 持有中按当前估值拆解；已处置按实际实收拆解。 */
const breakdown = computed(() => {
  const current = record.value;
  if (!current) return null;
  if (isDisposed.value) {
    return saleBreakdown(totalPurchaseCost(current), current.disposalAmount);
  }
  return estimateBreakdown([returnInput(current)], price.value);
});

const result = computed(() => {
  const current = record.value;
  if (!current || isDisposed.value) return null;
  return calculateReturn(returnInput(current), price.value);
});

const trendClass = computed(() => {
  const profit = isDisposed.value ? breakdown.value?.profitCents : result.value?.profit;
  if (profit === null || profit === undefined || Number(profit) === 0) return "";
  return Number(profit) > 0 ? "gold-up" : "gold-down";
});

/** 情景测算基准价：优先当前行情价，无报价时回退到购入单价。 */
const scenarioBasePrice = computed(() => {
  if (price.value !== null && price.value > 0) return price.value;
  const current = record.value;
  return current && current.unitPriceCNY > 0 ? current.unitPriceCNY : null;
});

const scenarios = computed(() => {
  const current = record.value;
  const base = scenarioBasePrice.value;
  if (!current || isDisposed.value || base === null) return [];
  const input = returnInput(current);
  return scenarioPrices(base).map((item) => ({
    ...item,
    result: scenarioReturn(input, item.price),
  }));
});

const customScenarioResult = computed(() => {
  const current = record.value;
  const raw = customScenarioPrice.value.trim();
  if (!current || isDisposed.value || !raw) return null;
  const target = Number(raw);
  if (!Number.isFinite(target) || target <= 0) return null;
  return scenarioReturn(returnInput(current), target);
});

function readValue(event: unknown): string {
  return (event as { detail?: { value?: string } })?.detail?.value ?? "";
}

function onCustomScenarioInput(event: unknown) {
  customScenarioPrice.value = readValue(event);
}

function editRecord() {
  if (!record.value) return;
  navigateToHoldingEdit(record.value.id);
}

/** 保存提醒配置：落盘成功后重置受影响提醒的运行态。 */
function saveAlerts(payload: { alerts: HoldingAlert[]; resetIDs: string[] }) {
  const current = record.value;
  if (!current) return;
  const next = { ...current, alerts: payload.alerts };
  const ok = holdings.mutate((doc) => ({
    ...doc,
    records: doc.records.map((item) => (item.id === next.id ? next : item)),
  }));
  if (!ok) {
    uni.showToast({ title: holdings.saveError.value ?? "保存失败", icon: "none" });
    return;
  }
  record.value = next;
  for (const alertID of payload.resetIDs) {
    uni.removeStorageSync(`sumly:alerts:${alerts.workspace()}:${current.id}:${alertID}`);
  }
  uni.showToast({ title: "提醒已保存", icon: "success" });
}

function dateText(ms: number | null): string {
  if (ms === null) return "--";
  const parsed = new Date(ms);
  if (Number.isNaN(parsed.getTime())) return "--";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${parsed.getFullYear()}.${pad(parsed.getMonth() + 1)}.${pad(parsed.getDate())} ${pad(parsed.getHours())}:${pad(parsed.getMinutes())}`;
}

function reloadRecord() {
  const userID = session.currentUser.value?.id;
  holdings.openWorkspace(userID === undefined ? "guest" : `user:${userID}`);
  if (recordId.value) {
    record.value =
      holdings.document.value.records.find((item) => item.id.toLowerCase() === recordId.value.toLowerCase()) ??
      null;
  }
}

let focusAlerts = false;
onReady(() => {
  if (focusAlerts && record.value && !isDisposed.value)
    uni.pageScrollTo({ selector: "#holding-alerts", duration: 200 });
});
onLoad((options) => {
  market.start("market");
  const id = options?.id;
  focusAlerts = options?.alerts === "1";
  if (typeof id === "string" && id) {
    recordId.value = id;
  }
  reloadRecord();
});

onShow(() => {
  reloadRecord();
});
</script>

<template>
  <view class="page-container detail-page">
    <view v-if="!record" class="detail-empty">
      <text class="gold-hint">记录不存在或已删除。</text>
    </view>

    <template v-else>
      <view class="gold-card">
        <view class="detail-head">
          <view class="detail-head-main">
            <text class="detail-name">{{ displayName(record) }}</text>
            <text v-if="displayName(record) !== record.assetType" class="detail-type">{{ record.assetType }}</text>
          </view>
          <view class="detail-head-ops">
            <text class="detail-chip" @tap="preferences.toggleHideAmounts()">
              {{ hidden ? "显示" : "隐藏" }}
            </text>
            <text class="detail-edit-btn" @tap="editRecord">编辑记录</text>
          </view>
        </view>
        <view class="gold-field-row">
          <text class="gold-field-label">所属账本</text>
          <text class="gold-field-value">{{ record.bookName }}</text>
        </view>
        <view class="gold-field-row">
          <text class="gold-field-label">克数</text>
          <text class="gold-field-value">{{ formatGrams(record.grams, hidden) }}</text>
        </view>
        <view class="gold-field-row">
          <text class="gold-field-label">购入单价</text>
          <text class="gold-field-value">{{ formatMoney(record.unitPriceCNY, hidden) }} 元/克</text>
        </view>
        <view class="gold-field-row">
          <text class="gold-field-label">购入时间</text>
          <text class="gold-field-value">{{ dateText(record.timestamp) }}</text>
        </view>
        <view v-if="record.brand" class="gold-field-row">
          <text class="gold-field-label">品牌</text>
          <text class="gold-field-value">{{ record.brand }}</text>
        </view>
        <view v-if="record.purchaseChannel" class="gold-field-row">
          <text class="gold-field-label">渠道</text>
          <text class="gold-field-value">{{ record.purchaseChannel }}</text>
        </view>
        <view v-if="record.note" class="gold-field-row">
          <text class="gold-field-label">备注</text>
          <text class="gold-field-value">{{ record.note }}</text>
        </view>
        <view v-if="isDisposed" class="gold-field-row">
          <text class="gold-field-label">{{ record.disposition === "gift" ? "赠送时间" : "卖出时间" }}</text>
          <text class="gold-field-value">{{ dateText(record.disposedAt) }}</text>
        </view>
        <view v-if="isDisposed" class="gold-field-row">
          <text class="gold-field-label">实际{{ record.disposition === "gift" ? "受赠" : "到手" }}</text>
          <text class="gold-field-value">{{ formatMoney(record.disposalAmount, hidden) }}</text>
        </view>
        <view v-if="record.counterparty" class="gold-field-row">
          <text class="gold-field-label">{{ record.disposition === "gift" ? "受赠人" : "买家" }}</text>
          <text class="gold-field-value">{{ record.counterparty }}</text>
        </view>
      </view>

      <view class="gold-card">
        <text class="gold-card-title">{{ isDisposed ? "实际结果" : "收益" }}</text>
        <view class="gold-field-row">
          <text class="gold-field-label">总投入</text>
          <text class="gold-field-value">{{ formatMoney(totalPurchaseCost(record), hidden) }}</text>
        </view>
        <template v-if="isDisposed">
          <view class="gold-field-row">
            <text class="gold-field-label">真实盈亏</text>
            <text class="detail-profit" :class="trendClass">
              {{ formatMoney(Number(breakdown?.profitCents ?? 0) / 100, hidden, true) }}
            </text>
          </view>
        </template>
        <template v-else>
          <view class="gold-field-row">
            <text class="gold-field-label">账面价值</text>
            <text class="gold-field-value">{{ formatMoney(result?.bookValue ?? null, hidden) }}</text>
          </view>
          <view class="gold-field-row">
            <text class="gold-field-label">预计到手</text>
            <text class="gold-field-value">{{ formatMoney(result?.proceeds ?? null, hidden) }}</text>
          </view>
          <view class="gold-field-row">
            <text class="gold-field-label">真实盈亏</text>
            <text class="detail-profit" :class="trendClass">
              {{ formatMoney(result?.profit ?? null, hidden, true) }}
              <text class="detail-percent">{{ formatPercent(result?.profitPercent, hidden) }}</text>
            </text>
          </view>
          <view class="gold-field-row">
            <text class="gold-field-label">保本价</text>
            <text class="gold-field-value">{{ formatMoney(result?.breakEvenPrice ?? null, hidden) }} 元/克</text>
          </view>
          <view
            v-if="result?.requiredRisePercent !== null && result?.requiredRisePercent !== undefined"
            class="gold-field-row"
          >
            <text class="gold-field-label">还需涨幅</text>
            <text class="gold-field-value">{{ formatPercent(result?.requiredRisePercent, hidden) }}</text>
          </view>
        </template>
      </view>

      <view v-if="!isDisposed && scenarios.length > 0" class="gold-card">
        <view class="detail-section-head" @tap="showScenario = !showScenario">
          <text class="gold-card-title detail-section-title">情景测算</text>
          <text class="detail-chip">{{ showScenario ? "收起" : "展开推演" }}</text>
        </view>
        <text class="gold-hint">仅按不同金价推演模拟盈亏，不会改动本条持仓记录。</text>

        <view v-if="showScenario" class="detail-scenario-body">
          <view class="detail-scenario-custom">
            <text class="gold-field-label">模拟金价</text>
            <view class="detail-scenario-input-wrap">
              <input
                class="detail-scenario-input"
                type="digit"
                :value="customScenarioPrice"
                placeholder="输入目标价"
                placeholder-class="detail-placeholder"
                @input="onCustomScenarioInput"
              />
              <text class="detail-unit">元/克</text>
            </view>
          </view>

          <view v-if="customScenarioResult" class="detail-scenario-row detail-scenario-highlight">
            <text class="detail-scenario-label">自定义</text>
            <text class="detail-scenario-price">{{ formatMoney(Number(customScenarioPrice), false) }} 元/克</text>
            <text
              class="detail-scenario-profit"
              :class="(customScenarioResult.profit ?? 0) >= 0 ? 'gold-up' : 'gold-down'"
            >
              {{ formatSignedMoney(customScenarioResult.profit, hidden) }}
              ({{ formatPercent(customScenarioResult.profitPercent, hidden) }})
            </text>
          </view>

          <view v-for="item in scenarios" :key="item.label" class="detail-scenario-row">
            <text class="detail-scenario-label">{{ item.label }}</text>
            <text class="detail-scenario-price">{{ formatMoney(item.price, false) }} 元/克</text>
            <text class="detail-scenario-profit" :class="(item.result?.profit ?? 0) >= 0 ? 'gold-up' : 'gold-down'">
              {{ item.result ? formatSignedMoney(item.result.profit, hidden) : "--" }}
            </text>
          </view>
        </view>
      </view>

      <view id="holding-alerts" v-if="!isDisposed" class="gold-card">
        <text class="gold-card-title">目标提醒</text>
        <HoldingAlerts :record="record" :basis="market.basis.value" @save="saveAlerts" />
        <text class="gold-hint">
          提醒只在小程序前台监测；关闭小程序后不再检测。后台弹窗不代表微信消息已送达。
        </text>
      </view>

      <view class="gold-card">
        <view class="detail-section-head">
          <text class="gold-card-title detail-section-title">盈亏拆解</text>
          <text class="detail-chip" @tap="preferences.toggleHideAmounts()">
            {{ hidden ? "显示金额" : "隐藏金额" }}
          </text>
        </view>
        <ProfitBreakdown
          :breakdown="breakdown"
          :hidden="hidden"
          :expanded="expanded"
          @toggle="expanded = expanded === $event ? null : $event"
        />
      </view>
    </template>
  </view>
</template>

<style scoped>
.detail-page {
  padding-bottom: var(--gold-space-64);
}

.detail-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--gold-space-12);
  margin-bottom: var(--gold-space-16);
}

.detail-head-main {
  display: flex;
  align-items: baseline;
  gap: var(--gold-space-12);
  flex: 1;
  min-width: 0;
}

.detail-head-ops {
  display: flex;
  align-items: center;
  gap: var(--gold-space-10);
  flex-shrink: 0;
}

.detail-name {
  font-size: var(--gold-font-36);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-text-primary);
}

.detail-type {
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-faint);
}

.detail-chip {
  padding: var(--gold-space-8) var(--gold-space-18);
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-surface-elevated);
  border: var(--gold-border-card);
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-secondary);
}

.detail-edit-btn {
  padding: var(--gold-space-8) var(--gold-space-20);
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-accent);
  color: var(--gold-color-on-accent);
  font-size: var(--gold-font-22);
  font-weight: var(--gold-weight-bold);
}

.detail-profit {
  font-size: var(--gold-font-32);
  font-weight: var(--gold-weight-bold);
}

.detail-percent {
  font-size: var(--gold-font-22);
  font-weight: var(--gold-weight-normal);
  margin-left: var(--gold-space-10);
}

.detail-section-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: var(--gold-space-12);
}

.detail-section-title {
  margin-bottom: 0;
}

.detail-scenario-body {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-12);
  margin-top: var(--gold-space-16);
}

.detail-scenario-custom {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--gold-space-12);
}

.detail-scenario-input-wrap {
  display: flex;
  align-items: center;
  gap: var(--gold-space-10);
}

.detail-scenario-input {
  width: 220rpx;
  height: var(--gold-input-h);
  background: var(--gold-color-surface-elevated);
  border: var(--gold-border-card);
  border-radius: var(--gold-radius-input);
  padding: 0 var(--gold-space-16);
  font-size: var(--gold-font-26);
  color: var(--gold-color-text-primary);
  text-align: right;
}

.detail-placeholder {
  color: var(--gold-color-text-faint);
}

.detail-unit {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-faint);
}

.detail-scenario-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--gold-space-12);
  padding: var(--gold-space-14) 0;
  border-bottom: var(--gold-border-divider);
}

.detail-scenario-highlight {
  padding: var(--gold-space-14) var(--gold-space-16);
  border-radius: var(--gold-radius-xs);
  background: var(--gold-color-accent-bg);
  border-bottom: none;
}

.detail-scenario-label {
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-muted);
  width: 96rpx;
}

.detail-scenario-price {
  flex: 1;
  font-size: var(--gold-font-26);
  color: var(--gold-color-text-primary);
}

.detail-scenario-profit {
  font-size: var(--gold-font-26);
  font-weight: var(--gold-weight-bold);
}

.detail-empty {
  padding: var(--gold-space-64) 0;
  text-align: center;
}

.gold-up {
  color: var(--gold-color-up);
}

.gold-down {
  color: var(--gold-color-down);
}
</style>
