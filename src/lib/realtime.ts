import "@tanstack/react-start/server-only";
import { exports as workerExports, waitUntil } from "cloudflare:workers";

export function room(household: string) {
  return workerExports.LiveRoom.getByName(household);
}

// D1 is authoritative. Notifications are best effort and must never turn a
// committed write into a failed save. Only the Worker can address the object.
export function notify(household: string, topic: "journal" | "family") {
  waitUntil(
    Promise.resolve()
      .then(async () => {
        const res = await room(household).fetch("https://room/" + topic, { method: "POST" });
        if (!res.ok) throw new Error();
      })
      .catch(() => console.warn("Live notification unavailable")),
  );
}
