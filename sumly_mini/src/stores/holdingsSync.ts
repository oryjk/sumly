/**
 * 持仓同步 store。
 *
 * 关键约束：
 * - 每次同步绑定用户 ID 与会话代际，换号/注销后的旧响应不写入任何缓存；
 * - 409 后重取快照并三方合并，**不直接覆盖**；
 * - 冲突未解决时停止，不按旧配置继续推送；
 * - base 与 revision 同一提交单元落盘，写入失败保持 dirty。
 */
import { toRef, ref, shallowRef } from "vue";
import { getHoldings, putHoldings } from "@/api/holdings";
import { performAuthorized, useAppSession } from "@/stores/appSession";
import { mergeDocuments, type MergeChoice } from "@/utils/holdings/merge";
import { emptyWorkspace, useHoldingStorage, type WorkspaceKey } from "@/utils/holdingStorage";
import { emptyDocument, type HoldingDocument } from "@/types/holdings";

/** 同步状态。 */
export type SyncStatus = "idle" | "syncing" | "conflict" | "error";

export interface HoldingSyncDeps {
  fetchSnapshot: () => Promise<{ revision: string; document: HoldingDocument }>;
  pushSnapshot: (revision: string, document: HoldingDocument) => Promise<{ revision: string; document: HoldingDocument }>;
  loadWorkspace: (key: WorkspaceKey) => ReturnType<typeof emptyWorkspace>;
  saveWorkspace: (workspace: ReturnType<typeof emptyWorkspace>) => void;
  removeWorkspace: (key: WorkspaceKey) => void;
  sessionUserID: () => number | null;
  sessionGeneration: () => number;
  isCurrentSession: () => boolean;
}

function defaultDeps(): HoldingSyncDeps {
  const storage = useHoldingStorage();
  return {
    fetchSnapshot: () => performAuthorized((token) => getHoldings(token)),
    pushSnapshot: (revision, document) =>
      performAuthorized((token) => putHoldings(revision, document, token)),
    loadWorkspace: storage.load,
    saveWorkspace: storage.save,
    removeWorkspace: storage.remove,
    sessionUserID: () => useAppSession().currentUser.value?.id ?? null,
    sessionGeneration: () => useAppSession().sessionGeneration.value,
    isCurrentSession: () => useAppSession().isLoggedIn.value,
  };
}

export function createHoldingsSync(deps: HoldingSyncDeps) {
  const status = ref<SyncStatus>("idle");
  const conflicts = ref<string[]>([]);
  const lastError = ref<string | null>(null);

  /** 冲突期间暂存的远端文档，用于用户选择后继续。 */
  const pendingRemote = shallowRef<HoldingDocument | null>(null);

  // 仅在冲突时保存不可变的比较凭据，涵盖账户、代际、本机文档与基线、云端版本与内容。
  let pendingSnapshot: string | null = null;
  const isSyncing = toRef(() => status.value === "syncing");

  /** 账户工作区键。 */
  function workspaceKey(): WorkspaceKey | null {
    const id = deps.sessionUserID();
    return id === null ? null : `user:${id}`;
  }

  /** PUT 抛出的 409。 */
  function isConflictError(error: unknown): boolean {
    return (
      typeof error === "object" &&
      error !== null &&
      (error as { statusCode?: number }).statusCode === 409
    );
  }

  function clearConflict(): void {
    conflicts.value = [];
    pendingRemote.value = null;
    pendingSnapshot = null;
  }

  async function sync(choice?: MergeChoice): Promise<void> {
    if (isSyncing.value) return;
    const key = workspaceKey();
    const generation = deps.sessionGeneration();
    const stillCurrent = () =>
      workspaceKey() === key && deps.sessionGeneration() === generation && deps.isCurrentSession();

    const confirmed = status.value === "conflict" ? pendingSnapshot : null;
    clearConflict();
    if (key === null) {
      lastError.value = "未登录，无法同步";
      status.value = "error";
      return;
    }

    status.value = "syncing";
    lastError.value = null;
    try {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const remote = await deps.fetchSnapshot();
        if (!stillCurrent()) return;

        // GET 期间可能发生本机编辑。409 后也从持久化基线重新合并，不沿用上一次选择。
        const workspace = deps.loadWorkspace(key);
        const local = workspace.document;
        const base = workspace.sync?.base ?? emptyDocument();
        const canApplyChoice = attempt === 0 && choice !== undefined && confirmed !== null
          && confirmed === JSON.stringify([generation, workspace, remote]);
        const resolution = canApplyChoice ? choice : undefined;
        const merged = mergeDocuments(base, local, remote.document, resolution);
        if (merged.conflicts.length > 0 && !resolution) {
          conflicts.value = merged.conflicts;
          pendingRemote.value = remote.document;
          pendingSnapshot = JSON.stringify([generation, workspace, remote]);
          status.value = "conflict";
          return;
        }

        let saved;
        try {
          saved = await deps.pushSnapshot(remote.revision, merged.document);
        } catch (error) {
          if (!stillCurrent()) return;
          if (attempt === 0 && isConflictError(error)) continue;
          throw error;
        }
        if (!stillCurrent()) return;

        // 用上传前的本机文档作基线，只把 PUT 期间的本机改动叠加到云端结果上。
        // 未变动的旧记录不能覆盖用户选择的云端记录或复活已删除的记录。
        const current = deps.loadWorkspace(key);
        const { document } = mergeDocuments(local, current.document, saved.document, "local");
        deps.saveWorkspace({
          ...current,
          document,
          sync: { revision: saved.revision, base: saved.document },
        });
        status.value = "idle";
        return;
      }
    } catch (cause) {
      if (!stillCurrent()) return;
      lastError.value = cause instanceof Error ? cause.message : "同步失败";
      status.value = "error";
    } finally {
      // 会话在等待响应时失效，旧请求已丢弃，不能让新账户一直卡在同步中。
      if (status.value === "syncing") status.value = "idle";
    }
  }

  /**
   * 显式导入游客数据。
   * 用原 UUID 去重，已存在的记录不重复导入，且**不重新归属**已有记录。
   */
  function importGuest(): boolean {
    const key = workspaceKey();
    if (key === null) {
      lastError.value = "未登录，无法导入";
      status.value = "error";
      return false;
    }
    const guest = deps.loadWorkspace("guest");
    const account = deps.loadWorkspace(key);
    if (guest.document.records.length === 0) {
      lastError.value = "没有可导入的游客记录";
      return false;
    }

    const existing = new Set(account.document.records.map((record) => record.id.toLowerCase()));
    const additions = guest.document.records.filter((record) => !existing.has(record.id.toLowerCase()));
    if (additions.length === 0) {
      lastError.value = "游客记录已全部存在";
      return false;
    }

    const books = new Set([...account.document.books, ...additions.map((record) => record.bookName)]);
    const document: HoldingDocument = {
      schemaVersion: 1,
      books: [...books],
      records: [...account.document.records, ...additions],
    };
    // 导入后仍是 dirty，需要推送
    const candidate = { ...account, document };
    try {
      deps.saveWorkspace(candidate);
    } catch (cause) {
      lastError.value = cause instanceof Error ? cause.message : "导入保存失败";
      status.value = "error";
      return false;
    }
    return true;
  }

  /** 清除指定账户的本地缓存。注销后调用，游客数据不受影响。 */
  function eraseAccountCache(userID: number): void {
    deps.removeWorkspace(`user:${userID}`);
  }

  /** 解除冲突状态，回到未同步。 */
  function markDirty(): void {
    clearConflict();
    status.value = "idle";
  }

  return {
    status,
    conflicts,
    lastError,
    pendingRemote,
    isSyncing,
    sync,
    importGuest,
    eraseAccountCache,
    markDirty,
  };
}

let shared: ReturnType<typeof createHoldingsSync> | null = null;

export function useHoldingsSync() {
  if (!shared) {
    shared = createHoldingsSync(defaultDeps());
  }
  return shared;
}
