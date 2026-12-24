<script setup lang="ts">
import type { GoldAssetType } from "@/utils/holdings/draft";
defineProps<{ selected: string }>();
const emit = defineEmits<{ (e: "select", value: GoldAssetType): void }>();
const items: GoldAssetType[] = ["金条", "金饰", "金豆", "积存金", "其他"];
</script>
<template>
  <view class="gold-segments">
    <view
      v-for="item in items"
      :key="item"
      class="gold-segment"
      :class="{ 'gold-segment-on': selected === item }"
      @tap="emit('select', item)"
      >{{ item }}</view
    >
  </view>
</template>
