import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Play, RefreshCw } from "lucide-react";

import { fetchMarketStatus, type MarketStatusResponse } from "@/api/adminData";
import {
  deleteManualObservation,
  fetchMacroSyncStatus,
  fetchManualSeries,
  triggerMacroSyncNow,
  upsertManualObservation,
  type MacroSyncStatusResponse,
  type ManualObservation,
  type ManualSeriesItem,
  type UpsertManualObservationPayload,
} from "@/api/adminMacro";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { ToastType } from "@/components/ui/toast";
import { AdminApiError } from "@/lib/apiClient";
import { dataPath } from "@/lib/routes";
import type { NavigateOptions } from "@/lib/useAdminRoute";
import { DataOverviewTab, type LoadableState } from "./DataOverviewTab";
import { DeleteObservationDialog } from "./DeleteObservationDialog";
import { MacroSyncTab } from "./MacroSyncTab";
import { ManualObservationDialog } from "./ManualObservationDialog";
import { ManualSeriesTab } from "./ManualSeriesTab";
import { MarketDataTab } from "./MarketDataTab";
import {
  buildDataAnomalies,
  buildGlobalHealthSummary,
  buildSourceIntegrationGroups,
  parseDataAdminTab,
  toDataAdminSearchParams,
  type DataAdminTab,
} from "./dataOverviewModel";
import {
  MANUAL_SERIES_TABS,
  formatTons,
  parseMacroSeriesParam,
  type ManualSeriesTabId,
} from "./macroForm";
import type { MacroCoreFilter, SyncStatusFilter } from "./syncStatusModel";

export interface MacroAdminPageProps {
  apiBase: string;
  token: string;
  routeSearch: string;
  onNavigate: (path: string, options?: NavigateOptions) => void;
  onUnauthorized: (message?: string) => void;
  onMustChangePassword: (message?: string) => void;
  onToast: (type: ToastType, title: string, description?: string) => void;
}

const TOAST_SAVED_TITLE = "已保存并重算黄金温度";
const POST_SYNC_REFRESH_DELAY_MS = 4500;

export function MacroAdminPage({
  apiBase,
  token,
  routeSearch,
  onNavigate,
  onUnauthorized,
  onMustChangePassword,
  onToast,
}: MacroAdminPageProps) {
  const activeTab = useMemo(() => parseDataAdminTab(routeSearch), [routeSearch]);
  const activeSeriesId = useMemo(() => parseMacroSeriesParam(routeSearch), [routeSearch]);

  const [marketState, setMarketState] = useState<LoadableState<MarketStatusResponse>>({
    status: "loading",
  });
  const [syncState, setSyncState] = useState<LoadableState<MacroSyncStatusResponse>>({
    status: "loading",
  });
  const [manualState, setManualState] = useState<LoadableState<ManualSeriesItem[]>>({
    status: "loading",
  });

  const [refreshingMarket, setRefreshingMarket] = useState(false);
  const [refreshingSync, setRefreshingSync] = useState(false);
  const [refreshingManual, setRefreshingManual] = useState(false);
  const [triggeringSync, setTriggeringSync] = useState(false);

  // 宏观指标 Tab 筛选状态
  const [macroStatusFilter, setMacroStatusFilter] = useState<SyncStatusFilter>("all");
  const [macroSourceFilter, setMacroSourceFilter] = useState<string>("all");
  const [macroCoreFilter, setMacroCoreFilter] = useState<MacroCoreFilter>("all");
  const [macroKeyword, setMacroKeyword] = useState("");

  // 受控弹层状态：每次打开递增 key 重建实例，首帧即预填当前记录且无残留输入。
  const [editOpen, setEditOpen] = useState(false);
  const [editSeq, setEditSeq] = useState(0);
  const [editingObservation, setEditingObservation] = useState<ManualObservation | null>(null);
  const [saving, setSaving] = useState(false);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteSeq, setDeleteSeq] = useState(0);
  const [deletingObservation, setDeletingObservation] = useState<ManualObservation | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [serverError, setServerError] = useState<string | undefined>(undefined);
  const [formError, setFormError] = useState<string | undefined>(undefined);

  const manualTitleRef = useRef<HTMLHeadingElement | null>(null);
  const marketRequestSeq = useRef(0);
  const syncRequestSeq = useRef(0);
  const manualRequestSeq = useRef(0);
  const syncRefreshTimerRef = useRef<number | null>(null);

  const mountedRef = useRef(false);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (syncRefreshTimerRef.current !== null) {
        window.clearTimeout(syncRefreshTimerRef.current);
        syncRefreshTimerRef.current = null;
      }
    };
  }, []);

  const onNavigateRef = useRef(onNavigate);
  useEffect(() => {
    onNavigateRef.current = onNavigate;
  }, [onNavigate]);

  const onUnauthorizedRef = useRef(onUnauthorized);
  useEffect(() => {
    onUnauthorizedRef.current = onUnauthorized;
  }, [onUnauthorized]);

  const onMustChangePasswordRef = useRef(onMustChangePassword);
  useEffect(() => {
    onMustChangePasswordRef.current = onMustChangePassword;
  }, [onMustChangePassword]);

  const onToastRef = useRef(onToast);
  useEffect(() => {
    onToastRef.current = onToast;
  }, [onToast]);

  const handOffSessionError = useCallback((error: AdminApiError): boolean => {
    if (error.isUnauthorized) {
      onUnauthorizedRef.current(error.message);
      return true;
    }
    if (error.isMustChangePassword) {
      onMustChangePasswordRef.current(error.message);
      return true;
    }
    return false;
  }, []);

  const loadMarketStatus = useCallback(
    (showSkeleton: boolean): Promise<void> => {
      const seq = marketRequestSeq.current + 1;
      marketRequestSeq.current = seq;
      setRefreshingMarket(true);
      if (showSkeleton) {
        setMarketState({ status: "loading" });
      }

      return fetchMarketStatus(apiBase, token)
        .then((data) => {
          if (seq !== marketRequestSeq.current) {
            return;
          }
          setMarketState({ status: "success", data });
        })
        .catch((error: unknown) => {
          if (seq !== marketRequestSeq.current) {
            return;
          }
          if (error instanceof AdminApiError && handOffSessionError(error)) {
            return;
          }
          const message =
            error instanceof AdminApiError
              ? error.message
              : "行情数据健康状态加载失败，请稍后重试";
          setMarketState({ status: "error", message });
        })
        .finally(() => {
          if (seq === marketRequestSeq.current && mountedRef.current) {
            setRefreshingMarket(false);
          }
        });
    },
    [apiBase, token, handOffSessionError],
  );

  const loadSyncStatus = useCallback(
    (showSkeleton: boolean): Promise<void> => {
      const seq = syncRequestSeq.current + 1;
      syncRequestSeq.current = seq;
      setRefreshingSync(true);
      if (showSkeleton) {
        setSyncState({ status: "loading" });
      }

      return fetchMacroSyncStatus(apiBase, token)
        .then((data) => {
          if (seq !== syncRequestSeq.current) {
            return;
          }
          setSyncState({ status: "success", data });
        })
        .catch((error: unknown) => {
          if (seq !== syncRequestSeq.current) {
            return;
          }
          if (error instanceof AdminApiError && handOffSessionError(error)) {
            return;
          }
          const message =
            error instanceof AdminApiError
              ? error.message
              : "宏观抓取健康状态加载失败，请稍后重试";
          setSyncState({ status: "error", message });
        })
        .finally(() => {
          if (seq === syncRequestSeq.current && mountedRef.current) {
            setRefreshingSync(false);
          }
        });
    },
    [apiBase, token, handOffSessionError],
  );

  const loadManualSeries = useCallback(
    (showSkeleton: boolean): Promise<void> => {
      const seq = manualRequestSeq.current + 1;
      manualRequestSeq.current = seq;
      setRefreshingManual(true);
      if (showSkeleton) {
        setManualState({ status: "loading" });
      }

      return fetchManualSeries(apiBase, token)
        .then((data) => {
          if (seq !== manualRequestSeq.current) {
            return;
          }
          setManualState({ status: "success", data: data.series });
        })
        .catch((error: unknown) => {
          if (seq !== manualRequestSeq.current) {
            return;
          }
          if (error instanceof AdminApiError && handOffSessionError(error)) {
            return;
          }
          const message =
            error instanceof AdminApiError
              ? error.message
              : "央行净购金数据加载失败，请稍后重试";
          setManualState({ status: "error", message });
        })
        .finally(() => {
          if (seq === manualRequestSeq.current && mountedRef.current) {
            setRefreshingManual(false);
          }
        });
    },
    [apiBase, token, handOffSessionError],
  );

  useEffect(() => {
    void loadMarketStatus(true);
    void loadSyncStatus(true);
    void loadManualSeries(true);
    return () => {
      marketRequestSeq.current += 1;
      syncRequestSeq.current += 1;
      manualRequestSeq.current += 1;
    };
  }, [loadMarketStatus, loadSyncStatus, loadManualSeries]);

  function handleRefreshAll() {
    void loadMarketStatus(marketState.status !== "success");
    void loadSyncStatus(syncState.status !== "success");
    void loadManualSeries(manualState.status !== "success");
  }

  async function handleTriggerSyncNow() {
    if (triggeringSync || isBackendSyncing) {
      return;
    }
    setTriggeringSync(true);
    try {
      const result = await triggerMacroSyncNow(apiBase, token);
      if (!mountedRef.current) {
        return;
      }

      setSyncState((previous) =>
        previous.status === "success"
          ? {
              status: "success",
              data: { ...previous.data, syncing: result.syncing },
            }
          : previous,
      );

      if (result.triggered) {
        onToastRef.current(
          "success",
          "已触发宏观同步",
          result.message || "后端正在同步宏观数据源，数秒后可刷新查看最新结果",
        );
      } else {
        onToastRef.current(
          "info",
          "宏观同步进行中",
          result.message || "当前已有同步任务在运行，请稍后刷新查看结果",
        );
      }

      if (syncRefreshTimerRef.current !== null) {
        window.clearTimeout(syncRefreshTimerRef.current);
      }
      syncRefreshTimerRef.current = window.setTimeout(() => {
        syncRefreshTimerRef.current = null;
        if (mountedRef.current) {
          void loadSyncStatus(false);
        }
      }, POST_SYNC_REFRESH_DELAY_MS);
    } catch (error) {
      if (!mountedRef.current) {
        return;
      }
      if (error instanceof AdminApiError && handOffSessionError(error)) {
        return;
      }
      if (error instanceof AdminApiError && error.status === 429) {
        onToastRef.current(
          "info",
          "触发过于频繁（冷却中）",
          error.message || "刚触发过宏观同步，请稍后再试",
        );
        return;
      }
      const message = error instanceof AdminApiError ? error.message : "请稍后重试";
      onToastRef.current("error", "触发宏观同步失败", message);
    } finally {
      if (mountedRef.current) {
        setTriggeringSync(false);
      }
    }
  }

  function handleSelectMainTab(tab: DataAdminTab) {
    const nextSearch =
      tab === "manual"
        ? toDataAdminSearchParams("manual", activeSeriesId)
        : toDataAdminSearchParams(tab);
    onNavigateRef.current(`${dataPath()}${nextSearch}`);
  }

  function handleSelectManualSeries(seriesId: ManualSeriesTabId) {
    onNavigateRef.current(`${dataPath()}${toDataAdminSearchParams("manual", seriesId)}`);
  }

  function handleJumpFromOverview(
    tab: DataAdminTab,
    options?: {
      seriesId?: ManualSeriesTabId;
      macroSourceKey?: string;
      macroAttentionOnly?: boolean;
    },
  ) {
    if (tab === "macro") {
      if (options?.macroSourceKey) {
        setMacroStatusFilter("all");
        setMacroSourceFilter(options.macroSourceKey);
        setMacroCoreFilter("all");
        setMacroKeyword("");
      } else if (options?.macroAttentionOnly) {
        setMacroStatusFilter("attention");
        setMacroSourceFilter("all");
        setMacroCoreFilter("all");
        setMacroKeyword("");
      }
    }
    const nextSearch =
      tab === "manual"
        ? toDataAdminSearchParams("manual", options?.seriesId ?? activeSeriesId)
        : toDataAdminSearchParams(tab);
    onNavigateRef.current(`${dataPath()}${nextSearch}`);
  }

  function handleResetMacroFilters() {
    setMacroStatusFilter("all");
    setMacroSourceFilter("all");
    setMacroCoreFilter("all");
    setMacroKeyword("");
  }

  function clearDialogErrors() {
    setServerError(undefined);
    setFormError(undefined);
  }

  function openCreateDialog() {
    clearDialogErrors();
    setEditingObservation(null);
    setEditSeq((seq) => seq + 1);
    setEditOpen(true);
  }

  function openEditDialog(observation: ManualObservation) {
    clearDialogErrors();
    setEditingObservation(observation);
    setEditSeq((seq) => seq + 1);
    setEditOpen(true);
  }

  function openDeleteDialog(observation: ManualObservation) {
    clearDialogErrors();
    setDeletingObservation(observation);
    setDeleteSeq((seq) => seq + 1);
    setDeleteOpen(true);
  }

  function handleEditOpenChange(nextOpen: boolean) {
    setEditOpen(nextOpen);
    if (!nextOpen) {
      clearDialogErrors();
    }
  }

  function handleDeleteOpenChange(nextOpen: boolean) {
    setDeleteOpen(nextOpen);
    if (!nextOpen) {
      clearDialogErrors();
    }
  }

  function reportFormFailure(title: string, error: unknown) {
    const message = error instanceof AdminApiError ? error.message : "请稍后重试";
    setFormError(message);
    onToastRef.current("error", title, message);
  }

  async function handleSubmitObservation(
    payload: UpsertManualObservationPayload,
  ): Promise<boolean> {
    setSaving(true);
    clearDialogErrors();
    try {
      const result = await upsertManualObservation(apiBase, token, activeSeriesId, payload);
      if (!mountedRef.current) {
        return true;
      }
      setEditOpen(false);
      onToastRef.current(
        "success",
        TOAST_SAVED_TITLE,
        `${result.series_id} · ${result.obs_date}（${formatTons(result.value)}）`,
      );
      await Promise.all([loadManualSeries(false), loadSyncStatus(false)]);
      return true;
    } catch (error) {
      if (!mountedRef.current) {
        return false;
      }
      if (error instanceof AdminApiError && handOffSessionError(error)) {
        return false;
      }
      if (error instanceof AdminApiError && error.isUnprocessableEntity) {
        setServerError(error.message);
      } else {
        reportFormFailure("保存失败", error);
      }
      return false;
    } finally {
      if (mountedRef.current) {
        setSaving(false);
      }
    }
  }

  async function handleConfirmDelete(note: string): Promise<boolean> {
    if (!deletingObservation) {
      return false;
    }
    setDeleting(true);
    clearDialogErrors();
    try {
      const result = await deleteManualObservation(
        apiBase,
        token,
        activeSeriesId,
        deletingObservation.obs_date,
        { note },
      );
      if (!mountedRef.current) {
        return true;
      }
      setDeleteOpen(false);
      onToastRef.current(
        "success",
        TOAST_SAVED_TITLE,
        `已删除 ${result.series_id} · ${result.obs_date}`,
      );
      await Promise.all([loadManualSeries(false), loadSyncStatus(false)]);
      return true;
    } catch (error) {
      if (!mountedRef.current) {
        return false;
      }
      if (error instanceof AdminApiError && handOffSessionError(error)) {
        return false;
      }
      if (error instanceof AdminApiError && error.isUnprocessableEntity) {
        setServerError(error.message);
      } else {
        reportFormFailure("删除失败", error);
      }
      return false;
    } finally {
      if (mountedRef.current) {
        setDeleting(false);
      }
    }
  }

  const marketData = marketState.status === "success" ? marketState.data : null;
  const syncData = syncState.status === "success" ? syncState.data : null;
  const manualData = manualState.status === "success" ? manualState.data : null;

  const summary = useMemo(
    () => buildGlobalHealthSummary(marketData, syncData, manualData),
    [marketData, syncData, manualData],
  );

  const anomalies = useMemo(
    () => buildDataAnomalies(marketData, syncData, manualData),
    [marketData, syncData, manualData],
  );

  const sourceGroups = useMemo(
    () => buildSourceIntegrationGroups(marketData, syncData, manualData),
    [marketData, syncData, manualData],
  );

  const activeSeriesTab =
    MANUAL_SERIES_TABS.find((tab) => tab.seriesId === activeSeriesId) ?? MANUAL_SERIES_TABS[0];
  const activeManualSeries = manualData?.find((item) => item.series_id === activeSeriesId) ?? null;
  const activeSeriesName = activeManualSeries?.name_zh || activeSeriesTab.label;

  const isBackendSyncing = Boolean(syncData?.syncing);
  const syncActionBusy = triggeringSync || isBackendSyncing;
  const refreshing = refreshingMarket || refreshingSync || refreshingManual;
  const mutationBusy = saving || deleting;

  const hasLoadedAnySummary = marketData !== null || syncData !== null;

  const mainTabs: ReadonlyArray<{
    id: DataAdminTab;
    label: string;
    badgeCount: number;
    badgeVariant: "destructive" | "warning";
  }> = [
    {
      id: "overview",
      label: "异常优先总览",
      badgeCount: summary.totalAnomalyCount,
      badgeVariant: summary.errorCount > 0 ? "destructive" : "warning",
    },
    {
      id: "market",
      label: "行情数据",
      badgeCount: summary.marketAnomalyCount,
      badgeVariant: summary.marketErrorCount > 0 ? "destructive" : "warning",
    },
    {
      id: "macro",
      label: "宏观指标",
      badgeCount: summary.macroAnomalyCount,
      badgeVariant: summary.macroErrorCount > 0 ? "destructive" : "warning",
    },
    {
      id: "manual",
      label: "手工维护",
      badgeCount: summary.manualStaleCount,
      badgeVariant: "warning",
    },
  ];

  return (
    <div className="macro-page">
      {/* 顶部操作栏 */}
      <div className="macro-page-bar">
        <p className="macro-page-intro">
          统一监控实时行情、分时日线、宏观指标与手工序列的抓取健康、备源切换与新鲜度状态。
        </p>
        <div className="data-page-actions">
          <Button
            type="button"
            variant="secondary"
            disabled={refreshing || mutationBusy}
            onClick={handleRefreshAll}
          >
            <RefreshCw className={refreshing ? "icon-spin" : undefined} />
            刷新全部
          </Button>
          <Button
            type="button"
            variant="primary"
            disabled={syncActionBusy || mutationBusy}
            aria-busy={syncActionBusy || undefined}
            onClick={() => void handleTriggerSyncNow()}
          >
            {syncActionBusy ? <Loader2 className="icon-spin" /> : <Play />}
            {syncActionBusy ? "同步中…" : "立即同步宏观"}
          </Button>
        </div>
      </div>

      {/* 常驻全局健康总览 4 卡 */}
      <dl className="data-global-summary" aria-label="全站数据健康总览">
        <div className="macro-stat-card">
          <dt className="macro-stat-label">已集成数据总数</dt>
          <dd className="macro-stat-value">
            {hasLoadedAnySummary ? summary.totalCount : "—"}
          </dd>
          <dd className="data-stat-sub">
            {hasLoadedAnySummary
              ? `行情 ${summary.marketTotal} 项 · 宏观 ${summary.macroTotal} 项`
              : "正在加载统计…"}
          </dd>
        </div>

        <div className="macro-stat-card">
          <dt className="macro-stat-label">更新正常</dt>
          <dd className="macro-stat-value" data-tone="success">
            {hasLoadedAnySummary ? summary.healthyCount : "—"}
          </dd>
          <dd className="data-stat-sub">
            {hasLoadedAnySummary && summary.totalCount > 0
              ? `健康率 ${Math.round((summary.healthyCount / summary.totalCount) * 100)}%`
              : "含休市与静态基线"}
          </dd>
        </div>

        <div
          className="macro-stat-card data-stat-card-alert"
          data-alert={summary.warningCount > 0 ? "warning" : undefined}
        >
          <dt className="macro-stat-label">滞后 / 降级</dt>
          <dd
            className="macro-stat-value"
            data-tone={summary.warningCount > 0 ? "warning" : undefined}
          >
            {hasLoadedAnySummary ? summary.warningCount : "—"}
          </dd>
          <dd className="data-stat-sub">含切备源、数据滞后与待同步</dd>
        </div>

        <div
          className="macro-stat-card data-stat-card-alert"
          data-alert={summary.errorCount > 0 ? "destructive" : undefined}
        >
          <dt className="macro-stat-label">故障 / 报错</dt>
          <dd
            className="macro-stat-value"
            data-tone={summary.errorCount > 0 ? "destructive" : undefined}
          >
            {hasLoadedAnySummary ? summary.errorCount : "—"}
          </dd>
          <dd className="data-stat-sub">需优先排查上游接口或网络</dd>
        </div>
      </dl>

      {/* 4 个主 Tab 导航条 */}
      <div className="data-main-tabs" role="tablist" aria-label="数据管理分类">
        {mainTabs.map((tab) => {
          const selected = activeTab === tab.id;
          return (
            <Button
              key={tab.id}
              type="button"
              role="tab"
              variant="secondary"
              aria-selected={selected}
              aria-pressed={selected}
              className="data-main-tab-btn"
              onClick={() => handleSelectMainTab(tab.id)}
            >
              <span>{tab.label}</span>
              {tab.badgeCount > 0 ? (
                <Badge variant={tab.badgeVariant}>{tab.badgeCount}</Badge>
              ) : null}
            </Button>
          );
        })}
      </div>

      {/* Tab 内容区 */}
      {activeTab === "overview" ? (
        <DataOverviewTab
          marketState={marketState}
          syncState={syncState}
          manualState={manualState}
          summary={summary}
          anomalies={anomalies}
          sourceGroups={sourceGroups}
          onRetryMarket={() => void loadMarketStatus(true)}
          onRetrySync={() => void loadSyncStatus(true)}
          onRetryManual={() => void loadManualSeries(true)}
          onJumpToTab={handleJumpFromOverview}
        />
      ) : activeTab === "market" ? (
        <MarketDataTab
          state={marketState}
          onRetry={() => void loadMarketStatus(true)}
        />
      ) : activeTab === "macro" ? (
        <MacroSyncTab
          state={syncState}
          statusFilter={macroStatusFilter}
          sourceFilter={macroSourceFilter}
          coreFilter={macroCoreFilter}
          keyword={macroKeyword}
          onStatusFilterChange={setMacroStatusFilter}
          onSourceFilterChange={setMacroSourceFilter}
          onCoreFilterChange={setMacroCoreFilter}
          onKeywordChange={setMacroKeyword}
          onResetFilters={handleResetMacroFilters}
          onRetry={() => void loadSyncStatus(true)}
        />
      ) : (
        <ManualSeriesTab
          state={manualState}
          activeSeriesId={activeSeriesId}
          mutationBusy={mutationBusy}
          titleRef={manualTitleRef}
          onSelectSeries={handleSelectManualSeries}
          onCreate={openCreateDialog}
          onEdit={openEditDialog}
          onDelete={openDeleteDialog}
          onRetry={() => void loadManualSeries(true)}
        />
      )}

      <ManualObservationDialog
        key={editSeq}
        open={editOpen}
        onOpenChange={handleEditOpenChange}
        seriesId={activeSeriesId}
        seriesName={activeSeriesName}
        observation={editingObservation}
        saving={saving}
        onSubmit={handleSubmitObservation}
        serverError={serverError}
        formError={formError}
        returnFocusTo={manualTitleRef}
      />

      <DeleteObservationDialog
        key={deleteSeq}
        open={deleteOpen}
        onOpenChange={handleDeleteOpenChange}
        seriesName={activeSeriesName}
        observation={deletingObservation}
        deleting={deleting}
        onConfirm={handleConfirmDelete}
        serverError={serverError}
        formError={formError}
        returnFocusTo={manualTitleRef}
      />
    </div>
  );
}
