import { useCallback, useEffect, useRef, useState } from "react";

import type { CareEvent } from "#/lib/events";
import { journalSignal } from "#/lib/live-client";
import { emptyState, readLocal, writeLocal } from "#/lib/local-store";
import type { LocalState } from "#/lib/local-store";
import { pullJournal } from "#/lib/pull-journal";
export function useJournal(userId: string, childId: string) {
  const [state, setState] = useState<LocalState>(emptyState);
  const ref = useRef(state);
  const lock = useRef(false);
  const queued = useRef(false);
  const [receivedAt, setReceivedAt] = useState(0);
  const ready = useRef(false);
  const [loaded, setLoaded] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState("");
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
  const sync = useCallback(async () => {
    if (!ready.current || !navigator.onLine || document.visibilityState !== "visible") return;
    if (lock.current) {
      queued.current = true;
      return;
    }
    lock.current = true;
    queued.current = false;
    setSyncing(true);
    try {
      for (const item of ref.current.pending) {
        if (item.conflict) continue;
        const response = await fetch("/api/events", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Moonberry-User": userId,
            "X-Moonberry-Child": childId,
          },
          body: JSON.stringify({
            event: item.event,
            expectedRevision: item.expectedRevision,
            caregiver: item.event.editedBy,
          }),
        });
        if (response.status === 401) {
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
      const next = await pullJournal(ref.current, async (query) => {
        const response = await fetch("/api/events?" + query, {
          headers: { "X-Moonberry-User": userId, "X-Moonberry-Child": childId },
        });
        if (response.status === 401) window.location.replace("/login");
        if (!response.ok) throw new Error("Refresh failed");
        return response.json();
      });
      if (next !== ref.current) await commit(next);
      setLoaded(true);
      setError("");
    } catch {
      setError("Unable to refresh. Reconnect and tap Sync.");
    } finally {
      lock.current = false;
      setSyncing(false);
      if (queued.current) void sync();
    }
  }, [commit, userId, childId]);
  useEffect(() => {
    let alive = true;
    (userId === "admin" && childId === "original" ? readLocal() : Promise.resolve(emptyState()))
      .then(async (saved) => {
        if (!alive) return;
        if (!saved.pending.length) {
          if (saved.events.length) await writeLocal(emptyState());
          saved = emptyState();
        }
        ref.current = saved;
        setState(saved);
        ready.current = true;
        void sync();
      })
      .catch(() => {
        setError("Local storage is unavailable. Enable browser storage before logging.");
      });
    const refresh = () => void sync();
    window.addEventListener(journalSignal, refresh);
    return () => {
      alive = false;
      ready.current = false;
      window.removeEventListener(journalSignal, refresh);
    };
  }, [sync, userId, childId]);
  async function save(event: CareEvent) {
    if (lock.current) throw new Error("Sync is finishing. Please try again in a moment.");
    lock.current = true;
    try {
      if (ref.current.pending.length)
        throw new Error("Resolve earlier pending changes before saving.");
      const response = await fetch("/api/events", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Moonberry-User": userId,
          "X-Moonberry-Child": childId,
        },
        body: JSON.stringify({
          event: { ...event, mutationId: crypto.randomUUID() },
          expectedRevision: event.revision,
        }),
      });
      if (response.status === 401) window.location.replace("/login");
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not save. Check your connection.");
      await commit({
        ...ref.current,
        events: [...ref.current.events.filter((e) => e.id !== event.id), result.event],
      });
    } finally {
      lock.current = false;
      void sync();
    }
  }
  async function discard(id: string) {
    if (lock.current) return;
    const pending = ref.current.pending.find((p) => p.event.id === id);
    if (!pending) return;
    // Re-fetch from the beginning when a rejected update did not include the current record.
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
  }
  return { ...state, receivedAt, loaded, syncing, error, save, sync, discard };
}
