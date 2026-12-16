import { webcrypto } from "node:crypto";

import { afterEach, expect, it, vi } from "vitest";

import type { CareEvent } from "./events";
import { clearJournalCache, readCache, writeCache } from "./journal-cache";
import { emptyState } from "./local-store";

afterEach(() => {
  clearJournalCache();
  vi.unstubAllGlobals();
});
it("isolates snapshots across sessions and children and rejects damaged records", async () => {
  vi.stubGlobal("crypto", webcrypto);
  const key = btoa("x".repeat(32));
  const state = { ...emptyState(), cursor: 93, events: [{ id: "private entry" } as CareEvent] };
  await writeCache(key, "one", state);
  expect(JSON.stringify(localStorage)).not.toContain("private entry");
  expect(await readCache(key, "one")).toEqual(state);
  expect(await readCache(key, "two")).toBeUndefined();
  expect(await readCache(btoa("y".repeat(32)), "one")).toBeUndefined();
  localStorage.setItem("moonberry-journal-v1", "invalid");
  expect(await readCache(key, "one")).toBeUndefined();
  const pending = writeCache(key, "one", state);
  clearJournalCache();
  await pending;
  expect(localStorage.getItem("moonberry-journal-v1")).toBeNull();
});
