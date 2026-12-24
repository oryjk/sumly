<script setup lang="ts">
import GoldIcon from "@/components/GoldIcon/GoldIcon.vue";
/**
 * HomeKnowledgeCard —— 首页「黄金课堂」学习入口卡（对齐 iOS HomeKnowledgeEntryCard）。
 */
const emit = defineEmits<{
  (e: "open-knowledge-hub"): void;
}>();
</script>

<template>
  <view
    class="knowledge-card"
    hover-class="knowledge-card-hover"
    @tap="emit('open-knowledge-hub')"
  >
    <view class="knowledge-icon">
      <view class="knowledge-icon-text"><GoldIcon name="book" /></view>
    </view>

    <view class="knowledge-texts">
      <text class="knowledge-title">黄金课堂</text>
      <text class="knowledge-subtitle">搜索并学习金价、技术指标、宏观与记账知识</text>
    </view>

    <text class="knowledge-chevron">›</text>
  </view>
</template>

<style scoped>
.knowledge-card {
  display: flex;
  align-items: center;
  gap: var(--gold-space-20);
  padding: var(--gold-space-24) var(--gold-space-28);
  border-radius: var(--gold-radius-md);
  background: var(--gold-color-surface);
  border: var(--gold-border-card);
  margin-bottom: var(--gold-space-card-gap);
}

.knowledge-card-hover {
  opacity: 0.8;
}

.knowledge-icon {
  width: 68rpx;
  height: 68rpx;
  border-radius: var(--gold-radius-sm);
  background: var(--gold-color-accent-bg);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.knowledge-icon-text {
  font-size: var(--gold-font-28);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-accent);
  line-height: var(--gold-leading-none);
}

.knowledge-texts {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-6);
}

.knowledge-title {
  font-size: var(--gold-font-30);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-text-primary);
}

.knowledge-subtitle {
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-secondary);
  line-height: var(--gold-leading-normal);
}

.knowledge-chevron {
  font-size: var(--gold-font-36);
  font-weight: var(--gold-weight-semibold);
  color: var(--gold-color-accent-soft);
  flex-shrink: 0;
  line-height: var(--gold-leading-none);
}
</style>
