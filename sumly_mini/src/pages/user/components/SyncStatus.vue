<script setup lang="ts">
/**
 * 同步状态展示与操作组件：展示云同步状态、冲突解决与游客数据导入。
 * 未同步时如实告知，不声称已上云；不包含确认弹窗或 API 直调。
 */
import { computed } from "vue";
import { useHoldingsStore } from "@/stores/holdings";
import { useHoldingsSync } from "@/stores/holdingsSync";
import { getSession } from "@/utils/sessionBridge";

const props = withDefaults(
  defineProps<{
    guestRecordCount?: number;
  }>(),
  {
    guestRecordCount: 0,
  },
);

const emit = defineEmits<{
  (e: "synced"): void;
  (e: "resolved"): void;
  (e: "imported"): void;
}>();

const sync = useHoldingsSync();
const holdings = useHoldingsStore();
const session = getSession();

const statusLabel = computed(() => {
  if (sync.status.value === "syncing") return "同步中…";
  if (sync.status.value === "conflict") return "存在冲突";
  if (sync.status.value === "error") return "同步失败";
  if (holdings.pendingSync.value) return "有未同步修改";
  return "已同步";
});

async function onSync() {
  if (sync.isSyncing.value) return;
  await sync.sync();
  emit("synced");
}

async function resolveConflict(choice: "local" | "remote") {
  if (sync.isSyncing.value) return;
  await sync.sync(choice);
  emit("resolved");
}

async function importGuest() {
  if (sync.isSyncing.value) return;
  if (sync.importGuest()) {
    uni.showToast({ title: "已导入游客记录", icon: "success" });
    emit("imported");
    await sync.sync();
    emit("synced");
  } else {
    uni.showToast({ title: sync.lastError.value ?? "暂无可导入游客记录", icon: "none" });
  }
}
</script>

<template>
  <view v-if="session.isLoggedIn.value" class="sync-status">
    <view class="gold-field-row">
      <text class="gold-field-label">云端同步状态</text>
      <text
        class="gold-field-value"
        :class="{
          'sync-pending': holdings.pendingSync.value && sync.status.value === 'idle',
          'sync-danger': sync.status.value === 'conflict' || sync.status.value === 'error',
        }"
      >
        {{ statusLabel }}
      </text>
    </view>

    <text v-if="sync.status.value === 'error' && sync.lastError.value" class="sync-error">
      {{ sync.lastError.value }}
    </text>
    <text v-if="holdings.pendingSync.value && sync.status.value !== 'syncing'" class="gold-hint">
      本地修改尚未推送到云端，清理存储或卸载小程序会导致未同步记录丢失。
    </text>

    <view v-if="sync.status.value === 'conflict'" class="sync-conflict">
      <text class="sync-conflict-text">
        {{ sync.conflicts.value.length }} 条记录在其它设备上也被修改，请选择保留哪一份：
      </text>
      <view class="sync-conflict-actions">
        <button
          class="gold-plain-button sync-action"
          :class="{ 'sync-action-disabled': sync.isSyncing.value }"
          :disabled="sync.isSyncing.value"
          @tap="resolveConflict('local')"
        >
          保留本机
        </button>
        <button
          class="gold-plain-button sync-action sync-action-danger"
          :class="{ 'sync-action-disabled': sync.isSyncing.value }"
          :disabled="sync.isSyncing.value"
          @tap="resolveConflict('remote')"
        >
          使用云端
        </button>
      </view>
    </view>

    <view class="sync-actions">
      <button
        class="gold-primary-button sync-action"
        :class="{ 'sync-action-disabled': sync.isSyncing.value }"
        :disabled="sync.isSyncing.value"
        @tap="onSync"
      >
        {{ sync.isSyncing.value ? "同步中…" : "立即同步" }}
      </button>
      <button
        class="gold-plain-button sync-action"
        :class="{ 'sync-action-disabled': sync.isSyncing.value }"
        :disabled="sync.isSyncing.value"
        @tap="importGuest"
      >
        {{ props.guestRecordCount > 0 ? `导入游客记录 (${props.guestRecordCount})` : "导入游客记录" }}
      </button>
    </view>
  </view>
</template>

<style scoped>
.sync-status {
  display: flex;
  flex-direction: column;
}

.sync-pending {
  color: var(--gold-color-accent);
}

.sync-danger {
  color: var(--gold-color-danger);
}

.sync-error {
  display: block;
  font-size: var(--gold-font-24);
  color: var(--gold-color-danger);
  margin-bottom: var(--gold-space-10);
}

.sync-conflict {
  margin-top: var(--gold-space-16);
  padding: var(--gold-space-20);
  border-radius: var(--gold-radius-sm);
  background: var(--gold-color-bg);
  border: var(--gold-border-width) solid var(--gold-color-danger);
}

.sync-conflict-text {
  display: block;
  font-size: var(--gold-font-24);
  color: var(--gold-color-text-primary);
  line-height: var(--gold-leading-loose);
}

.sync-conflict-actions {
  display: flex;
  gap: var(--gold-space-16);
  margin-top: var(--gold-space-16);
}

.sync-actions {
  display: flex;
  gap: var(--gold-space-16);
  margin-top: var(--gold-space-20);
}

.sync-action {
  flex: 1;
  margin: 0;
  padding: var(--gold-space-20) 0;
  font-size: var(--gold-font-26);
}

.sync-action-danger {
  color: var(--gold-color-danger);
}

.sync-action-disabled {
  opacity: 0.45;
}
</style>
