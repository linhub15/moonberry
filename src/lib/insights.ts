import { measuredMilk, sleepViews, summarize, type CareEvent } from "./events";

const hour = 3_600_000;
const day = 24 * hour;

export function insights(events: CareEvent[], now: number, birth: number) {
  // Resolve wake evidence once across the whole journal, including deleted feeds.
  const history = events.filter((e) => e.start >= birth && e.start <= now);
  const sleeps = sleepViews(history);
  const logs = history.filter(
    (e) => !e.deleted && (e.kind === "food" || e.kind === "diaper") && e.start >= now - 7 * day,
  );

  function period(to: number, span: number) {
    const from = Math.min(to, Math.max(birth, to - span));
    // A boundary belongs to the newer period. Include entries just saved at "now".
    const limit = to === now ? now + 1 : to;
    const entries = logs.filter((e) => e.start >= from && e.start < limit);
    const totals = summarize(entries, from, limit);
    const measured = entries.map(measuredMilk).filter((v) => v !== null);
    const volume = measured.reduce((sum, v) => sum + v, 0);
    let sleep = 0,
      longest = 0,
      wakes = 0,
      incomplete = 0;
    let estimated = false,
      ongoing = false;
    for (const s of sleeps) {
      if (s.event.start >= limit) continue;
      if (s.incomplete) {
        if (s.event.start >= from) incomplete++;
        continue;
      }
      const woke = s.end !== null && s.end >= from && s.end < limit;
      if (woke) wakes++;
      const overlap = Math.max(0, Math.min(s.end ?? now, to) - Math.max(s.event.start, from));
      sleep += overlap;
      longest = Math.max(longest, overlap);
      if (s.estimated && (woke || overlap > 0)) estimated = true;
      if ((s.end === null || s.end > now) && (overlap > 0 || to === now)) ongoing = true;
    }
    return {
      ...totals,
      from,
      to,
      partial: to - from < span,
      // Use the full window even when the birthdate cuts the first period short.
      milkPerHour: measured.length ? volume / (span / hour) : null,
      sleep,
      longest,
      wakes,
      estimated,
      ongoing,
      incomplete,
    };
  }
  const last24 = period(now, day);
  const periods = [last24];
  while (periods.length < 7 && periods.at(-1)!.from > birth) {
    periods.push(period(periods.at(-1)!.from, day));
  }
  return { last12: period(now, 12 * hour), last24, periods };
}

// Compare with the preceding measured feed even when a timeline filter hides it.
export function feedChanges(events: CareEvent[]) {
  const changes = new Map<string, number>();
  let last: number | null = null;
  for (const e of events
    .filter((e) => !e.deleted && e.kind === "food")
    .sort((a, b) => a.start - b.start)) {
    const milk = measuredMilk(e);
    if (milk === null) continue;
    if (last !== null) changes.set(e.id, Math.round(milk - last));
    last = milk;
  }
  return changes;
}
