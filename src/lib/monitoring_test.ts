import { beforeEach, expect, it, vi } from "vitest";

import { monitorRequest, recordFailure } from "./monitoring";

const write = vi.hoisted(() => vi.fn());
vi.mock("cloudflare:workers", () => ({ env: { HEALTH: { writeDataPoint: write } } }));

beforeEach(() => {
  write.mockReset();
});

it.each([
  ["/api/events", "GET", 200, "journal-read", "ok"],
  ["/api/events", "POST", 500, "journal-save", "5xx"],
  ["/api/family", "POST", 409, "family", "4xx"],
  ["/api/live", "GET", 401, "live", "4xx"],
  ["/api/auth/reset-password/private", "GET", 302, "auth", "ok"],
  ["/token", "POST", 400, "auth", "4xx"],
  ["/mcp", "POST", 503, "mcp", "5xx"],
  ["/unknown/private", "GET", 404, "app", "4xx"],
] as const)("reports only fixed labels for %s %s", async (path, method, status, area, outcome) => {
  const request = new Request("https://example.test" + path + "?token=private", {
    method,
    headers: { Cookie: "session=private" },
    body: method === "POST" ? "private note" : undefined,
  });
  const response = new Response("private response", { status });
  expect(await monitorRequest(request, async () => response)).toBe(response);
  expect(write.mock.calls).toEqual([[{ blobs: [area, outcome] }]]);
  expect(request.bodyUsed).toBe(false);
  expect(response.bodyUsed).toBe(false);
});

it("preserves thrown errors without reporting their contents", async () => {
  const error = new Error("private message");
  await expect(
    monitorRequest(new Request("https://example.test/"), async () => {
      throw error;
    }),
  ).rejects.toBe(error);
  expect(write.mock.calls).toEqual([[{ blobs: ["app", "exception"] }]]);
});

it("separates internal failures from HTTP outcomes", () => {
  recordFailure("tool");
  recordFailure("notification");
  expect(write.mock.calls).toEqual([
    [{ blobs: ["tool", "exception"] }],
    [{ blobs: ["notification", "exception"] }],
  ]);
});

it("keeps the app working if metrics are unavailable", async () => {
  write.mockImplementation(() => {
    throw new Error("unavailable");
  });
  const request = new Request("https://example.test/");
  const response = new Response();
  expect(await monitorRequest(request, async () => response)).toBe(response);
  const error = new Error("original");
  await expect(
    monitorRequest(request, async () => {
      throw error;
    }),
  ).rejects.toBe(error);
  recordFailure("notification");
});
