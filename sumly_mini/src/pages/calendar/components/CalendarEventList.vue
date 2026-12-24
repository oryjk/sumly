<script setup lang="ts">
/**
 * 记金日历区间事件明细卡片。
 * 纯展示组件，点选事件或空态引导通过 emit 通知页面层导航。
 */
import { formatGrams, formatMoney } from "@/utils/holdings/presentation";
import type { CalendarEvent } from "@/utils/holdings/calendar";

defineProps<{
  headline: string;
  events: CalendarEvent[];
  hidden: boolean;
}>();

const emit = defineEmits<{
  (e: "select", event: CalendarEvent): void;
  (e: "add"): void;
}>();

function kindLabel(eventKind: string): string {
  if (eventKind === "buy") return "购入";
  if (eventKind === "sold") return "卖出";
  return "赠送";
}

function eventDateText(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}.${pad(d.getUTCMonth() + 1)}.${pad(d.getUTCDate())}`;
}
</script>

<template>
  <view class="gold-card events-card">
    <view class="events-head">
      <text class="events-title">{{ headline }} 明细</text>
      <text class="events-count">共 {{ events.length }} 条</text>
    </view>

    <view v-if="events.length === 0" class="events-empty">
      <text class="gold-hint">当前区间暂无记金记录</text>
      <view class="events-empty-cta" @tap="emit('add')">
        <text class="events-empty-cta-text">记入一笔黄金</text>
      </view>
    </view>

    <view v-else class="events-list">
      <view
        v-for="item in events"
        :key="item.id"
        class="event-item"
        @tap="emit('select', item)"
      >
        <view class="event-left">
          <view class="event-title-row">
            <text class="event-kind-tag" :class="`event-kind-${item.kind}`">
              {{ kindLabel(item.kind) }}
            </text>
            <text class="event-name">{{ item.title }}</text>
          </view>
          <text class="event-date">{{ eventDateText(item.date) }}</text>
        </view>

        <view class="event-right">
          <text class="event-grams">{{ formatGrams(item.grams, hidden) }}</text>
          <text class="event-amount">
            {{ item.kind === "sold" ? `实收 ¥${formatMoney(item.proceeds, hidden)}` : `成本 ¥${formatMoney(item.cost, hidden)}` }}
          </text>
        </view>
      </view>
    </view>
  </view>
</template>

<style scoped>
.events-card {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-16);
}

.events-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
}

.events-title {
  font-size: var(--gold-font-30);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-text-primary);
}

.events-count {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-faint);
}

.events-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--gold-space-18);
  padding: var(--gold-space-32) 0;
}

.events-empty-cta {
  padding: var(--gold-space-12) var(--gold-space-28);
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-accent);
}

.events-empty-cta-text {
  font-size: var(--gold-font-24);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-on-accent);
}

.events-list {
  display: flex;
  flex-direction: column;
}

.event-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--gold-space-16);
  padding: var(--gold-space-18) 0;
  border-bottom: var(--gold-border-divider);
}

.event-left {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-6);
  flex: 1;
  min-width: 0;
}

.event-title-row {
  display: flex;
  align-items: center;
  gap: var(--gold-space-10);
}

.event-kind-tag {
  padding: var(--gold-space-2) var(--gold-space-10);
  border-radius: var(--gold-radius-round);
  font-size: var(--gold-font-20);
  font-weight: var(--gold-weight-bold);
}

.event-kind-buy {
  background: var(--gold-color-accent-bg);
  color: var(--gold-color-accent);
}

.event-kind-sold {
  background: var(--gold-color-up-bg);
  color: var(--gold-color-up);
}

.event-kind-gift {
  background: var(--gold-color-down-bg);
  color: var(--gold-color-down);
}

.event-name {
  font-size: var(--gold-font-28);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-text-primary);
}

.event-date {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-faint);
}

.event-right {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: var(--gold-space-4);
  flex-shrink: 0;
}

.event-grams {
  font-size: var(--gold-font-28);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-text-primary);
}

.event-amount {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-muted);
}
</style>
