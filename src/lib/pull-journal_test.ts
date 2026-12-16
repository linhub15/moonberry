import { expect, it } from "vitest";

import type { CareEvent } from "./events";
import { emptyState } from "./local-store";
import { pullJournal, type Page } from "./pull-journal";

function event(id: string, revision = 1, deleted = false) {
  return { id, revision, deleted } as CareEvent;
}
it("subscribes from the first snapshot mark even when changes land between pages", async () => {
  const queries: string[] = [];
  const pages: Page[] = [
    { events: [event("b")], after: "b", cursor: 2 },
    { events: [event("c", 3)], cursor: 2 },
    { events: [event("a"), event("b", 2, true), event("c", 2)], cursor: 5, more: true },
    { events: [event("c", 3)], cursor: 6 },
  ];
  const next = await pullJournal(emptyState(), async (q) => {
    queries.push(q);
    return pages.shift()!;
  });
  expect(queries).toEqual([
    "cursor=0&snapshot=1",
    "cursor=2&snapshot=1&after=b",
    "cursor=2",
    "cursor=5",
  ]);
  expect(next.events).toEqual([event("b", 2, true), event("c", 3), event("a")]);
  expect(next.cursor).toBe(6);
});
it("skips replay and returns the same state on an idle refresh", async () => {
  const next = await pullJournal(emptyState(), async (q) => {
    expect(q).toBe("cursor=0&snapshot=1");
    return { events: [event("a", 7)], cursor: 7 };
  });
  expect(
    await pullJournal(next, async (q) => {
      expect(q).toBe("cursor=7");
      return { events: [], cursor: 7 };
    }),
  ).toBe(next);
});
it("preserves local pending changes and continues older cursor-only responses", async () => {
  const state = {
    events: [event("a", 3)],
    pending: [{ event: event("a", 3), expectedRevision: 2 }],
    cursor: 0,
  };
  const next = await pullJournal(state, async (q) =>
    q === "cursor=0"
      ? { events: [event("a", 4)], cursor: 4, more: true }
      : { events: [event("b")], cursor: 5 },
  );
  expect(next.events).toEqual([event("a", 3), event("b")]);
  expect(next.pending).toBe(state.pending);
});
