import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import type { CareEvent } from "#/lib/events";
import { emptyState, readLocal, writeLocal } from "#/lib/local-store";

import { useJournal } from "./use-journal";

vi.mock(import("#/lib/local-store"), async (original) => ({
  ...(await original()),
  readLocal: vi.fn<typeof readLocal>(),
  writeLocal: vi.fn<typeof writeLocal>(),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("replays the stored mutation once and gives a subsequent edit a new ID", async () => {
  const event = { id: "entry", mutationId: "original-write", revision: 2 } as CareEvent;
  vi.mocked(readLocal).mockResolvedValueOnce({
    ...emptyState(),
    pending: [{ event, expectedRevision: 1 }],
  });
  const request = vi.fn<typeof fetch>().mockImplementation(async (_, init) => {
    if (init?.method === "POST") return Response.json({ event });
    return Response.json({ events: [], cursor: 2 });
  });
  vi.stubGlobal("fetch", request);

  const { result } = renderHook(() => useJournal("admin", "original"));
  await waitFor(() => expect(result.current.loaded).toBe(true));
  expect(writeLocal).toHaveBeenCalledWith(emptyState());
  expect(result.current.pending).toEqual([]);
  await act(() => result.current.save(event));
  const posts = request.mock.calls.filter(([, init]) => init?.method === "POST");
  expect(posts).toHaveLength(2);
  for (const [url, init] of posts) {
    expect(url).toBe("/api/events");
    expect(init?.headers).toMatchObject({
      "X-Moonberry-User": "admin",
      "X-Moonberry-Child": "original",
    });
  }
  const [retry, edit] = posts.map(([, init]) => JSON.parse(init?.body as string));
  expect(retry).toEqual({ event, expectedRevision: 1 });
  expect(edit.expectedRevision).toBe(2);
  expect(edit.event.mutationId).toEqual(expect.any(String));
  expect(edit.event.mutationId).not.toBe(event.mutationId);
});
