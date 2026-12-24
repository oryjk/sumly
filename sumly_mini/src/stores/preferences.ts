/**
 * 全局用户偏好 store（隐私金额遮罩、首页走势图持仓叠加开关、当前账本）。
 * 跨页面共享并持久化到本地存储，避免各页各自维护局部状态导致不同步。
 */
import { storageKeyForBuild } from "@/config/preview";
import { ref } from "vue";
import { DEFAULT_BOOK } from "@/types/holdings";

const HIDE_AMOUNTS_KEY = storageKeyForBuild("sumly:pref:hideAmounts");
const HOLDING_OVERLAY_KEY = storageKeyForBuild("sumly:pref:showHoldingOverlay");
const CURRENT_BOOK_KEY = storageKeyForBuild("sumly:pref:currentBook");

function readBool(key: string, fallback: boolean): boolean {
  try {
    const raw = uni.getStorageSync(key);
    if (raw === true || raw === "true" || raw === 1) return true;
    if (raw === false || raw === "false" || raw === 0) return false;
  } catch {
    // 存储异常时回退默认值
  }
  return fallback;
}

function readString(key: string, fallback: string): string {
  try {
    const raw = uni.getStorageSync(key);
    if (typeof raw === "string") return raw;
  } catch {
    // 忽略读取失败
  }
  return fallback;
}

function writeStorage(key: string, value: unknown): void {
  try {
    uni.setStorageSync(key, value);
  } catch {
    // 写入失败不阻断交互
  }
}

export function createPreferencesStore() {
  const hideAmounts = ref<boolean>(readBool(HIDE_AMOUNTS_KEY, false));
  const showHoldingOverlay = ref<boolean>(readBool(HOLDING_OVERLAY_KEY, true));
  const currentBook = ref<string>(readString(CURRENT_BOOK_KEY, DEFAULT_BOOK));

  function setHideAmounts(next: boolean): void {
    hideAmounts.value = next;
    writeStorage(HIDE_AMOUNTS_KEY, next);
  }

  function toggleHideAmounts(): void {
    setHideAmounts(!hideAmounts.value);
  }

  function setShowHoldingOverlay(next: boolean): void {
    showHoldingOverlay.value = next;
    writeStorage(HOLDING_OVERLAY_KEY, next);
  }

  function toggleHoldingOverlay(): void {
    setShowHoldingOverlay(!showHoldingOverlay.value);
  }

  function setCurrentBook(book: string): void {
    currentBook.value = book;
    writeStorage(CURRENT_BOOK_KEY, book);
  }

  return {
    hideAmounts,
    showHoldingOverlay,
    currentBook,
    setHideAmounts,
    toggleHideAmounts,
    setShowHoldingOverlay,
    toggleHoldingOverlay,
    setCurrentBook,
  };
}

let shared: ReturnType<typeof createPreferencesStore> | null = null;

export function usePreferencesStore() {
  if (!shared) {
    shared = createPreferencesStore();
  }
  return shared;
}
