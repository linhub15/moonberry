import { createFileRoute } from "@tanstack/react-router";
import { env } from "cloudflare:workers";

import { readStoredEvent } from "#/lib/events";
import { parent } from "#/lib/family";
import { saveEvent } from "#/lib/journal";
const response = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
async function session(request: Request) {
  const member = await parent(request);
  const expected = request.headers.get("X-Moonberry-User");
  if (!member || member.user_id !== expected) return null;
  const childId = request.headers.get("X-Moonberry-Child");
  if (!childId || !member.children.some((child) => child.id === childId)) return null;
  return { ...member, childId };
}
export const Route = createFileRoute("/api/events")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const who = await session(request);
        if (!who) return response({ error: "Please sign in" }, 401);
        const cursor = Number(new URL(request.url).searchParams.get("cursor") || 0);
        if (!Number.isSafeInteger(cursor) || cursor < 0)
          return response({ error: "Invalid cursor" }, 400);
        const { results } = await env.DB.prepare(
          "SELECT seq,document FROM journal_changes WHERE child_id=? AND seq > ? ORDER BY seq LIMIT 250",
        )
          .bind(who.childId, cursor)
          .all<{ seq: number; document: string }>();
        return response({
          events: results.map((r) => readStoredEvent(JSON.parse(r.document))),
          cursor: results.at(-1)?.seq ?? cursor,
          more: results.length === 250,
        });
      },
      POST: async ({ request }) => {
        const who = await session(request);
        if (!who) return response({ error: "Please sign in" }, 401);
        if (request.headers.get("Origin") !== new URL(request.url).origin)
          return response({ error: "Invalid origin" }, 403);
        if (Number(request.headers.get("content-length") || 0) > 20000)
          return response({ error: "Entry too large" }, 413);
        try {
          const raw = await request.text();
          if (raw.length > 20000) return response({ error: "Entry too large" }, 413);
          const body = JSON.parse(raw);
          return await saveEvent(who, body);
        } catch (error) {
          return response(
            { error: error instanceof Error ? error.message : "Could not save entry" },
            400,
          );
        }
      },
    },
  },
});
