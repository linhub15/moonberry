import "@tanstack/react-start/server-only";
import { env } from "cloudflare:workers";

import {
  overlappingSleep,
  readStoredEvent,
  updatedWakeEvidence,
  validateDraft,
  type CareEvent,
} from "./events";
import { warnSlowQuery } from "./query-timing";
import { notify } from "./realtime";
import { reply as response } from "./reply";

export async function saveEvent(
  who: { household_id: string; childId: string; user_id: string; label: string },
  body: { event: unknown; expectedRevision: number },
  viaMcp = false,
  tab: string | null = null,
) {
  let draft;
  try {
    draft = validateDraft(body?.event);
  } catch (error) {
    return response({ error: error instanceof Error ? error.message : "Invalid entry" }, 400);
  }
  const caregiver = who.label;
  const expected = body.expectedRevision;
  if (!Number.isSafeInteger(expected) || expected < 0)
    return response({ error: "Invalid revision" }, 400);
  const existing = await env.DB.prepare(
    "SELECT document FROM journal_events WHERE child_id=? AND id = ?",
  )
    .bind(who.childId, draft.id)
    .first<{ document: string }>();
  const previous: CareEvent | null = existing
    ? readStoredEvent(JSON.parse(existing.document))
    : null;
  if (previous?.mutationId === draft.mutationId) return response({ event: previous });
  const retry = await env.DB.prepare(
    "SELECT document FROM journal_changes WHERE child_id=? AND event_id = ? AND json_extract(document,'$.mutationId') = ? LIMIT 1",
  )
    .bind(who.childId, draft.id, draft.mutationId)
    .first<{ document: string }>();
  if (retry) return response({ event: previous ?? readStoredEvent(JSON.parse(retry.document)) });
  if ((previous?.revision ?? 0) !== expected)
    return response(
      {
        error: "This entry changed on another phone. Review the latest version before saving.",
        current: previous,
      },
      409,
    );
  if (!previous && draft.deleted) return response({ error: "Entry not found" }, 404);
  const now = Date.now();
  const event: CareEvent = {
    ...draft,
    ...(viaMcp ? { source: "mcp" } : {}),
    author: previous?.author ?? caregiver,
    userId: previous?.userId ?? who.user_id,
    createdAt: previous?.createdAt ?? now,
    updatedAt: now,
    editedBy: caregiver,
    revision: expected + 1,
    wasWakeEvidence:
      previous?.wasWakeEvidence === true || (draft.kind === "food" && !draft.fedAsleep),
    removedWakeEvidence:
      draft.kind === "food" ? updatedWakeEvidence(previous, draft, now) : undefined,
    previousStarts:
      previous?.kind === "food" && previous.wasWakeEvidence && previous.start !== draft.start
        ? [...new Set([...(previous.previousStarts ?? []), previous.start])]
        : (previous?.previousStarts ?? []),
  };
  let sleepSequence: number | null = null;
  if (draft.kind === "sleep" && !draft.deleted) {
    const [rows, mark] = await env.DB.batch([
      env.DB.prepare("SELECT document FROM journal_events WHERE child_id=?").bind(who.childId),
      env.DB.prepare(
        "SELECT COALESCE(MAX(seq),0) AS seq FROM journal_changes WHERE child_id=?",
      ).bind(who.childId),
    ]);
    if (!rows || !mark?.results[0]) throw new Error("Missing journal snapshot");
    const history = (rows.results as { document: string }[]).map((r) =>
      readStoredEvent(JSON.parse(r.document)),
    );
    sleepSequence = Number((mark.results[0] as { seq: number }).seq);
    if (overlappingSleep(event, history))
      return response(
        {
          error:
            "This sleep overlaps another session. Record its wake-up first or correct the times.",
        },
        400,
      );
  }
  const write =
    expected === 0
      ? await env.DB.prepare(
          "INSERT OR IGNORE INTO journal_events(child_id,id,document,revision,deleted) SELECT ?,?,?,?,? WHERE (? IS NULL OR (SELECT COALESCE(MAX(seq),0) FROM journal_changes WHERE child_id=?) = ?) AND EXISTS(SELECT 1 FROM members WHERE user_id=? AND household_id=? AND role!='viewer')",
        )
          .bind(
            who.childId,
            event.id,
            JSON.stringify(event),
            event.revision,
            Number(event.deleted),
            sleepSequence,
            who.childId,
            sleepSequence,
            who.user_id,
            who.household_id,
          )
          .run()
      : await env.DB.prepare(
          "UPDATE journal_events SET document = ?, revision = ?, deleted = ? WHERE child_id=? AND id = ? AND revision = ? AND (? IS NULL OR (SELECT COALESCE(MAX(seq),0) FROM journal_changes WHERE child_id=?) = ?) AND EXISTS(SELECT 1 FROM members WHERE user_id=? AND household_id=? AND role!='viewer')",
        )
          .bind(
            JSON.stringify(event),
            event.revision,
            Number(event.deleted),
            who.childId,
            event.id,
            expected,
            sleepSequence,
            who.childId,
            sleepSequence,
            who.user_id,
            who.household_id,
          )
          .run();
  warnSlowQuery("write", write.meta);
  if (write.meta.changes === 0)
    return response({ error: "This entry changed on another phone. Refresh and review it." }, 409);
  notify(who.household_id, "journal", tab);
  return response({ event });
}
