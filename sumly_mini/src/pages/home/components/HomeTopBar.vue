<script setup lang="ts">
import GoldIcon from "@/components/GoldIcon/GoldIcon.vue";
defineEmits<{ (e: "open-calculator"): void; (e: "open-alerts"): void }>();
</script>
<template>
  <view class="gold-page-head">
    <text class="gold-page-title">黄金行情</text>
    <view class="gold-actions">
      <view class="gold-round-action" role="button" aria-label="算一算" @tap="$emit('open-calculator')"
        ><GoldIcon name="calculator"
      /></view>
      <view class="gold-round-action" role="button" aria-label="价格提醒" @tap="$emit('open-alerts')"
        ><GoldIcon name="bell"
      /></view>
    </view>
  </view>
</template>
