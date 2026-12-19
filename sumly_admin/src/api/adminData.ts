import { AdminApiError, adminRequest } from '../lib/apiClient.ts';

export type MarketFeedKind = 'realtime' | 'intraday' | 'daily' | 'static' | (string & {});

export type MarketFeedHealthStatus =
  | 'ok'
  | 'closed'
  | 'degraded'
  | 'stale'
  | 'error'
  | 'static'
  | (string & {});

export interface MarketFeedItem {
  id: string;
  instrument_id: string;
  instrument_name: string;
  kind: MarketFeedKind;
  kind_label: string;
  used_by_ios: boolean;
  primary_source: string;
  secondary_source: string;
  active_source: string;
  in_fallback: boolean;
  status: MarketFeedHealthStatus;
  status_label: string;
  status_reason: string;
  trading: boolean;
  latest_value: number | null;
  unit: string;
  latest_data_at: string | null;
  latest_data_date: string;
  last_synced_at: string | null;
  lag_seconds: number | null;
  stale_threshold_label: string;
  row_count: number;
  consecutive_failures: number;
  last_error: string;
  last_anomaly_at: string | null;
  last_anomaly_detail: string;
}

export interface MarketInstrumentStatus {
  id: string;
  name: string;
  symbol: string;
  unit: string;
  used_by_ios: boolean;
  trading: boolean;
  session_label: string;
  feeds: MarketFeedItem[];
}

export interface MarketStatusResponse {
  checked_at: string;
  total_feeds: number;
  healthy_count: number;
  degraded_count: number;
  stale_count: number;
  error_count: number;
  instruments: MarketInstrumentStatus[];
  static_feeds: MarketFeedItem[];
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

function isNullableFiniteNumber(value: unknown): value is number | null {
  return value === null || (typeof value === 'number' && Number.isFinite(value));
}

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

export function isMarketFeedItem(value: unknown): value is MarketFeedItem {
  return (
    isRecord(value) &&
    isNonEmptyString(value.id) &&
    typeof value.instrument_id === 'string' &&
    typeof value.instrument_name === 'string' &&
    isNonEmptyString(value.kind) &&
    typeof value.kind_label === 'string' &&
    typeof value.used_by_ios === 'boolean' &&
    typeof value.primary_source === 'string' &&
    typeof value.secondary_source === 'string' &&
    typeof value.active_source === 'string' &&
    typeof value.in_fallback === 'boolean' &&
    isNonEmptyString(value.status) &&
    typeof value.status_label === 'string' &&
    typeof value.status_reason === 'string' &&
    typeof value.trading === 'boolean' &&
    isNullableFiniteNumber(value.latest_value) &&
    typeof value.unit === 'string' &&
    isNullableString(value.latest_data_at) &&
    typeof value.latest_data_date === 'string' &&
    isNullableString(value.last_synced_at) &&
    isNullableFiniteNumber(value.lag_seconds) &&
    typeof value.stale_threshold_label === 'string' &&
    isNonNegativeInt(value.row_count) &&
    isNonNegativeInt(value.consecutive_failures) &&
    typeof value.last_error === 'string' &&
    isNullableString(value.last_anomaly_at) &&
    typeof value.last_anomaly_detail === 'string'
  );
}

export function isMarketInstrumentStatus(value: unknown): value is MarketInstrumentStatus {
  return (
    isRecord(value) &&
    isNonEmptyString(value.id) &&
    typeof value.name === 'string' &&
    typeof value.symbol === 'string' &&
    typeof value.unit === 'string' &&
    typeof value.used_by_ios === 'boolean' &&
    typeof value.trading === 'boolean' &&
    typeof value.session_label === 'string' &&
    Array.isArray(value.feeds) &&
    value.feeds.every(isMarketFeedItem)
  );
}

export function isMarketStatusResponse(value: unknown): value is MarketStatusResponse {
  return (
    isRecord(value) &&
    isNonEmptyString(value.checked_at) &&
    isNonNegativeInt(value.total_feeds) &&
    isNonNegativeInt(value.healthy_count) &&
    isNonNegativeInt(value.degraded_count) &&
    isNonNegativeInt(value.stale_count) &&
    isNonNegativeInt(value.error_count) &&
    Array.isArray(value.instruments) &&
    value.instruments.every(isMarketInstrumentStatus) &&
    Array.isArray(value.static_feeds) &&
    value.static_feeds.every(isMarketFeedItem)
  );
}

export async function fetchMarketStatus(
  apiBase: string,
  token: string,
): Promise<MarketStatusResponse> {
  const data: unknown = await adminRequest<unknown>(apiBase, token, '/admin/data/market-status', {
    method: 'GET',
  });
  if (!isMarketStatusResponse(data)) {
    throw new AdminApiError('行情数据健康状态格式异常，请稍后重试', { status: 502 });
  }
  return data;
}
