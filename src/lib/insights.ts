import { measuredMilk, sleepViews, summarize, type CareEvent } from "./events";
import type { snapshotWindows } from "./labels";
import { localDate } from "./time";

const hour = 3_600_000;
const day = 24 * hour;

export type Timeframe = (typeof snapshotWindows)[number];
export type SnapshotDays = Timeframe["days"];

export function insights(
  events: CareEvent[],
  now: number,
  birth: number,
  days: SnapshotDays = 1,
  periodCount = 7,
  zone?: string,
) {
  const history = events.filter((e) => e.start >= birth && e.start <= now);
  const sleeps = sleepViews(history);
  const midnight = zone ? localDate(now, zone).startOf("day") : null;
  const cutoff = Math.min(
    now - Math.max(periodCount, days) * day,
    midnight
      ?.clone()
      .subtract(periodCount - 1, "day")
      .valueOf() ?? Infinity,
  );
  const logs = history.filter(
    (e) => !e.deleted && (e.kind === "food" || e.kind === "diaper") && e.start >= cutoff,
  );

  const wakesByTime = sleeps
    .flatMap((s) =>
      s.end !== null && s.end <= now ? [{ time: s.end, estimated: s.estimated }] : [],
    )
    .sort((a, b) => a.time - b.time);
  const feedGaps = new Map<string, { duration: number; estimated: boolean }>();
  let next = 0;
  for (const feed of history
    .filter((e) => !e.deleted && e.kind === "food")
    .sort((a, b) => a.start - b.start)) {
    while (next < wakesByTime.length && wakesByTime[next]!.time <= feed.start) next++;
    const wake = wakesByTime[next];
    if (wake)
      feedGaps.set(feed.id, { duration: wake.time - feed.start, estimated: wake.estimated });
  }

  function period(to: number, span: number, includeEnd = to === now) {
    const from = Math.min(to, Math.max(birth, to - span));
    const limit = includeEnd ? to + 1 : to;
    const entries = logs.filter((e) => e.start >= from && e.start < limit);
    const totals = summarize(entries, from, limit);
    let firstDiaper = Infinity;
    let lastDiaper = -Infinity;
    for (const entry of entries) {
      if (entry.kind !== "diaper") continue;
      firstDiaper = Math.min(firstDiaper, entry.start);
      lastDiaper = Math.max(lastDiaper, entry.start);
    }
    const gaps = entries.flatMap((e) => feedGaps.get(e.id) ?? []);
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
      averageFeedToWake: gaps.length
        ? gaps.reduce((sum, gap) => sum + gap.duration, 0) / gaps.length
        : null,
      estimatedFeedToWake: gaps.some((gap) => gap.estimated),
      averageDiaperInterval:
        totals.diapers > 1 ? (lastDiaper - firstDiaper) / (totals.diapers - 1) : null,
      from,
      to,
      partial: to - from < span,
      milkPerHour: measured.length && span > 0 ? volume / (span / hour) : null,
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
  while (periods.length < periodCount && periods.at(-1)!.from > birth) {
    periods.push(period(periods.at(-1)!.from, day));
  }
  const calendarDays: typeof periods = [];
  if (midnight) {
    let to = now;
    for (let i = 0; i < periodCount; i++) {
      const start = midnight.valueOf();
      calendarDays.push(period(to, to - start, i === 0));
      if (start <= birth) break;
      to = start;
      midnight.subtract(1, "day").startOf("day");
    }
  }
  const snapshot = days === 1 ? last24 : period(now, days * day);
  return { last24, periods, calendarDays, snapshot, feedGaps };
}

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
