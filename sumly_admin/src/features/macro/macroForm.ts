import type {
  ManualObservation,
  UpsertManualObservationPayload,
} from "../../api/adminMacro.ts";

export const MAX_NOTE_LENGTH = 200;
export const MIN_TONS_VALUE = -5000;
export const MAX_TONS_VALUE = 5000;

export const QUARTERLY_SERIES_ID = "CB_GOLD_NET_QUARTERLY";
export const ANNUAL_SERIES_ID = "CB_GOLD_NET";

export type ManualSeriesTabId = typeof QUARTERLY_SERIES_ID | typeof ANNUAL_SERIES_ID;

export const MANUAL_SERIES_TABS: ReadonlyArray<{
  seriesId: ManualSeriesTabId;
  label: string;
  shortLabel: string;
}> = [
  { seriesId: QUARTERLY_SERIES_ID, label: "季频（CB_GOLD_NET_QUARTERLY）", shortLabel: "季频" },
  { seriesId: ANNUAL_SERIES_ID, label: "年频（CB_GOLD_NET）", shortLabel: "年频" },
];

export type ObservationFormValues = {
  obsDate: string;
  releaseDate: string;
  value: string;
  note: string;
};

export type ObservationFormErrors = {
  obs_date?: string;
  release_date?: string;
  value?: string;
  note?: string;
};

export type MacroServerErrorTarget = "obs_date" | "release_date" | "value" | "note" | "form";

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DECIMAL_NUMBER_RE = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/;

const TONS_FORMATTER = new Intl.NumberFormat("zh-CN", {
  maximumFractionDigits: 2,
});

export function isValidCalendarDate(raw: string): boolean {
  const match = ISO_DATE_RE.exec(raw);
  if (!match) {
    return false;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function validateNote(note: string): string | null {
  const trimmed = note.trim();
  if (!trimmed) {
    return "请填写操作备注";
  }
  if (Array.from(trimmed).length > MAX_NOTE_LENGTH) {
    return `操作备注最多 ${MAX_NOTE_LENGTH} 个字`;
  }
  return null;
}

export function parseTonsValue(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed || !DECIMAL_NUMBER_RE.test(trimmed)) {
    return null;
  }
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

export function validateObservationForm(values: ObservationFormValues): ObservationFormErrors {
  const errors: ObservationFormErrors = {};
  const obsDate = values.obsDate.trim();
  const releaseDate = values.releaseDate.trim();

  const obsDateValid = isValidCalendarDate(obsDate);
  if (!obsDate) {
    errors.obs_date = "请填写观测日（YYYY-MM-DD）";
  } else if (!obsDateValid) {
    errors.obs_date = "观测日必须是合法的 YYYY-MM-DD 日期";
  }

  if (releaseDate) {
    if (!isValidCalendarDate(releaseDate)) {
      errors.release_date = "发布日必须是合法的 YYYY-MM-DD 日期";
    } else if (obsDateValid && releaseDate < obsDate) {
      errors.release_date = "发布日不能早于观测日";
    }
  }

  const rawValue = values.value.trim();
  if (!rawValue) {
    errors.value = "请填写净购金吨数";
  } else {
    const num = parseTonsValue(rawValue);
    if (num === null) {
      errors.value = "请输入合法数字";
    } else if (num < MIN_TONS_VALUE || num > MAX_TONS_VALUE) {
      errors.value = `净购金吨数需在 ${MIN_TONS_VALUE} 至 ${MAX_TONS_VALUE} 之间`;
    }
  }

  const noteError = validateNote(values.note);
  if (noteError !== null) {
    errors.note = noteError;
  }

  return errors;
}

export function buildObservationPayload(
  values: ObservationFormValues,
): UpsertManualObservationPayload {
  const errors = validateObservationForm(values);
  if (Object.keys(errors).length > 0) {
    throw new Error("表单未通过校验");
  }

  const obsDate = values.obsDate.trim();
  const releaseDate = values.releaseDate.trim();
  const value = parseTonsValue(values.value);
  if (value === null) {
    throw new Error("表单未通过校验");
  }
  const note = values.note.trim();

  return releaseDate
    ? { obs_date: obsDate, release_date: releaseDate, value, note }
    : { obs_date: obsDate, value, note };
}

export function initialObservationFormValues(
  observation: ManualObservation | null,
): ObservationFormValues {
  if (!observation) {
    return { obsDate: "", releaseDate: "", value: "", note: "" };
  }
  return {
    obsDate: observation.obs_date,
    releaseDate: observation.release_date,
    value: String(observation.value),
    note: "",
  };
}

export function locateMacroServerError(message: string): MacroServerErrorTarget {
  const rawCandidates: Array<{ target: Exclude<MacroServerErrorTarget, "form">; index: number }> = [
    { target: "obs_date", index: message.search(/\bobs_date\b/i) },
    { target: "release_date", index: message.search(/\brelease_date\b/i) },
    { target: "value", index: message.search(/\bvalue\b/i) },
    { target: "note", index: message.search(/\bnote\b/i) },
  ];
  const candidates = rawCandidates.filter((item) => item.index !== -1);

  if (candidates.length === 0) {
    return "form";
  }
  candidates.sort((left, right) => left.index - right.index);
  return candidates[0].target;
}

export function fieldErrorMessage(
  local: string | null | undefined,
  server: string | undefined,
): string | undefined {
  if (local && server) {
    return `${local}（服务端：${server}）`;
  }
  if (server) {
    return `服务端：${server}`;
  }
  return local || undefined;
}

export function parseMacroSeriesParam(search: string): ManualSeriesTabId {
  const params = new URLSearchParams(search);
  const raw = params.get("series")?.trim();
  if (raw === ANNUAL_SERIES_ID || raw?.toLowerCase() === "annual") {
    return ANNUAL_SERIES_ID;
  }
  return QUARTERLY_SERIES_ID;
}

export function manualSeriesQueryAlias(seriesId: ManualSeriesTabId): "quarterly" | "annual" {
  return seriesId === ANNUAL_SERIES_ID ? "annual" : "quarterly";
}

export function toMacroSearchParams(seriesId: ManualSeriesTabId): string {
  if (seriesId === QUARTERLY_SERIES_ID) {
    return "";
  }
  const params = new URLSearchParams();
  params.set("series", seriesId);
  return `?${params.toString()}`;
}

export function sortObservationsDesc(
  observations: readonly ManualObservation[],
): ManualObservation[] {
  return [...observations].sort((left, right) => right.obs_date.localeCompare(left.obs_date, "en"));
}

export function formatTons(value: number): string {
  if (!Number.isFinite(value)) {
    return "—";
  }
  // 避免 -0 显示为 "-0 吨"
  const normalized = Object.is(value, -0) ? 0 : value;
  return `${TONS_FORMATTER.format(normalized)} 吨`;
}
