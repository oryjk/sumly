<script setup lang="ts">
import GoldIcon from "@/components/GoldIcon/GoldIcon.vue";
/**
 * GoldTabBar —— 对齐 iOS 第 06 版 悬浮双体底栏：
 * 左侧 4-Tab 深色悬浮胶囊（行情 / 持有 / 日历 / 我的）+ 右侧独立金色 `+` 按钮。
 * 所有路径统一走 stores/navigation，样式严格消费三层 Gold Design Token。
 */
import { openAddHolding, switchTab, type TabKey } from "@/stores/navigation";

const props = withDefaults(
  defineProps<{
    active: TabKey;
    addEnabled?: boolean;
  }>(),
  { addEnabled: true },
);

const TABS: { key: TabKey; label: string }[] = [
  { key: "market", label: "行情" },
  { key: "holdings", label: "持有" },
  { key: "calendar", label: "日历" },
  { key: "account", label: "我的" },
];

function onSelect(tab: TabKey) {
  if (tab === props.active) {
    uni.pageScrollTo({ scrollTop: 0, duration: 200 });
    return;
  }
  switchTab(tab);
}

function onAdd() {
  if (!props.addEnabled) {
    uni.showToast({ title: "记金功能建设中", icon: "none" });
    return;
  }
  uni.navigateTo({ url: openAddHolding() });
}
</script>

<template>
  <view class="gold-tabbar">
    <view class="gold-tabbar-scrim" />
    <view class="gold-tabbar-row">
      <view class="gold-tabbar-capsule">
        <view
          v-for="tab in TABS"
          :key="tab.key"
          class="gold-tabbar-item"
          role="button"
          :aria-label="tab.label"
          :class="{ 'gold-tabbar-item-active': tab.key === active }"
          @tap="onSelect(tab.key)"
        >
          <view class="gold-tabbar-glyph"><GoldIcon :name="tab.key" /></view>
          <text class="gold-tabbar-label">{{ tab.label }}</text>
        </view>
      </view>

      <view
        aria-label="添加黄金"
        role="button"
        class="gold-tabbar-add"
        hover-class="gold-tabbar-add-hover"
        @tap="onAdd"
      >
        <view class="gold-tabbar-add-icon"><GoldIcon name="plus" /></view>
      </view>
    </view>
  </view>
</template>

<style scoped>
.gold-tabbar {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 100;
  padding-left: var(--gold-space-32);
  padding-right: var(--gold-space-32);
  padding-bottom: calc(var(--gold-space-32) + var(--gold-safe-bottom));
  pointer-events: none;
}

.gold-tabbar-scrim {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: calc(var(--gold-component-tabbar-height) + var(--gold-safe-bottom) + var(--gold-space-40));
  background: var(--gold-color-scrim);
  pointer-events: none;
}

.gold-tabbar-row {
  position: relative;
  display: flex;
  align-items: center;
  gap: var(--gold-space-22);
  pointer-events: auto;
}

.gold-tabbar-capsule {
  flex: 1;
  display: flex;
  align-items: center;
  height: var(--gold-component-tabbar-height);
  box-sizing: border-box;
  padding: var(--gold-space-6);
  background: var(--gold-component-tabbar-bg);
  border: var(--gold-component-tabbar-border);
  border-radius: var(--gold-radius-round);
  box-shadow: var(--gold-shadow-floating);
}

.gold-tabbar-item {
  flex: 1;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: var(--gold-space-4);
  border-radius: var(--gold-radius-round);
  color: var(--gold-component-tabbar-text);
}

.gold-tabbar-item-active {
  background: var(--gold-component-tabbar-highlight);
  color: var(--gold-component-tabbar-active-text);
}

.gold-tabbar-glyph {
  font-size: var(--gold-font-40);
  line-height: var(--gold-leading-none);
}

.gold-tabbar-label {
  font-size: var(--gold-font-22);
  line-height: var(--gold-leading-tight);
  font-weight: var(--gold-weight-medium);
}

.gold-tabbar-item-active .gold-tabbar-label {
  font-weight: var(--gold-weight-semibold);
}

.gold-tabbar-add {
  width: var(--gold-component-tabbar-height);
  height: var(--gold-component-tabbar-height);
  flex-shrink: 0;
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-accent);
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: var(--gold-component-tabbar-add-shadow);
}

.gold-tabbar-add-hover {
  opacity: 0.85;
  transform: scale(0.95);
}

.gold-tabbar-add-icon {
  font-size: var(--gold-font-52);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-on-accent);
  line-height: var(--gold-leading-none);
}

@media (min-width: 768px) {
  .gold-tabbar-row {
    max-width: 456px;
    margin: 0 auto;
  }
}
</style>
