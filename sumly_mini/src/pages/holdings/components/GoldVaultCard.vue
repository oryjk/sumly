<script setup lang="ts">
import { computed } from "vue";
import {
  GOLD_MILESTONES,
  formatVaultGrams,
  summarizeGoldVault,
  vaultCategoryBadges,
  vaultTotalGramsText,
} from "@/utils/holdings/vault";
import type { HoldingRecord } from "@/types/holdings";
const props = defineProps<{ records: HoldingRecord[]; hideAmounts: boolean; expanded: boolean }>();
defineEmits<{ (e: "add"): void; (e: "toggle"): void }>();
const summary = computed(() => summarizeGoldVault(props.records));
const badges = computed(() => vaultCategoryBadges(summary.value, props.hideAmounts));
const goal = computed(() => summary.value.milestone.next ?? GOLD_MILESTONES[GOLD_MILESTONES.length - 1]);
</script>
<template>
  <view class="gold-card vault-card">
    <view role="button" @tap="$emit('toggle')">
      <view class="gold-row"
        ><text class="vault-title">攒金盒</text
        ><text
          >{{ vaultTotalGramsText(summary, hideAmounts)
          }}<template v-if="!hideAmounts"> / {{ goal.targetGrams }} g</template> ›</text
        ></view
      >
      <view class="track"
        ><view class="fill" :style="{ width: hideAmounts ? '0%' : summary.milestone.progressRatio * 100 + '%' }"
      /></view>
      <text class="vault-hint">{{
        hideAmounts
          ? "隐私遮罩已开启"
          : summary.milestone.next
            ? "还差 " + formatVaultGrams(summary.milestone.remainingToNext) + " g"
            : "已达成全部里程碑"
      }}</text>
    </view>
    <view v-if="expanded" class="vault-details">
      <text v-for="badge in badges" :key="badge.id">{{ badge.text }}</text>
      <text v-if="summary.milestone.current && !hideAmounts">{{ summary.milestone.current.title }}</text>
      <text class="vault-add" @tap="$emit('add')">＋ 记一笔</text>
    </view>
  </view>
</template>
<style scoped>
.vault-card {
  padding: var(--gold-space-24) var(--gold-space-28);
  margin-bottom: var(--gold-space-32);
}
.vault-title {
  font-weight: var(--gold-weight-semibold);
}
.track {
  height: 8rpx;
  background: var(--gold-cell);
  margin: var(--gold-space-14) 0 var(--gold-space-8);
  border-radius: var(--gold-radius-round);
  overflow: hidden;
}
.fill {
  height: 100%;
  background: var(--gold-accent);
  border-radius: var(--gold-radius-round);
}
.vault-hint {
  color: var(--gold-muted);
  font-size: var(--gold-font-22);
}
.vault-details {
  display: flex;
  flex-wrap: wrap;
  gap: var(--gold-space-24);
  padding-top: var(--gold-space-22);
  font-size: var(--gold-font-24);
}
.vault-add {
  color: var(--gold-accent);
}
</style>
