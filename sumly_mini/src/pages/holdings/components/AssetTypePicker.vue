<script setup lang="ts">
import { ASSET_TYPES, type GoldAssetType } from "@/utils/holdings/draft";
import { normalizeVaultAssetKind } from "@/utils/holdings/vault";
import { assetImages } from "./assetImages";

defineProps<{ selected: string }>();
const emit = defineEmits<{ (e: "select", value: GoldAssetType): void }>();
const items = ASSET_TYPES.map(label => ({ label, image: assetImages[normalizeVaultAssetKind(label)] }));
</script>

<template>
  <view class="asset-picker">
    <view
      v-for="item in items"
      :key="item.label"
      class="asset-choice"
      :class="{ 'asset-selected': selected === item.label }"
      @tap="emit('select', item.label)"
    >
      <image :src="item.image" class="asset-image" mode="aspectFit" />
      <text>{{ item.label }}</text>
    </view>
  </view>
</template>

<style scoped>
.asset-picker {
  display: flex;
  gap: var(--gold-space-10);
  margin-bottom: var(--gold-space-16);
}
.asset-choice {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  gap: var(--gold-space-6);
  padding: var(--gold-space-12) 0;
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-muted);
  border: var(--gold-border-card);
  border-radius: var(--gold-radius-md);
  background: var(--gold-color-bg);
}
.asset-image {
  width: 64rpx;
  height: 64rpx;
}
.asset-selected {
  border-color: var(--gold-color-accent);
  background: var(--gold-color-accent-bg);
  color: var(--gold-color-accent);
  font-weight: var(--gold-weight-bold);
}
</style>
