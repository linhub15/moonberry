import { useCallback, useEffect, useRef, useState } from "react";

import type { CareEvent } from "#/lib/events";
import { readCache, writeCache, clearJournalCache } from "#/lib/journal-cache";
import { journalSignal, tabId } from "#/lib/live-client";
import { emptyState, readLocal, writeLocal, type LocalState } from "#/lib/local-store";
import { pullJournal } from "#/lib/pull-journal";

function journalHeaders(userId: string, childId: string) {
  return { "X-Moonberry-User": userId, "X-Moonberry-Child": childId };
}

function postEvent(userId: string, childId: string, event: CareEvent, expectedRevision: number) {
  return fetch("/api/events", {
    method: "POST",
    headers: {
      ...journalHeaders(userId, childId),
      "X-Moonberry-Tab": tabId,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ event, expectedRevision }),
  });
}

export function useJournal(userId: string, childId: string, cacheKey?: string) {
  const [state, setState] = useState<LocalState>(emptyState);
  const ref = useRef(state);
  const cached = useRef<LocalState | undefined>(undefined);
  const lock = useRef(false);
  const queued = useRef(false);
  const [receivedAt, setReceivedAt] = useState(0);
  const ready = useRef(false);
  const [loaded, setLoaded] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<"sync" | "storage" | null>(null);
  const commit = useCallback(
    async (next: LocalState) => {
      if (userId === "admin" && childId === "original" && ref.current.pending.length)
        await writeLocal(next.pending.length ? next : emptyState());
      ref.current = next;
      setReceivedAt(Date.now());
      setState(next);
    },
    [userId, childId],
  );
  const sync = useCallback(
    async function sync() {
      if (!ready.current || !navigator.onLine || document.visibilityState !== "visible") return;
      if (lock.current) {
        queued.current = true;
        return;
      }
      lock.current = true;
      queued.current = false;
      setSyncing(true);
      async function refresh() {
        for (const item of ref.current.pending) {
          if (item.conflict) continue;
          const response = await postEvent(userId, childId, item.event, item.expectedRevision);
          if (response.status === 401) {
            clearJournalCache();
            window.location.replace("/login");
            return;
          }
          const result = await response.json();
          if (response.status === 409 || response.status === 400) {
            await commit({
              ...ref.current,
              pending: ref.current.pending.map((p) =>
                p.event.id === item.event.id
                  ? { ...p, conflict: result.error, current: result.current }
                  : p,
              ),
            });
            continue;
          }
          if (!response.ok) throw new Error("Could not sync. Entries remain saved on this phone.");
          await commit({
            ...ref.current,
            events: [...ref.current.events.filter((e) => e.id !== item.event.id), result.event],
            pending: ref.current.pending.filter((p) => p.event.id !== item.event.id),
          });
        }
        const next = await pullJournal(cached.current ?? ref.current, async (query) => {
          const response = await fetch("/api/events?" + query, {
            headers: journalHeaders(userId, childId),
          });
          if (response.status === 401) {
            clearJournalCache();
            window.location.replace("/login");
          }
          if (!response.ok) throw new Error("Refresh failed");
          return response.json();
        });
        if (!ready.current) return;
        if (next !== ref.current) {
          await commit(next);
          if (cacheKey && !next.pending.length && next !== cached.current)
            void writeCache(cacheKey, childId, next);
        }
        cached.current = undefined;
        setLoaded(true);
        setError(null);
      }
      await refresh()
        .catch(() => {
          console.debug("Journal synchronization failed");
          setError("sync");
        })
        .finally(() => {
          lock.current = false;
          setSyncing(false);
          if (queued.current) void sync();
        });
    },
    [commit, userId, childId, cacheKey],
  );
  useEffect(() => {
    let alive = true;
    (userId === "admin" && childId === "original" ? readLocal() : Promise.resolve(emptyState()))
      .then(async (saved) => {
        if (!alive) return;
        if (!saved.pending.length) {
          if (saved.events.length) await writeLocal(emptyState());
          if (!alive) return;
          saved = emptyState();
          cached.current = cacheKey ? await readCache(cacheKey, childId) : undefined;
          if (!alive) return;
        }
        ref.current = saved;
        setState(saved);
        ready.current = true;
        void sync();
      })
      .catch(() => {
        if (alive) setError("storage");
      });
    const refresh = () => void sync();
    window.addEventListener(journalSignal, refresh);
    return () => {
      alive = false;
      ready.current = false;
      window.removeEventListener(journalSignal, refresh);
    };
  }, [sync, userId, childId, cacheKey]);
  async function writeEntry(event: CareEvent) {
    if (ref.current.pending.length)
      throw new Error("Resolve earlier pending changes before saving.");
    const response = await postEvent(
      userId,
      childId,
      { ...event, mutationId: crypto.randomUUID() },
      event.revision,
    );
    if (response.status === 401) {
      clearJournalCache();
      window.location.replace("/login");
    }
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Could not save. Check your connection.");
    await commit({
      ...ref.current,
      events: [...ref.current.events.filter((e) => e.id !== event.id), result.event],
    });
  }
  async function save(event: CareEvent) {
    if (lock.current) throw new Error("Sync is finishing. Please try again in a moment.");
    lock.current = true;
    await writeEntry(event)
      .catch((error) => {
        queued.current = true;
        throw error;
      })
      .finally(() => {
        lock.current = false;
        if (queued.current) void sync();
      });
  }
  const discard = useCallback(
    async (id: string) => {
      if (lock.current) return;
      const pending = ref.current.pending.find((p) => p.event.id === id);
      if (!pending) return;
      await commit({
        ...ref.current,
        events: [
          ...ref.current.events.filter((e) => e.id !== id),
          ...(pending.current ? [pending.current] : []),
        ],
        pending: ref.current.pending.filter((p) => p.event.id !== id),
        cursor: 0,
      });
      void sync();
    },
    [commit, sync],
  );
  return { ...state, receivedAt, loaded, syncing, error, save, sync, discard };
}
