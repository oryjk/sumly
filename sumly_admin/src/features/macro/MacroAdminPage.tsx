import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  AlertCircle,
  AlertTriangle,
  Database,
  Info,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  SearchX,
  Trash2,
} from "lucide-react";

import {
  deleteManualObservation,
  fetchMacroSyncStatus,
  fetchManualSeries,
  upsertManualObservation,
  type MacroSyncSeriesState,
  type MacroSyncStatusResponse,
  type ManualObservation,
  type ManualSeriesItem,
  type UpsertManualObservationPayload,
} from "@/api/adminMacro";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import type { ToastType } from "@/components/ui/toast";
import { AdminApiError } from "@/lib/apiClient";
import { formatBeijingTime } from "@/lib/format";
import { macroPath } from "@/lib/routes";
import type { NavigateOptions } from "@/lib/useAdminRoute";
import { DeleteObservationDialog } from "./DeleteObservationDialog";
import { ManualObservationDialog } from "./ManualObservationDialog";
import {
  MANUAL_SERIES_TABS,
  formatTons,
  parseMacroSeriesParam,
  sortObservationsDesc,
  toMacroSearchParams,
  type ManualSeriesTabId,
} from "./macroForm";
import {
  attentionCount,
  filterAndSortSyncStates,
  syncStatusMeta,
  type SyncStatusFilter,
} from "./syncStatusModel";

export interface MacroAdminPageProps {
  apiBase: string;
  token: string;
  routeSearch: string;
  onNavigate: (path: string, options?: NavigateOptions) => void;
  onUnauthorized: (message?: string) => void;
  onMustChangePassword: (message?: string) => void;
  onToast: (type: ToastType, title: string, description?: string) => void;
}

type ManualState =
  | { status: "loading" }
  | { status: "success"; series: ManualSeriesItem[] }
  | { status: "error"; message: string };

type SyncState =
  | { status: "loading" }
  | { status: "success"; data: MacroSyncStatusResponse }
  | { status: "error"; message: string };

const TOAST_SAVED_TITLE = "已保存并重算黄金温度";

export function MacroAdminPage({
  apiBase,
  token,
  routeSearch,
  onNavigate,
  onUnauthorized,
  onMustChangePassword,
  onToast,
}: MacroAdminPageProps) {
  const activeSeriesId = useMemo(() => parseMacroSeriesParam(routeSearch), [routeSearch]);

  const [manualState, setManualState] = useState<ManualState>({ status: "loading" });
  const [syncState, setSyncState] = useState<SyncState>({ status: "loading" });
  const [refreshingManual, setRefreshingManual] = useState(false);
  const [refreshingSync, setRefreshingSync] = useState(false);

  const [syncFilter, setSyncFilter] = useState<SyncStatusFilter>("all");
  const [syncKeyword, setSyncKeyword] = useState("");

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
  const manualRequestSeq = useRef(0);
  const syncRequestSeq = useRef(0);

  const mountedRef = useRef(false);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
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
          setManualState({ status: "success", series: data.series });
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

  useEffect(() => {
    void loadManualSeries(true);
    void loadSyncStatus(true);
    return () => {
      manualRequestSeq.current += 1;
      syncRequestSeq.current += 1;
    };
  }, [loadManualSeries, loadSyncStatus]);

  function handleRefreshAll() {
    void loadManualSeries(manualState.status !== "success");
    void loadSyncStatus(syncState.status !== "success");
  }

  function handleSelectTab(seriesId: ManualSeriesTabId) {
    onNavigateRef.current(`${macroPath()}${toMacroSearchParams(seriesId)}`);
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

  const activeTab =
    MANUAL_SERIES_TABS.find((tab) => tab.seriesId === activeSeriesId) ?? MANUAL_SERIES_TABS[0];

  const activeSeries: ManualSeriesItem | null =
    manualState.status === "success"
      ? (manualState.series.find((item) => item.series_id === activeSeriesId) ?? null)
      : null;

  const activeSeriesName = activeSeries?.name_zh || activeTab.label;

  const sortedObservations = useMemo(
    () => (activeSeries ? sortObservationsDesc(activeSeries.observations) : []),
    [activeSeries],
  );

  const filteredSyncStates = useMemo(() => {
    if (syncState.status !== "success") {
      return [];
    }
    return filterAndSortSyncStates(syncState.data.states, syncFilter, syncKeyword);
  }, [syncState, syncFilter, syncKeyword]);

  const syncAttentionTotal =
    syncState.status === "success" ? attentionCount(syncState.data) : 0;

  const refreshing = refreshingManual || refreshingSync;
  const mutationBusy = saving || deleting;

  return (
    <div className="macro-page">
      <div className="macro-page-bar">
        <p className="macro-page-intro">
          手工维护央行净购金数据并即时重算黄金温度，同时监控各宏观指标数据源的抓取健康状态。
        </p>
        <Button
          variant="secondary"
          disabled={refreshing || mutationBusy}
          onClick={handleRefreshAll}
        >
          <RefreshCw className={refreshing ? "icon-spin" : undefined} />
          刷新
        </Button>
      </div>

      {/* 区块 A：央行净购金手工维护 */}
      <Card className="macro-section-card">
        <div className="macro-section-header">
          <div className="macro-section-heading">
            <h2 ref={manualTitleRef} tabIndex={-1}>
              央行净购金手工维护
            </h2>
            <p className="macro-section-subtitle">
              录入或修订世界黄金协会（WGC）央行净购金数据，变更后自动触发黄金温度重算。
            </p>
          </div>
          <Button
            variant="primary"
            disabled={mutationBusy || manualState.status !== "success"}
            onClick={openCreateDialog}
          >
            <Plus />
            新增记录
          </Button>
        </div>

        <div className="macro-tab-group" role="group" aria-label="选择央行净购金序列">
          {MANUAL_SERIES_TABS.map((tab) => (
            <Button
              key={tab.seriesId}
              type="button"
              variant="secondary"
              aria-pressed={activeSeriesId === tab.seriesId}
              disabled={mutationBusy}
              onClick={() => handleSelectTab(tab.seriesId)}
            >
              {tab.label}
            </Button>
          ))}
        </div>

        {manualState.status === "loading" ? (
          <ManualSeriesSkeleton />
        ) : manualState.status === "error" ? (
          <div className="macro-state-box macro-state-error" role="alert">
            <EmptyState
              icon={
                <span className="macro-state-icon" aria-hidden="true">
                  <AlertCircle />
                </span>
              }
              title="央行净购金序列加载失败"
              description={manualState.message}
              action={
                <Button variant="secondary" onClick={() => void loadManualSeries(true)}>
                  <RefreshCw />
                  重试
                </Button>
              }
            />
          </div>
        ) : !activeSeries ? (
          <div className="macro-state-box">
            <EmptyState
              icon={
                <span className="macro-state-icon" aria-hidden="true">
                  <Database />
                </span>
              }
              title="未找到对应序列"
              description={`后端未返回 ${activeSeriesId} 的配置记录`}
            />
          </div>
        ) : (
          <>
            <div className="macro-series-meta">
              <div className="macro-series-meta-main">
                <span className="macro-series-name">{activeSeries.name_zh || activeSeries.series_id}</span>
                <span className="macro-mono-muted">
                  最新观测日：{activeSeries.latest_obs_date || "暂无"}
                </span>
                <span className="macro-mono-muted">
                  共 {activeSeries.observations.length} 条 · 单位：{activeSeries.unit || "吨"}
                </span>
              </div>
              <div className="macro-series-meta-status">
                {activeSeries.stale ? (
                  <Badge variant="warning">
                    <AlertTriangle aria-hidden="true" />
                    数据陈旧
                  </Badge>
                ) : (
                  <Badge variant="success">数据正常</Badge>
                )}
              </div>
            </div>

            {activeSeries.stale && activeSeries.stale_reason ? (
              <div className="macro-stale-banner" role="status">
                <AlertTriangle className="macro-stale-banner-icon" aria-hidden="true" />
                <p className="macro-stale-banner-text">{activeSeries.stale_reason}</p>
              </div>
            ) : null}

            <Separator />

            {sortedObservations.length === 0 ? (
              <div className="macro-state-box">
                <EmptyState
                  icon={
                    <span className="macro-state-icon" aria-hidden="true">
                      <Database />
                    </span>
                  }
                  title="还没有手工录入记录"
                  description="点击右上角「新增记录」录入第一条央行净购金数据"
                />
              </div>
            ) : (
              <div className="macro-obs-list">
                <div className="macro-obs-header" aria-hidden="true">
                  <span>观测日</span>
                  <span>发布日</span>
                  <span>净购金</span>
                  <span className="macro-obs-header-actions">操作</span>
                </div>
                {sortedObservations.map((observation) => (
                  <div key={observation.obs_date} className="macro-obs-row">
                    <div className="macro-obs-cell-date">
                      <span className="macro-cell-label">观测日</span>
                      <span className="macro-obs-date-primary">{observation.obs_date}</span>
                      {observation.period_end && observation.period_end !== observation.obs_date ? (
                        <span className="macro-mono-muted">周期末 {observation.period_end}</span>
                      ) : null}
                    </div>
                    <div className="macro-obs-cell-release">
                      <span className="macro-cell-label">发布日</span>
                      <span className="macro-mono-text">{observation.release_date || "—"}</span>
                    </div>
                    <div className="macro-obs-cell-value">
                      <span className="macro-cell-label">净购金</span>
                      <span className="macro-obs-tons">{formatTons(observation.value)}</span>
                    </div>
                    <div className="macro-obs-cell-actions">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={mutationBusy}
                        onClick={() => openEditDialog(observation)}
                      >
                        <Pencil />
                        编辑
                      </Button>
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        disabled={mutationBusy}
                        onClick={() => openDeleteDialog(observation)}
                      >
                        <Trash2 />
                        删除
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </Card>

      {/* 区块 B：宏观抓取健康看板 */}
      <Card className="macro-section-card">
        <div className="macro-section-header">
          <div className="macro-section-heading">
            <h2>宏观抓取健康看板</h2>
            <p className="macro-section-subtitle">
              按异常优先排序，展示各宏观指标最近一次抓取状态、覆盖样本行数与失败原因。
            </p>
          </div>
        </div>

        <SyncHealthSection
          state={syncState}
          filter={syncFilter}
          keyword={syncKeyword}
          attentionTotal={syncAttentionTotal}
          filteredStates={filteredSyncStates}
          onFilterChange={setSyncFilter}
          onKeywordChange={setSyncKeyword}
          onRetry={() => void loadSyncStatus(true)}
        />
      </Card>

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

function SyncHealthSection({
  state,
  filter,
  keyword,
  attentionTotal,
  filteredStates,
  onFilterChange,
  onKeywordChange,
  onRetry,
}: {
  state: SyncState;
  filter: SyncStatusFilter;
  keyword: string;
  attentionTotal: number;
  filteredStates: MacroSyncSeriesState[];
  onFilterChange: (next: SyncStatusFilter) => void;
  onKeywordChange: (next: string) => void;
  onRetry: () => void;
}) {
  if (state.status === "loading") {
    return <SyncHealthSkeleton />;
  }

  if (state.status === "error") {
    return (
      <div className="macro-state-box macro-state-error" role="alert">
        <EmptyState
          icon={
            <span className="macro-state-icon" aria-hidden="true">
              <AlertCircle />
            </span>
          }
          title="宏观抓取健康状态加载失败"
          description={state.message}
          action={
            <Button variant="secondary" onClick={onRetry}>
              <RefreshCw />
              重试
            </Button>
          }
        />
      </div>
    );
  }

  const { data } = state;

  const filterOptions: ReadonlyArray<{ value: SyncStatusFilter; label: string }> = [
    { value: "all", label: `全部 (${data.total_series})` },
    {
      value: "attention",
      label: attentionTotal > 0 ? `仅异常与降级 (${attentionTotal})` : "仅异常与降级",
    },
    { value: "ok", label: `正常 (${data.ok_count})` },
  ];

  let listContent: ReactNode;
  if (data.states.length === 0) {
    listContent = (
      <div className="macro-state-box">
        <EmptyState
          icon={
            <span className="macro-state-icon" aria-hidden="true">
              <Database />
            </span>
          }
          title="暂无同步状态记录"
          description="后端尚未产生宏观序列抓取记录"
        />
      </div>
    );
  } else if (filteredStates.length === 0) {
    listContent = (
      <div className="macro-state-box">
        <EmptyState
          icon={
            <span className="macro-state-icon" aria-hidden="true">
              <SearchX />
            </span>
          }
          title="没有符合条件的宏观指标"
          description="试试切换状态筛选或清空搜索关键词"
        />
      </div>
    );
  } else {
    listContent = (
      <div className="macro-sync-list">
        <div className="macro-sync-header" aria-hidden="true">
          <span>指标 ID</span>
          <span>数据源</span>
          <span>状态</span>
          <span>最新观测日</span>
          <span className="macro-sync-header-rows">样本行数</span>
        </div>
        {filteredStates.map((item) => {
          const meta = syncStatusMeta(item.status);
          const errorText = item.last_error.trim();
          return (
            <div key={item.series_id} className="macro-sync-row">
              <div className="macro-sync-row-main">
                <div className="macro-sync-cell-series">
                  <span className="macro-sync-series-id">{item.series_id}</span>
                  {item.last_synced_at ? (
                    <span className="macro-mono-muted">
                      同步于 {formatBeijingTime(item.last_synced_at)}
                    </span>
                  ) : null}
                </div>
                <div className="macro-sync-cell-source">
                  <Badge variant="secondary">{item.source || "—"}</Badge>
                </div>
                <div className="macro-sync-cell-status">
                  <Badge variant={meta.variant}>{meta.label}</Badge>
                </div>
                <div className="macro-sync-cell-date">
                  <span className="macro-cell-label">最新观测日</span>
                  <span className="macro-mono-text">{item.latest_obs_date || "—"}</span>
                </div>
                <div className="macro-sync-cell-rows">
                  <span className="macro-cell-label">样本行数</span>
                  <span className="macro-mono-text">{item.row_count} 行</span>
                </div>
              </div>
              {errorText ? (
                <div className="macro-sync-error-box">
                  <AlertCircle className="macro-sync-error-icon" aria-hidden="true" />
                  <span className="macro-sync-error-text">{errorText}</span>
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <>
      <dl className="macro-sync-summary">
        <div className="macro-stat-card">
          <dt className="macro-stat-label">总指标数</dt>
          <dd className="macro-stat-value">{data.total_series}</dd>
        </div>
        <div className="macro-stat-card">
          <dt className="macro-stat-label">正常</dt>
          <dd className="macro-stat-value" data-tone="success">
            {data.ok_count}
          </dd>
        </div>
        <div className="macro-stat-card">
          <dt className="macro-stat-label">降级</dt>
          <dd className="macro-stat-value" data-tone={data.degraded_count > 0 ? "warning" : undefined}>
            {data.degraded_count}
          </dd>
        </div>
        <div className="macro-stat-card">
          <dt className="macro-stat-label">错误</dt>
          <dd className="macro-stat-value" data-tone={data.error_count > 0 ? "destructive" : undefined}>
            {data.error_count}
          </dd>
        </div>
        <div className="macro-stat-card macro-stat-card-time">
          <dt className="macro-stat-label">最近同步时间</dt>
          <dd className="macro-stat-value macro-stat-value-time">
            {formatBeijingTime(data.last_synced_at)}
          </dd>
        </div>
      </dl>

      {data.pending_count > 0 || data.skipped_count > 0 ? (
        <p className="macro-sync-footnote">
          <Info aria-hidden="true" />
          <span>
            另有待同步 {data.pending_count} 项、已跳过 {data.skipped_count} 项。
          </span>
        </p>
      ) : null}

      <div className="macro-sync-toolbar">
        <div className="macro-filter-group" role="group" aria-label="按抓取状态筛选">
          {filterOptions.map((option) => (
            <Button
              key={option.value}
              type="button"
              variant="ghost"
              size="sm"
              aria-pressed={filter === option.value}
              onClick={() => onFilterChange(option.value)}
            >
              {option.label}
            </Button>
          ))}
        </div>

        <div className="macro-search-wrap">
          <Search className="macro-search-icon" aria-hidden="true" />
          <Input
            className="macro-search-input"
            type="text"
            inputMode="search"
            autoComplete="off"
            spellCheck={false}
            placeholder="搜索 series_id 或数据源"
            aria-label="搜索 series_id 或数据源"
            value={keyword}
            onChange={(event) => onKeywordChange(event.target.value)}
          />
        </div>
      </div>

      {listContent}
    </>
  );
}

function ManualSeriesSkeleton() {
  return (
    <div className="macro-skeleton-block" role="status" aria-label="正在加载央行净购金序列">
      <div className="macro-skeleton-meta" aria-hidden="true">
        <Skeleton className="macro-skeleton-line-lg" />
        <Skeleton className="macro-skeleton-badge" />
      </div>
      {[0, 1, 2, 3].map((index) => (
        <div key={index} className="macro-skeleton-row" aria-hidden="true">
          <Skeleton className="macro-skeleton-line-md" />
          <Skeleton className="macro-skeleton-line-sm" />
        </div>
      ))}
    </div>
  );
}

function SyncHealthSkeleton() {
  return (
    <div className="macro-skeleton-block" role="status" aria-label="正在加载宏观抓取健康状态">
      <div className="macro-sync-summary" aria-hidden="true">
        {[0, 1, 2, 3, 4].map((index) => (
          <div key={index} className="macro-stat-card">
            <Skeleton className="macro-skeleton-line-sm" />
            <Skeleton className="macro-skeleton-line-md" />
          </div>
        ))}
      </div>
      {[0, 1, 2, 3].map((index) => (
        <div key={index} className="macro-skeleton-row" aria-hidden="true">
          <Skeleton className="macro-skeleton-line-lg" />
          <Skeleton className="macro-skeleton-badge" />
        </div>
      ))}
    </div>
  );
}
