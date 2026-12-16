import { env } from "cloudflare:workers";

import { readStoredEvent, type CareEvent } from "../lib/events";
import { warnSlowQuery } from "../lib/query-timing";
import { instant } from "../lib/time";

export async function readToolEvents(
  name: string,
  childId: string,
  input: Record<string, unknown>,
  zone: string | undefined,
): Promise<CareEvent[]> {
  const select = "SELECT document FROM journal_events WHERE child_id=?";
  let query = env.DB.prepare(select).bind(childId);
  if (zone) {
    if (name === "log_event" || name === "start_sleep") return [];
    if ((name === "end_sleep" || name === "update_event") && typeof input.id === "string") {
      query = env.DB.prepare(select + " AND id=?").bind(childId, input.id);
    }
    if (
      (name === "list_events" || name === "get_feeding_report") &&
      typeof input.from === "string" &&
      typeof input.to === "string"
    ) {
      query = env.DB.prepare(
        select +
          " AND deleted=0 AND json_extract(document,'$.start')>=? AND json_extract(document,'$.start')<?",
      ).bind(childId, instant(input.from, zone), instant(input.to, zone));
    }
  }
  const { results, meta } = await query.all<{ document: string }>();
  warnSlowQuery("mcp", meta);
  return results
    .map((row): CareEvent => readStoredEvent(JSON.parse(row.document)))
    .sort((a, b) => b.start - a.start || a.id.localeCompare(b.id));
}
