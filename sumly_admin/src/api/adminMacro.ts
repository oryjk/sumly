import { AdminApiError, adminRequest } from '../lib/apiClient.ts';

export interface ManualObservation {
  obs_date: string;
  period_end: string;
  release_date: string;
  value: number;
}

export interface ManualSeriesItem {
  series_id: string;
  name_zh: string;
  unit: string;
  frequency: string;
  latest_obs_date: string;
  stale: boolean;
  stale_reason: string;
  observations: ManualObservation[];
}

export interface ManualSeriesListResponse {
  series: ManualSeriesItem[];
}

export interface UpsertManualObservationPayload {
  obs_date: string;
  release_date?: string;
  value: number;
  note: string;
}

export interface UpsertManualObservationResponse {
  series_id: string;
  obs_date: string;
  period_end: string;
  release_date: string;
  value: number;
  recomputed: boolean;
}

export interface DeleteManualObservationPayload {
  note: string;
}

export interface DeleteManualObservationResponse {
  series_id: string;
  obs_date: string;
  deleted: boolean;
  recomputed: boolean;
}

export type MacroFreshness = 'fresh' | 'stale' | 'error' | 'pending' | 'skipped' | (string & {});

export interface MacroSyncSeriesState {
  series_id: string;
  name_zh: string;
  section: string;
  section_name_zh: string;
  frequency: string;
  unit: string;
  usage_tags: string[];
  is_core: boolean;
  source: string;
  status: string;
  freshness: MacroFreshness;
  lag_days: number | null;
  stale_threshold_days: number;
  last_synced_at: string | null;
  last_success_at: string | null;
  last_error: string;
  row_count: number;
  latest_obs_date: string | null;
}

export interface MacroSyncStatusResponse {
  total_series: number;
  ok_count: number;
  degraded_count: number;
  error_count: number;
  skipped_count: number;
  pending_count: number;
  fresh_count: number;
  stale_count: number;
  syncing: boolean;
  last_synced_at: string | null;
  last_triggered_at: string | null;
  states: MacroSyncSeriesState[];
}

export interface TriggerMacroSyncResponse {
  triggered: boolean;
  syncing: boolean;
  message: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isNullableString(value: unknown): value is string | null {
  return typeof value === 'string' || value === null;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isNullableFiniteNumber(value: unknown): value is number | null {
  return value === null || isFiniteNumber(value);
}

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === 'string');
}

export function isManualObservation(value: unknown): value is ManualObservation {
  return (
    isRecord(value) &&
    isNonEmptyString(value.obs_date) &&
    typeof value.period_end === 'string' &&
    typeof value.release_date === 'string' &&
    isFiniteNumber(value.value)
  );
}

export function isManualSeriesItem(value: unknown): value is ManualSeriesItem {
  return (
    isRecord(value) &&
    isNonEmptyString(value.series_id) &&
    typeof value.name_zh === 'string' &&
    typeof value.unit === 'string' &&
    typeof value.frequency === 'string' &&
    typeof value.latest_obs_date === 'string' &&
    typeof value.stale === 'boolean' &&
    typeof value.stale_reason === 'string' &&
    Array.isArray(value.observations) &&
    value.observations.every(isManualObservation)
  );
}

export function isManualSeriesListResponse(value: unknown): value is ManualSeriesListResponse {
  return (
    isRecord(value) &&
    Array.isArray(value.series) &&
    value.series.every(isManualSeriesItem)
  );
}

export function isUpsertManualObservationResponse(
  value: unknown,
): value is UpsertManualObservationResponse {
  return (
    isRecord(value) &&
    isNonEmptyString(value.series_id) &&
    isNonEmptyString(value.obs_date) &&
    typeof value.period_end === 'string' &&
    typeof value.release_date === 'string' &&
    isFiniteNumber(value.value) &&
    typeof value.recomputed === 'boolean'
  );
}

export function isDeleteManualObservationResponse(
  value: unknown,
): value is DeleteManualObservationResponse {
  return (
    isRecord(value) &&
    isNonEmptyString(value.series_id) &&
    isNonEmptyString(value.obs_date) &&
    typeof value.deleted === 'boolean' &&
    typeof value.recomputed === 'boolean'
  );
}

export function isMacroSyncSeriesState(value: unknown): value is MacroSyncSeriesState {
  return (
    isRecord(value) &&
    isNonEmptyString(value.series_id) &&
    typeof value.name_zh === 'string' &&
    typeof value.section === 'string' &&
    typeof value.section_name_zh === 'string' &&
    typeof value.frequency === 'string' &&
    typeof value.unit === 'string' &&
    isStringArray(value.usage_tags) &&
    typeof value.is_core === 'boolean' &&
    typeof value.source === 'string' &&
    isNonEmptyString(value.status) &&
    typeof value.freshness === 'string' &&
    isNullableFiniteNumber(value.lag_days) &&
    isNonNegativeInt(value.stale_threshold_days) &&
    isNullableString(value.last_synced_at) &&
    isNullableString(value.last_success_at) &&
    typeof value.last_error === 'string' &&
    isNonNegativeInt(value.row_count) &&
    isNullableString(value.latest_obs_date)
  );
}

export function isMacroSyncStatusResponse(value: unknown): value is MacroSyncStatusResponse {
  return (
    isRecord(value) &&
    isNonNegativeInt(value.total_series) &&
    isNonNegativeInt(value.ok_count) &&
    isNonNegativeInt(value.degraded_count) &&
    isNonNegativeInt(value.error_count) &&
    isNonNegativeInt(value.skipped_count) &&
    isNonNegativeInt(value.pending_count) &&
    isNonNegativeInt(value.fresh_count) &&
    isNonNegativeInt(value.stale_count) &&
    typeof value.syncing === 'boolean' &&
    isNullableString(value.last_synced_at) &&
    isNullableString(value.last_triggered_at) &&
    Array.isArray(value.states) &&
    value.states.every(isMacroSyncSeriesState)
  );
}

export function isTriggerMacroSyncResponse(value: unknown): value is TriggerMacroSyncResponse {
  return (
    isRecord(value) &&
    typeof value.triggered === 'boolean' &&
    typeof value.syncing === 'boolean' &&
    typeof value.message === 'string'
  );
}

export async function fetchManualSeries(
  apiBase: string,
  token: string,
): Promise<ManualSeriesListResponse> {
  const data: unknown = await adminRequest<unknown>(apiBase, token, '/admin/macro/manual-series', {
    method: 'GET',
  });
  if (!isManualSeriesListResponse(data)) {
    throw new AdminApiError('手工宏观序列数据格式异常，请稍后重试', { status: 502 });
  }
  return data;
}

export async function upsertManualObservation(
  apiBase: string,
  token: string,
  seriesId: string,
  payload: UpsertManualObservationPayload,
): Promise<UpsertManualObservationResponse> {
  const body: UpsertManualObservationPayload = {
    obs_date: payload.obs_date,
    value: payload.value,
    note: payload.note,
    ...(payload.release_date !== undefined ? { release_date: payload.release_date } : {}),
  };
  const data: unknown = await adminRequest<unknown>(
    apiBase,
    token,
    `/admin/macro/manual-series/${encodeURIComponent(seriesId)}/observations`,
    {
      method: 'PUT',
      body: JSON.stringify(body),
    },
  );
  if (!isUpsertManualObservationResponse(data)) {
    throw new AdminApiError('保存结果数据格式异常，请稍后重试', { status: 502 });
  }
  return data;
}

export async function deleteManualObservation(
  apiBase: string,
  token: string,
  seriesId: string,
  obsDate: string,
  payload: DeleteManualObservationPayload,
): Promise<DeleteManualObservationResponse> {
  const data: unknown = await adminRequest<unknown>(
    apiBase,
    token,
    `/admin/macro/manual-series/${encodeURIComponent(seriesId)}/observations/${encodeURIComponent(obsDate)}`,
    {
      method: 'DELETE',
      body: JSON.stringify({ note: payload.note }),
    },
  );
  if (!isDeleteManualObservationResponse(data)) {
    throw new AdminApiError('删除结果数据格式异常，请稍后重试', { status: 502 });
  }
  return data;
}

export async function fetchMacroSyncStatus(
  apiBase: string,
  token: string,
): Promise<MacroSyncStatusResponse> {
  const data: unknown = await adminRequest<unknown>(apiBase, token, '/admin/macro/sync-status', {
    method: 'GET',
  });
  if (!isMacroSyncStatusResponse(data)) {
    throw new AdminApiError('宏观抓取状态数据格式异常，请稍后重试', { status: 502 });
  }
  return data;
}

export async function triggerMacroSyncNow(
  apiBase: string,
  token: string,
): Promise<TriggerMacroSyncResponse> {
  const data: unknown = await adminRequest<unknown>(apiBase, token, '/admin/macro/sync-now', {
    method: 'POST',
  });
  if (!isTriggerMacroSyncResponse(data)) {
    throw new AdminApiError('触发宏观同步结果格式异常，请稍后重试', { status: 502 });
  }
  return data;
}
