import type { LocalState } from "./local-store";

const slot = "moonberry-journal-v1";
let generation = 0;
const encoder = new TextEncoder();
function key(secret: string) {
  return crypto.subtle.importKey(
    "raw",
    Uint8Array.from(atob(secret), (c) => c.charCodeAt(0)),
    "AES-GCM",
    false,
    ["encrypt", "decrypt"],
  );
}
function algorithm(child: string, iv: Uint8Array<ArrayBuffer>) {
  return { name: "AES-GCM", iv, additionalData: encoder.encode(child) };
}
export function clearJournalCache() {
  generation++;
  try {
    localStorage.removeItem(slot);
  } catch {}
}
export async function readCache(secret: string, child: string): Promise<LocalState | undefined> {
  try {
    const stored = localStorage.getItem(slot);
    if (!stored) return;
    const bytes = Uint8Array.from(atob(stored), (c) => c.charCodeAt(0));
    const data = await crypto.subtle.decrypt(
      algorithm(child, bytes.slice(0, 12)),
      await key(secret),
      bytes.subarray(12),
    );
    const { events, cursor } = JSON.parse(new TextDecoder().decode(data));
    return { events, cursor, pending: [] };
  } catch {
    return undefined;
  }
}
export async function writeCache(secret: string, child: string, state: LocalState) {
  const version = ++generation;
  try {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = encoder.encode(JSON.stringify({ events: state.events, cursor: state.cursor }));
    if (data.length > 2_000_000) {
      clearJournalCache();
      return;
    }
    const ciphertext = await crypto.subtle.encrypt(algorithm(child, iv), await key(secret), data);
    if (version !== generation) return;
    let binary = String.fromCharCode(...iv);
    const bytes = new Uint8Array(ciphertext);
    for (let i = 0; i < bytes.length; i += 8192)
      binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
    localStorage.setItem(slot, btoa(binary));
  } catch {}
}
