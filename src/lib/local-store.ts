import { readStoredEvent, type CareEvent } from "./events";
export interface Pending {
  event: CareEvent;
  expectedRevision: number;
  conflict?: string;
  current?: CareEvent | null;
}
export interface LocalState {
  events: CareEvent[];
  pending: Pending[];
  cursor: number;
}
export const emptyState = (): LocalState => ({ events: [], pending: [], cursor: 0 });
function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open("moonberry", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("state");
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
export async function readLocal(): Promise<LocalState> {
  const db = await open();
  try {
    return await new Promise((resolve, reject) => {
      const r = db.transaction("state").objectStore("state").get("admin");
      r.onsuccess = () => {
        const saved: LocalState = r.result ?? emptyState();
        resolve({
          ...saved,
          events: saved.events.map(readStoredEvent),
          pending: saved.pending.map((item) => ({
            ...item,
            event: readStoredEvent(item.event),
            current: item.current && readStoredEvent(item.current),
          })),
        });
      };
      r.onerror = () => reject(r.error);
    });
  } finally {
    db.close();
  }
}
export async function writeLocal(state: LocalState) {
  const db = await open();
  try {
    await new Promise<void>((resolve, reject) => {
      const t = db.transaction("state", "readwrite");
      t.objectStore("state").put(state, "admin");
      t.oncomplete = () => resolve();
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  } finally {
    db.close();
  }
}
