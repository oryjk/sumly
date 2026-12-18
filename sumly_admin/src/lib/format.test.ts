import assert from "node:assert/strict";
import test from "node:test";

import { formatBeijingTime, formatDate, remainingDays } from "./format.ts";

test("times are rendered in Beijing time", () => {
  assert.equal(formatBeijingTime("2026-11-02T08:12:33Z"), "2026-11-02 16:12:33");
  assert.equal(formatBeijingTime(null), "—");
  assert.equal(formatDate("2026-11-02T16:12:33Z"), "2026-11-03");
});

test("remaining days round up and clamp at zero", () => {
  const now = Date.parse("2026-12-19T00:00:00Z");
  assert.equal(remainingDays("2026-12-19T01:00:00Z", now), 1);
  assert.equal(remainingDays("2026-12-20T00:00:00Z", now), 1);
  assert.equal(remainingDays("2026-12-21T00:00:00Z", now), 2);
  assert.equal(remainingDays("2026-12-18T00:00:00Z", now), 0);
  assert.equal(remainingDays(null, now), null);
});
