<script setup lang="ts">
defineProps<{ books: string[]; count: number }>();
defineEmits<{ (e: "all" | "exit" | "delete"): void; (e: "move", book: string): void }>();
</script>
<template>
  <view class="gold-card holdings-batch">
    <view class="holdings-batch-row">
      <text class="gold-field-label">已选 {{ count }} 条</text>
      <view class="holdings-batch-links">
        <text class="holdings-batch-all" @tap="$emit('all')">全选可见</text>
        <text class="holdings-batch-cancel" @tap="$emit('exit')">完成</text>
      </view>
    </view>
    <view v-if="books.length > 0" class="holdings-batch-books">
      <text class="holdings-batch-hint">迁移到账本：</text>
      <view v-for="target in books" :key="target" class="holdings-op-chip" @tap="$emit('move', target)">
        {{ target }}
      </view>
    </view>
    <view class="holdings-batch-actions">
      <button class="gold-plain-button holdings-batch-action" @tap="$emit('delete')">删除所选</button>
    </view>
  </view>
</template>
<style scoped>
.holdings-batch {
  display: flex;
  flex-direction: column;
  gap: var(--gold-space-16);
}

.holdings-batch-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.holdings-batch-links {
  display: flex;
  gap: var(--gold-space-20);
}

.holdings-batch-all {
  font-size: var(--gold-font-26);
  color: var(--gold-color-accent);
}

.holdings-batch-cancel {
  font-size: var(--gold-font-26);
  color: var(--gold-color-text-muted);
}

.holdings-batch-books {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--gold-space-10);
}

.holdings-batch-hint {
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-muted);
}

.holdings-op-chip {
  padding: var(--gold-space-6) var(--gold-space-16);
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-surface-elevated);
  border: var(--gold-border-card);
  font-size: var(--gold-font-22);
  color: var(--gold-color-text-secondary);
}

.holdings-batch-actions {
  display: flex;
  gap: var(--gold-space-16);
}

.holdings-batch-action {
  flex: 1;
  margin: 0;
  padding: var(--gold-space-18) 0;
  font-size: var(--gold-font-26);
}
</style>
