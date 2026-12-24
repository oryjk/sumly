<script setup lang="ts">
/**
 * 记金日历（独立第 3 Tab）—— Phase 0 骨架，由 worker-holdings 完整实现。
 */
import { onShow } from "@dcloudio/uni-app";
import { useHoldingsStore } from "@/stores/holdings";
import { getSession } from "@/utils/sessionBridge";
import GoldTabBar from "@/components/GoldTabBar/GoldTabBar.vue";

const holdings = useHoldingsStore();
const session = getSession();

onShow(() => {
  const userID = session.currentUser.value?.id;
  holdings.openWorkspace(userID === undefined ? "guest" : `user:${userID}`);
});
</script>

<template>
  <view class="page-container page-body">
    <view class="gold-card">
      <text class="gold-card-title">记金日历</text>
      <text class="gold-hint">加载中…</text>
    </view>
    <GoldTabBar active="calendar" add-enabled />
  </view>
</template>
