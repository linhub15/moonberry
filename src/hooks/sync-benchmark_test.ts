import { webcrypto } from "node:crypto";

import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import type { CareEvent } from "#/lib/events";
import { watchHousehold } from "#/lib/live-client";

import { useJournal } from "./use-journal";

const sockets: EventTarget[] = [];
vi.mock("partysocket/ws", () => ({
  default: class extends EventTarget {
    constructor() {
      super();
      sockets.push(this);
    }
    close() {}
  },
}));

it("counts household checks for a 400 ms connection and an hour online", () => {
  vi.useFakeTimers();
  let family = 0,
    journal = 0;
  const count = () => journal++;
  window.addEventListener("moonberry:journal", count);
  const stop = watchHousehold(() => family++);
  try {
    vi.advanceTimersByTime(400);
    sockets[0]!.dispatchEvent(new Event("open"));
    const startup = family + journal;
    vi.advanceTimersByTime(3600000);
    console.log({ startup, hour: family + journal - startup });
    expect({ startup, family, journal }).toEqual({ startup: 2, family: 5, journal: 5 });
  } finally {
    stop();
    window.removeEventListener("moonberry:journal", count);
    vi.useRealTimers();
  }
});

it("counts reads for two opens of 600 entries and ten saves", async () => {
  vi.stubGlobal("crypto", webcrypto);
  const events = Array.from(
    { length: 600 },
    (_, i) => ({ id: String(i + 1), revision: 1 }) as CareEvent,
  );
  let reads = 0,
    rows = 0,
    writes = 0;
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (init.method === "POST") {
      writes++;
      const { event } = JSON.parse(init.body as string);
      return Response.json({ event: { ...event, revision: event.revision + 1 } });
    }
    reads++;
    const params = new URL(url, location.href).searchParams;
    const start = Number(params.get("after"));
    const page = params.has("snapshot") ? events.slice(start, start + 250) : [];
    rows += page.length;
    return Response.json({
      events: page,
      cursor: 600,
      after: start + page.length < 600 && page.length ? page.at(-1)?.id : null,
    });
  });
  try {
    for (let i = 0; i < 2; i++) {
      const hook = renderHook(() => useJournal("test", "baby", btoa("a".repeat(32))));
      await waitFor(() => expect(hook.result.current.events).toHaveLength(600));
      console.log({ open: i + 1, reads, rows });
      expect({ reads, rows }).toEqual(i ? { reads: 1, rows: 0 } : { reads: 4, rows: 600 });
      await waitFor(() => expect(localStorage.getItem("moonberry-journal-v1")).toBeTruthy());
      reads = rows = 0;
      if (i)
        for (const event of events.slice(0, 10)) await act(() => hook.result.current.save(event));
      hook.unmount();
    }
    console.log({ writes, reads });
    expect({ writes, reads }).toEqual({ writes: 10, reads: 0 });
  } finally {
    cleanup();
    localStorage.clear();
    vi.unstubAllGlobals();
  }
});
