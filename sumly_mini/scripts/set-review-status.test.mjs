import { describe, expect, test } from "bun:test";

import { setReviewStatus } from "./set-review-status.mjs";

const config = {
  apiKey: "secret-key",
  baseUrl: "https://oryjk.cn/sumly/api/v1/app",
  projectCode: "sumly_mini",
  skip: false,
};

function fetchStub(responses) {
  const calls = [];
  return {
    calls,
    fetchImpl: async (url, init) => {
      calls.push({ url, init });
      const next = responses.shift() ?? { ok: true, status: 200, body: { code: 0, data: {} } };
      return {
        ok: next.ok,
        status: next.status,
        json: async () => next.body,
        text: async () => JSON.stringify(next.body),
      };
    },
  };
}

describe("setReviewStatus", () => {
  test("PUTs the project, version and approval with the static api key and unwraps Go envelope", async () => {
    const stub = fetchStub([
      {
        ok: true,
        status: 200,
        body: { code: 0, message: "ok", data: { project_code: "sumly_mini", version: "0.1.0", is_reviewing: false } },
      },
    ]);
    const result = await setReviewStatus({ config, version: "0.1.0", isReviewing: false, fetchImpl: stub.fetchImpl });
    expect(result).toEqual({ project_code: "sumly_mini", version: "0.1.0", is_reviewing: false });
    expect(stub.calls).toHaveLength(1);
    expect(stub.calls[0].url).toBe("https://oryjk.cn/sumly/api/v1/app/mini-review/review-status");
    expect(stub.calls[0].init.method).toBe("PUT");
    expect(stub.calls[0].init.headers["X-Api-Key"]).toBe("secret-key");
    expect(JSON.parse(stub.calls[0].init.body)).toEqual({
      project_code: "sumly_mini",
      version: "0.1.0",
      is_reviewing: false,
    });
  });

  test("fails loudly with the version and a manual fallback when the registry rejects the call", async () => {
    const stub = fetchStub([{ ok: false, status: 404, body: { code: 40401, message: "not registered" } }]);
    await expect(
      setReviewStatus({ config, version: "0.1.0", isReviewing: false, fetchImpl: stub.fetchImpl }),
    ).rejects.toThrow(/0\.1\.0.*404|404.*0\.1\.0/s);
  });

  test("fails when Go envelope returns non-zero code", async () => {
    const stub = fetchStub([{ ok: true, status: 200, body: { code: 40301, message: "forbidden" } }]);
    await expect(
      setReviewStatus({ config, version: "0.1.0", isReviewing: false, fetchImpl: stub.fetchImpl }),
    ).rejects.toThrow(/0\.1\.0.*40301/);
  });

  test("requires the api key and never leaks it in errors", async () => {
    const stub = fetchStub([]);
    await expect(
      setReviewStatus({ config: { ...config, apiKey: "" }, version: "0.1.0", isReviewing: false, fetchImpl: stub.fetchImpl }),
    ).rejects.toThrow("MINI_REVIEW_API_KEY");
    expect(stub.calls).toHaveLength(0);
    const failing = fetchStub([{ ok: false, status: 500, body: {} }]);
    await setReviewStatus({ config, version: "0.1.0", isReviewing: false, fetchImpl: failing.fetchImpl }).catch((error) => {
      expect(String(error.message)).not.toContain("secret-key");
    });
  });

  test("rejects malformed versions before calling the registry", async () => {
    const stub = fetchStub([]);
    await expect(setReviewStatus({ config, version: "abc", isReviewing: false, fetchImpl: stub.fetchImpl })).rejects.toThrow();
    expect(stub.calls).toHaveLength(0);
  });
});
