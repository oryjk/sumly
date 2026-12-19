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

export interface MacroSyncSeriesState {
  series_id: string;
  source: string;
  status: string;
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
  last_synced_at: string | null;
  states: MacroSyncSeriesState[];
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

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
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
    typeof value.source === 'string' &&
    isNonEmptyString(value.status) &&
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
    isNullableString(value.last_synced_at) &&
    Array.isArray(value.states) &&
    value.states.every(isMacroSyncSeriesState)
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
