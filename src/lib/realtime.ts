import "@tanstack/react-start/server-only";
import { exports as workerExports, waitUntil } from "cloudflare:workers";

import { recordFailure } from "./monitoring";

export function room(household: string) {
  return workerExports.LiveRoom.getByName(household);
}

export function notify(household: string, topic: "journal" | "family", tab: string | null = null) {
  waitUntil(
    Promise.resolve()
      .then(async () => {
        const res = await room(household).fetch("https://room/" + topic, {
          method: "POST",
          headers: { "X-Moonberry-Tab": tab ?? "" },
        });
        if (!res.ok) throw new Error();
      })
      .catch(() => {
        recordFailure("notification");
        console.warn("Live notification unavailable");
      }),
  );
}
