import { createFileRoute } from "@tanstack/react-router";
import { env } from "cloudflare:workers";

import { auth } from "#/lib/auth";
import { readStoredEvent } from "#/lib/events";
import { saveEvent } from "#/lib/journal";
import { warnSlowQuery } from "#/lib/query-timing";
import { reply as response } from "#/lib/reply";

async function session(request: Request) {
  const childId = request.headers.get("X-Moonberry-Child");
  const expected = request.headers.get("X-Moonberry-User");
  if (!expected || !childId) return null;
  const session = await auth.api.getSession({ headers: request.headers });
  if (session?.user.id !== expected) return null;
  const member = await env.DB.prepare(
    "SELECT m.household_id,m.label,m.role FROM members m JOIN children c ON c.household_id=m.household_id WHERE m.user_id=? AND c.id=?",
  )
    .bind(expected, childId)
    .first<{ household_id: string; label: string; role: string }>();
  return member ? { ...member, user_id: expected, childId } : null;
}
export const Route = createFileRoute("/api/events")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const who = await session(request);
        if (!who) return response({ error: "Please sign in" }, 401);
        const params = new URL(request.url).searchParams;
        const cursor = Number(params.get("cursor") || 0);
        if (!Number.isSafeInteger(cursor) || cursor < 0)
          return response({ error: "Invalid cursor" }, 400);
        if (params.has("snapshot")) {
          const after = params.get("after") ?? "";
          const page = env.DB.prepare(
            "SELECT id,document FROM journal_events WHERE child_id=? AND id>? ORDER BY id LIMIT 251",
          ).bind(who.childId, after);
          const [rows, mark] = await env.DB.batch(
            after
              ? [page]
              : [
                  page,
                  env.DB.prepare(
                    "SELECT COALESCE(MAX(seq),0) AS seq FROM journal_changes WHERE child_id=?",
                  ).bind(who.childId),
                ],
          );
          if (!rows || (!after && !mark?.results[0])) throw new Error("Missing journal snapshot");
          warnSlowQuery("snapshot", rows.meta);
          const entries = rows.results as { id: string; document: string }[];
          return response({
            events: entries.slice(0, 250).map((r) => readStoredEvent(JSON.parse(r.document))),
            cursor: mark ? Number((mark.results[0] as { seq: number }).seq) : cursor,
            after: entries.length > 250 ? entries[249]?.id : null,
          });
        }
        const { results, meta } = await env.DB.prepare(
          "SELECT seq,document FROM journal_changes WHERE child_id=? AND seq > ? ORDER BY seq LIMIT 251",
        )
          .bind(who.childId, cursor)
          .all<{ seq: number; document: string }>();
        warnSlowQuery("changes", meta);
        const changes = results.slice(0, 250);
        return response({
          events: changes.map((r) => readStoredEvent(JSON.parse(r.document))),
          cursor: changes.at(-1)?.seq ?? cursor,
          more: results.length > 250,
        });
      },
      POST: async ({ request }) => {
        const who = await session(request);
        if (!who) return response({ error: "Please sign in" }, 401);
        if (who.role === "viewer") return response({ error: "Read-only access." }, 403);
        if (request.headers.get("Origin") !== new URL(request.url).origin)
          return response({ error: "Invalid origin" }, 403);
        if (Number(request.headers.get("content-length") || 0) > 20000)
          return response({ error: "Entry too large" }, 413);
        const raw = await request.text();
        if (raw.length > 20000) return response({ error: "Entry too large" }, 413);
        let body;
        try {
          body = JSON.parse(raw);
        } catch {
          return response({ error: "Invalid entry" }, 400);
        }
        try {
          return await saveEvent(who, body, false, request.headers.get("X-Moonberry-Tab"));
        } catch {
          console.warn("Journal save failed");
          return response({ error: "Could not save entry. Please retry." }, 500);
        }
      },
    },
  },
});
