import { detail, duration, weightGrams, type CareEvent, type SleepView } from "./events";
import { localDate } from "./time";

export const categories = ["all", "sleep", "food", "diaper", "weight"] as const;
export type Category = (typeof categories)[number];
export const lanes = ["Sleep", "Awake", "Food", "Pee", "Poo", "Dry", "Weight"] as const;
export type Lane = (typeof lanes)[number];
type Mark = {
  id: string;
  start: number;
  end?: number;
  lanes: Lane[];
  label: string;
  grams?: number;
  estimated?: boolean;
  ongoing?: boolean;
};

export function trendMarks(
  live: CareEvent[],
  sleeps: SleepView[],
  now: number,
  category: Category,
) {
  const marks: Mark[] = [];
  if (category === "sleep" || category === "all") {
    for (const [i, s] of sleeps.entries()) {
      if (s.incomplete || s.event.start > now) continue;
      const end = Math.min(s.end ?? now, now);
      marks.push({
        id: s.event.id,
        start: s.event.start,
        end,
        lanes: ["Sleep"],
        label: s.end === null ? "Sleeping" : "Sleep",
        estimated: s.estimated,
        ongoing: s.end === null,
      });
      const stop = Math.min(sleeps[i + 1]?.event.start ?? now, now);
      if (end < stop && stop - end < 86400000)
        marks.push({
          id: s.event.id + "-awake",
          start: end,
          end: stop,
          lanes: ["Awake"],
          label: "Wake window",
          estimated: true,
        });
    }
  }
  for (const e of live) {
    if (e.start > now || (category !== "all" && category !== e.kind)) continue;
    const start = e.start;
    if (e.kind === "food")
      marks.push({
        id: e.id,
        start,
        lanes: ["Food"],
        label:
          detail(e) +
          (e.amount === null ? "" : " · " + e.amount + " " + e.unit) +
          (e.fedAsleep ? " · Asleep" : ""),
      });
    if (e.kind === "weight")
      marks.push({
        id: e.id,
        start,
        lanes: ["Weight"],
        label: weightGrams(e) / 1000 + " kg",
        grams: weightGrams(e),
      });
    if (e.kind === "diaper")
      marks.push({
        id: e.id,
        start,
        lanes:
          e.diaperType === "mixed"
            ? ["Pee", "Poo"]
            : [e.diaperType === "wet" ? "Pee" : e.diaperType === "dirty" ? "Poo" : "Dry"],
        label: detail(e),
      });
  }
  return marks.sort((a, b) => a.start - b.start);
}

export function trendPeriods(marks: Mark[], now: number, zone: string, days: number) {
  const today = localDate(now, zone).startOf("day");
  return Array.from({ length: days }, (_, i) => {
    const date = today.clone().subtract(days - 1 - i, "days");
    const from = days === 1 ? now - 86400000 : date.valueOf();
    const to = days === 1 ? now : date.add(1, "day").valueOf();
    const items = marks.filter(
      (m) =>
        (m.start < to && (m.end === undefined ? m.start >= from : m.end > from)) ||
        (m.start === now && i === days - 1),
    );
    function total(lane: Lane) {
      const entries = items.filter((m) => m.lanes.includes(lane));
      if (lane === "Weight") return entries.at(-1)?.grams ?? 0;
      if (lane === "Sleep" || lane === "Awake")
        return entries.reduce(
          (sum, m) => sum + Math.min(m.end ?? to, to) - Math.max(m.start, from),
          0,
        );
      return entries.length;
    }
    const totals = new Map(lanes.map((lane) => [lane, total(lane)]));
    return { from, to, items, value: (lane: Lane) => totals.get(lane)! };
  });
}

export function laneLabel(lane: Lane, value: number) {
  if (!value) return "·";
  if (lane === "Weight") return value / 1000 + " kg";
  if (lane === "Sleep" || lane === "Awake") return duration(value);
  return String(value);
}

export type TrendPeriod = ReturnType<typeof trendPeriods>[number];

function median(values: number[]) {
  const sorted = values.slice().sort((a, b) => a - b);
  return (
    (sorted[Math.floor((sorted.length - 1) / 2)]! + sorted[Math.floor(sorted.length / 2)]!) / 2
  );
}

export function pattern(periods: TrendPeriod[], category: Category) {
  const from = periods[0]!.from;
  const to = periods.at(-1)!.to;
  const items = periods.flatMap((p, i) => p.items.filter((m) => !i || m.start >= p.from));
  const feeds = items.filter((m) => m.lanes.includes("Food"));
  const sleeps = items.filter((m) => m.lanes.includes("Sleep"));
  const diapers = items.filter((m) =>
    m.lanes.some((l) => l === "Pee" || l === "Poo" || l === "Dry"),
  );
  const weights = items.filter((m) => m.grams !== undefined);
  if (category === "all" && feeds.length && sleeps.length) {
    const only = feeds.length === 1 ? feeds[0] : undefined;
    if (only) {
      const sleep = sleeps.find((s) => s.start <= only.start && s.end! > only.start);
      if (sleep)
        return {
          value: duration(only.start - sleep.start),
          label: "Time asleep before the only feed",
        };
      const wake = sleeps.find(
        (s) => !s.ongoing && !s.estimated && s.end! <= only.start && only.start - s.end! <= 1800000,
      );
      if (wake)
        return {
          value: duration(only.start - wake.end!),
          label: "Time from waking to the only feed",
        };
    }
    const during = feeds.filter((f) =>
      sleeps.some((s) => s.start <= f.start && f.start < s.end!),
    ).length;
    const after = feeds.filter((f) =>
      sleeps.some(
        (s) => !s.estimated && !s.ongoing && s.end! <= f.start && f.start - s.end! <= 1800000,
      ),
    ).length;
    if (feeds.length > 1 && (after || during)) {
      const wake = after >= during;
      return {
        value: (wake ? after : during) + " of " + feeds.length,
        label: "feeds" + (wake ? " within 30 min of a logged wake" : " during logged sleep"),
      };
    }
  }
  if (sleeps.length) {
    const complete = periods
      .slice(0, -1)
      .map((p) => p.value("Sleep"))
      .filter(Boolean);
    if (complete.length === periods.length - 1 && complete.length >= 6) {
      const size = Math.floor(complete.length / 2);
      const delta = median(complete.slice(-size)) - median(complete.slice(0, size));
      if (Math.abs(delta) >= 60000)
        return {
          value: (delta > 0 ? "+" : "-") + duration(Math.abs(delta)),
          label: "Median daily sleep · last " + size + " full days vs first " + size,
        };
    }
    if (complete.length >= 2) {
      return {
        value: duration(median(complete)),
        label: "Median sleep across " + complete.length + " logged days, excluding today",
      };
    }
    const lengths = sleeps.map((s) => Math.min(to, s.end!) - Math.max(from, s.start));
    return {
      value: duration(Math.max(...lengths)),
      label: "Longest stretch of sleep in this range",
    };
  }
  const entries = feeds.length ? feeds : diapers;
  if (entries.length) {
    const name = feeds.length ? "feed" : "diaper change";
    if (entries.length === 1) return { value: "1 " + name, label: entries[0]!.label };
    const gaps = entries.slice(1).map((m, i) => m.start - entries[i]!.start);
    return {
      value: duration(median(gaps)),
      label: "Median gap between " + entries.length + " logged " + name + "s",
    };
  }
  if (weights.length) {
    const grams = weights.at(-1)!.grams!;
    const diff = grams - weights[0]!.grams!;
    return {
      value: grams / 1000 + " kg",
      label:
        weights.length === 1
          ? "One weigh-in"
          : (diff > 0 ? "+" : "") + diff + " g across " + weights.length + " weigh-ins",
    };
  }
  return {
    value: duration(periods.reduce((sum, p) => sum + p.value("Awake"), 0)),
    label: "Estimated awake time since the last sleep log",
  };
}
