import { ageUnits } from "../lib/child";
import { measuredMilk, sleepViews, type CareEvent } from "../lib/events";
import { insights } from "../lib/insights";
import { localDate, localDay, localISO } from "../lib/time";

const ranges = [
  { beforeMonth: 4, minHours: 14, maxHours: 17 },
  { beforeMonth: 12, minHours: 12, maxHours: 16 },
  { beforeMonth: 36, minHours: 11, maxHours: 14 },
  { beforeMonth: 60, minHours: 10, maxHours: 13 },
];

function timeline(events: CareEvent[], from: number, zone: string) {
  const sessions = sleepViews(events)
    .filter((s) => (s.end ?? (s.incomplete ? s.event.start : Infinity)) >= from)
    .map((s) => ({
      kind: "sleep",
      wake: s.end === null ? null : localISO(s.end, zone),
      wakeStatus: s.incomplete
        ? "unknown"
        : s.end === null
          ? "ongoing"
          : s.estimated
            ? "estimated"
            : "recorded",
      time: s.event.start,
    }));
  const feeds = events
    .filter((e) => e.kind === "food" && !e.deleted && e.start >= from)
    .map((e) => ({
      kind: "food",
      foodType: e.foodType,
      fedAsleep: e.fedAsleep,
      milkMl: measuredMilk(e),
      time: e.start,
    }));
  return [...sessions, ...feeds]
    .sort((a, b) => a.time - b.time)
    .map(({ time, ...item }) => ({ start: localISO(time, zone), ...item }));
}

export function sleepTrends(
  events: CareEvent[],
  birthdate: string | null,
  now: number,
  zone: string,
  days: number,
  includeTimeline: boolean,
) {
  const birth = birthdate ? localDay(birthdate, zone).valueOf() : -Infinity;
  const history = events.filter((e) => e.start >= birth && e.start <= now);
  const { periods } = insights(history, now, birth, 1, days);
  const rows = periods.map((p) => {
    const age = ageUnits(birthdate, localDate(p.to, zone).format("YYYY-MM-DD"));
    const range = age && ranges.find((r) => age.months < r.beforeMonth);
    const sleepMs = p.sleep || null;
    const hours = p.sleep / 3600000;
    const comparison =
      !range || !sleepMs || p.partial || p.incomplete || p.sleep > p.to - p.from
        ? null
        : hours < range.minHours
          ? "below"
          : hours > range.maxHours
            ? "above"
            : "within";
    return {
      from: localISO(p.from, zone),
      to: localISO(p.to, zone),
      age,
      recommendedHours: range ? { min: range.minHours, max: range.maxHours } : null,
      comparison,
      sleepMs,
      longestMs: p.longest || null,
      wakes: p.wakes,
      partial: p.partial,
      estimated: p.estimated,
      ongoing: p.ongoing,
      unknownWakes: p.incomplete,
      feeds: p.feeds,
      measuredMilkMl: p.milkPerHour === null ? null : p.milk,
      nursing: p.nursing,
    };
  });
  return {
    source:
      "https://www.who.int/news/item/24-04-2019-to-grow-up-healthy-children-need-to-sit-less-and-play-more",
    interpretation:
      "WHO daily ranges include naps. Age is chronological at period end. Comparisons describe logged time only. Missing entries can lower totals and an unclosed sleep can inflate them. Confirm logging coverage before drawing conclusions.",
    periods: rows,
    ...(includeTimeline && { timeline: timeline(history, periods.at(-1)!.from, zone) }),
  };
}
