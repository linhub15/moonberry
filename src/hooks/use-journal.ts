import { useCallback, useEffect, useRef, useState } from "react";

import type { CareEvent } from "#/lib/events";
import { emptyState, readLocal, writeLocal } from "#/lib/local-store";
import type { LocalState } from "#/lib/local-store";
export function useJournal(userId: string, childId: string) {
  const [state, setState] = useState<LocalState>(emptyState);
  const ref = useRef(state);
  const lock = useRef(false);
  const ready = useRef(false);
  const [loaded, setLoaded] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState("");
  const commit = useCallback(
    async (next: LocalState) => {
      if (userId === "admin" && childId === "original" && ref.current.pending.length)
        await writeLocal(next.pending.length ? next : emptyState());
      ref.current = next;
      setState(next);
    },
    [userId, childId],
  );
  const sync = useCallback(async () => {
    if (
      !ready.current ||
      lock.current ||
      !navigator.onLine ||
      document.visibilityState !== "visible"
    )
      return;
    lock.current = true;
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
      let more = true;
      while (more) {
        const response = await fetch(`/api/events?cursor=${ref.current.cursor}`, {
          headers: { "X-Moonberry-User": userId, "X-Moonberry-Child": childId },
        });
        if (response.status === 401) {
          window.location.replace("/login");
          return;
        }
        if (!response.ok) throw new Error("Unable to refresh. Reconnect and tap Sync.");
        const result = await response.json();
        const map = new Map(ref.current.events.map((e) => [e.id, e]));
        for (const e of result.events as CareEvent[])
          if (!ref.current.pending.some((p) => p.event.id === e.id)) map.set(e.id, e);
        await commit({ ...ref.current, events: [...map.values()], cursor: result.cursor });
        more = result.more;
      }
      setError("");
    } catch {
      setError("Unable to refresh. Reconnect and tap Sync.");
    } finally {
      lock.current = false;
      setSyncing(false);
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
        setLoaded(true);
        void sync();
      })
      .catch(() => {
        setError("Local storage is unavailable. Enable browser storage before logging.");
      });
    const interval = window.setInterval(() => void sync(), 30000);
    const refresh = () => void sync();
    window.addEventListener("online", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      alive = false;
      window.clearInterval(interval);
      window.removeEventListener("online", refresh);
      document.removeEventListener("visibilitychange", refresh);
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
  return { ...state, loaded, syncing, error, save, sync, discard };
}
