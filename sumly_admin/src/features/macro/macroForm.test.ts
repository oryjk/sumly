import assert from "node:assert/strict";
import test from "node:test";

import {
  ANNUAL_SERIES_ID,
  MAX_NOTE_LENGTH,
  QUARTERLY_SERIES_ID,
  buildObservationPayload,
  fieldErrorMessage,
  formatTons,
  initialObservationFormValues,
  isValidCalendarDate,
  locateMacroServerError,
  manualSeriesQueryAlias,
  parseMacroSeriesParam,
  sortObservationsDesc,
  toMacroSearchParams,
  validateNote,
  validateObservationForm,
} from "./macroForm.ts";

test("isValidCalendarDate accepts real YYYY-MM-DD dates and rejects impossible ones", () => {
  assert.equal(isValidCalendarDate("2026-03-31"), true);
  assert.equal(isValidCalendarDate("2024-02-29"), true); // leap year
  assert.equal(isValidCalendarDate("2025-02-29"), false); // non-leap year
  assert.equal(isValidCalendarDate("2026-02-30"), false);
  assert.equal(isValidCalendarDate("2026-04-31"), false);
  assert.equal(isValidCalendarDate("2026-13-01"), false);
  assert.equal(isValidCalendarDate("2026-00-10"), false);
  assert.equal(isValidCalendarDate("2026-3-31"), false);
  assert.equal(isValidCalendarDate("not-a-date"), false);
  assert.equal(isValidCalendarDate(""), false);
});

test("validateNote checks trimmed code point length between 1 and 200", () => {
  assert.ok(validateNote("") !== null);
  assert.ok(validateNote("   \n\t  ") !== null);
  assert.equal(validateNote("WGC 2026 Q1 数据录入"), null);
  // Supplementary plane characters (emoji) count as 1 code point each
  assert.equal(validateNote("🪙".repeat(MAX_NOTE_LENGTH)), null);
  assert.ok(validateNote("🪙".repeat(MAX_NOTE_LENGTH + 1)) !== null);
});

test("validateObservationForm validates obs_date, release_date, value bounds and note", () => {
  // Valid with optional release_date omitted
  assert.deepEqual(
    validateObservationForm({
      obsDate: "2026-03-31",
      releaseDate: "",
      value: "245.5",
      note: "WGC 报告",
    }),
    {},
  );

  // Valid boundary values and release_date equal to obs_date
  assert.deepEqual(
    validateObservationForm({
      obsDate: "2026-03-31",
      releaseDate: "2026-03-31",
      value: "-5000",
      note: "边界测试",
    }),
    {},
  );
  assert.deepEqual(
    validateObservationForm({
      obsDate: "2026-03-31",
      releaseDate: "2026-04-30",
      value: "5000",
      note: "边界测试",
    }),
    {},
  );

  // Release date earlier than obs_date
  const earlierRelease = validateObservationForm({
    obsDate: "2026-03-31",
    releaseDate: "2026-03-30",
    value: "100",
    note: "测试",
  });
  assert.ok(earlierRelease.release_date);
  assert.equal(earlierRelease.obs_date, undefined);

  // Invalid release date format
  const badRelease = validateObservationForm({
    obsDate: "2026-03-31",
    releaseDate: "2026-02-30",
    value: "100",
    note: "测试",
  });
  assert.ok(badRelease.release_date);

  // Out of bounds / non-numeric values
  for (const badVal of ["", "   ", "abc", "Infinity", "NaN", "0x10", "-5000.01", "5000.01"]) {
    const errors = validateObservationForm({
      obsDate: "2026-03-31",
      releaseDate: "",
      value: badVal,
      note: "测试",
    });
    assert.ok(errors.value, `expected error for value=${JSON.stringify(badVal)}`);
  }

  // Missing / invalid obs_date and note reported together
  const allMissing = validateObservationForm({
    obsDate: "2025-02-29",
    releaseDate: "2025-02-30",
    value: "",
    note: "   ",
  });
  assert.ok(allMissing.obs_date);
  assert.ok(allMissing.release_date);
  assert.ok(allMissing.value);
  assert.ok(allMissing.note);
});

test("buildObservationPayload builds trimmed payload and refuses invalid values", () => {
  assert.deepEqual(
    buildObservationPayload({
      obsDate: " 2026-03-31 ",
      releaseDate: " 2026-04-30 ",
      value: " 245.5 ",
      note: "  WGC Q1  ",
    }),
    {
      obs_date: "2026-03-31",
      release_date: "2026-04-30",
      value: 245.5,
      note: "WGC Q1",
    },
  );

  // Omits release_date when blank
  assert.deepEqual(
    buildObservationPayload({
      obsDate: "2025-12-31",
      releaseDate: "   ",
      value: "-12.25",
      note: "年度修订",
    }),
    {
      obs_date: "2025-12-31",
      value: -12.25,
      note: "年度修订",
    },
  );

  assert.throws(() =>
    buildObservationPayload({
      obsDate: "",
      releaseDate: "",
      value: "100",
      note: "测试",
    }),
  );
});

test("initialObservationFormValues prefills existing observation with empty note", () => {
  assert.deepEqual(initialObservationFormValues(null), {
    obsDate: "",
    releaseDate: "",
    value: "",
    note: "",
  });

  assert.deepEqual(
    initialObservationFormValues({
      obs_date: "2026-03-31",
      period_end: "2026-03-31",
      release_date: "2026-04-30",
      value: 245.5,
    }),
    {
      obsDate: "2026-03-31",
      releaseDate: "2026-04-30",
      value: "245.5",
      note: "",
    },
  );
});

test("locateMacroServerError maps field mentions and falls back to form", () => {
  assert.equal(locateMacroServerError("obs_date must be YYYY-MM-DD"), "obs_date");
  assert.equal(locateMacroServerError("release_date must be >= obs_date"), "release_date");
  assert.equal(locateMacroServerError("value out of range"), "value");
  assert.equal(locateMacroServerError("note is required"), "note");
  assert.equal(locateMacroServerError("invalid request payload"), "form");
});

test("fieldErrorMessage combines local and server messages", () => {
  assert.equal(fieldErrorMessage("必填", "note is required"), "必填（服务端：note is required）");
  assert.equal(fieldErrorMessage(null, "note is required"), "服务端：note is required");
  assert.equal(fieldErrorMessage("必填", undefined), "必填");
  assert.equal(fieldErrorMessage(null, undefined), undefined);
});

test("series URL query helpers default to quarterly and accept both aliases and series ids", () => {
  assert.equal(parseMacroSeriesParam(""), QUARTERLY_SERIES_ID);
  assert.equal(parseMacroSeriesParam("?series=unknown"), QUARTERLY_SERIES_ID);
  assert.equal(parseMacroSeriesParam("?series=quarterly"), QUARTERLY_SERIES_ID);
  assert.equal(parseMacroSeriesParam("?series=CB_GOLD_NET_QUARTERLY"), QUARTERLY_SERIES_ID);
  assert.equal(parseMacroSeriesParam("?series=annual"), ANNUAL_SERIES_ID);
  assert.equal(parseMacroSeriesParam("?series=CB_GOLD_NET"), ANNUAL_SERIES_ID);
  assert.equal(manualSeriesQueryAlias(QUARTERLY_SERIES_ID), "quarterly");
  assert.equal(manualSeriesQueryAlias(ANNUAL_SERIES_ID), "annual");
  assert.equal(toMacroSearchParams(QUARTERLY_SERIES_ID), "");
  assert.equal(toMacroSearchParams(ANNUAL_SERIES_ID), "?series=CB_GOLD_NET");
});

test("sortObservationsDesc orders newest obs_date first without mutating input", () => {
  const input = [
    { obs_date: "2025-06-30", period_end: "2025-06-30", release_date: "", value: 200 },
    { obs_date: "2026-03-31", period_end: "2026-03-31", release_date: "", value: 245 },
    { obs_date: "2025-12-31", period_end: "2025-12-31", release_date: "", value: 230 },
  ];
  const sorted = sortObservationsDesc(input);
  assert.deepEqual(
    sorted.map((item) => item.obs_date),
    ["2026-03-31", "2025-12-31", "2025-06-30"],
  );
  assert.equal(input[0].obs_date, "2025-06-30");
});

test("formatTons formats finite numbers cleanly", () => {
  assert.equal(formatTons(245.5), "245.5 吨");
  assert.equal(formatTons(-0), "0 吨");
  assert.equal(formatTons(Number.NaN), "—");
});
