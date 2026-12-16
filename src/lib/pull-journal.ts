import type { CareEvent } from "./events";
import type { LocalState } from "./local-store";

export type Page = { events: CareEvent[]; cursor: number; after?: string | null; more?: boolean };

export async function pullJournal(state: LocalState, read: (query: string) => Promise<Page>) {
  let { cursor } = state;
  let snapshot = cursor === 0 && !state.events.length && !state.pending.length;
  let after: string | null | undefined;
  let map: Map<string, CareEvent> | undefined;
  const pending = new Set(state.pending.map((p) => p.event.id));
  while (true) {
    const params = new URLSearchParams({ cursor: String(cursor) });
    if (snapshot) params.set("snapshot", "1");
    if (after) params.set("after", after);
    const page = await read(params.toString());
    cursor = page.cursor;
    for (const e of page.events) {
      if (pending.has(e.id)) continue;
      map ??= new Map(state.events.map((e) => [e.id, e]));
      const prior = map.get(e.id);
      if (!prior || e.revision >= prior.revision) map.set(e.id, e);
    }
    const catchUp = !!after && !page.after;
    after = page.after;
    snapshot = !!after;
    if (!after && !page.more && !catchUp) break;
  }
  if (!map && cursor === state.cursor) return state;
  return { ...state, events: map ? [...map.values()] : state.events, cursor };
}
