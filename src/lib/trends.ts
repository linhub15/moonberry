import {
  detail,
  duration,
  measuredMilk,
  weightGrams,
  type CareEvent,
  type SleepView,
} from "./events";
import { feedSessionLabel, feedSessions } from "./feed-sessions";
import { localDate } from "./time";

const lanes = ["Sleep", "Awake", "Food", "Pee", "Poo", "Dry", "Weight", "Height"] as const;
export type Lane = (typeof lanes)[number];
type Mark = {
  id: string;
  start: number;
  end?: number;
  lanes: Lane[];
  label: string;
  measurement?: number;
  milk?: number;
  estimated?: boolean;
  ongoing?: boolean;
};

export function trendMarks(live: CareEvent[], sleeps: SleepView[], now: number, grouped = false) {
  const marks: Mark[] = [];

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
  const sessions = grouped
    ? feedSessions(
        live.filter((e) => e.start <= now),
        new Map(sleeps.map((s) => [s.event.id, s])),
      ).sessions
    : null;
  for (const e of live) {
    const session = sessions?.get(e.id);
    if (session && session.first.id !== e.id) continue;
    if (e.start > now) continue;
    const start = e.start;
    if (e.kind === "food")
      marks.push({
        id: e.id,
        start,
        lanes: ["Food"],
        milk: session?.milk ?? measuredMilk(e) ?? undefined,
        label:
          session && session.portions.length > 1
            ? `${feedSessionLabel(session)} · ${session.portions.length} portions`
            : detail(e) +
              (e.amount === null ? "" : " · " + e.amount + " " + e.unit) +
              (e.fedAsleep ? " · Asleep" : ""),
      });
    if (e.kind === "weight")
      marks.push({
        id: e.id,
        start,
        lanes: ["Weight"],
        label: weightGrams(e) / 1000 + " kg",
        measurement: weightGrams(e),
      });
    if (e.kind === "height" && e.amount !== null)
      marks.push({
        id: e.id,
        start,
        lanes: ["Height"],
        label: e.amount + " cm",
        measurement: e.amount,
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
  const previous = new Map<Lane, { start: number; value: number }>();
  const start =
    days === 1
      ? now - 86400000
      : today
          .clone()
          .subtract(days - 1, "days")
          .valueOf();
  for (const m of marks) {
    if (m.start >= start) break;
    if (m.measurement !== undefined)
      previous.set(m.lanes[0]!, { start: m.start, value: m.measurement });
  }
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
      if (lane === "Weight" || lane === "Height") return entries.at(-1)?.measurement ?? 0;
      if (lane === "Sleep" || lane === "Awake")
        return entries.reduce(
          (sum, m) => sum + Math.min(m.end ?? to, to) - Math.max(m.start, from),
          0,
        );
      return entries.length;
    }
    const totals = new Map(lanes.map((lane) => [lane, total(lane)]));
    return { from, to, items, previous, value: (lane: Lane) => totals.get(lane)! };
  });
}

export type TrendPeriod = ReturnType<typeof trendPeriods>[number];

function milkAverage(items: Mark[]) {
  let total = 0;
  let feeds = 0;
  for (const m of items) {
    if (m.milk === undefined) continue;
    total += m.milk;
    feeds++;
  }
  return feeds ? total / feeds : null;
}

export function chartPeriods(days: TrendPeriod[]) {
  const size = days.length === 90 ? 6 : days.length === 30 ? 2 : 1;
  return Array.from({ length: days.length / size }, (_, i) => {
    const group = days.slice(i * size, (i + 1) * size);
    const items = group.flatMap((p, j) => p.items.filter((m) => !j || m.start >= p.from));
    const from = group[0]!.from;
    const to = group[group.length - 1]!.to;
    return {
      from,
      to,
      items,
      previous: group[0]!.previous,
      milk: milkAverage(items),
      value(lane: Lane) {
        if (lane === "Weight" || lane === "Height")
          return items.filter((m) => m.lanes.includes(lane)).at(-1)?.measurement ?? 0;
        return group.reduce((sum, p) => sum + p.value(lane), 0);
      },
    };
  });
}

export function measurementSeries(
  periods: ReturnType<typeof chartPeriods>,
  lane: "Weight" | "Height",
) {
  const day = periods.length === 1;
  const points = periods.flatMap((period, i) => {
    const readings = period.items.filter((m) => m.lanes.includes(lane));
    return (day ? readings : readings.slice(-1)).map((m) => ({
      id: m.id,
      x: day
        ? (100 * (m.start - period.from)) / (period.to - period.from)
        : (100 * (i + 0.5)) / periods.length,
      value: m.measurement!,
      time: day ? m.start : i,
      start: m.start,
    }));
  });
  const first = points[0];
  const { from, previous } = periods[0]!;
  const prior = previous.get(lane);
  const latest =
    points.at(-1) ?? (prior && { x: 0, value: prior.value, time: day ? prior.start : -1 });
  const projection = latest && latest.x < 100 ? latest : null;
  if (!first || !prior || first.x === 0) return { points, line: points, projection };
  const fraction = (from - prior.start) / (first.start - prior.start);
  const edge = { x: 0, value: prior.value + fraction * (first.value - prior.value) };
  return { points, line: [edge, ...points], projection };
}

export function milkSeries(periods: ReturnType<typeof chartPeriods>) {
  const first = periods[0]!;
  if (periods.length === 1) {
    return first.items.flatMap((m) =>
      m.milk === undefined
        ? []
        : [
            {
              id: m.id,
              x: (100 * (m.start - first.from)) / (first.to - first.from),
              ml: m.milk,
              time: m.start,
            },
          ],
    );
  }
  return periods.map((p, i) => ({
    id: String(p.from),
    x: (100 * (i + 0.5)) / periods.length,
    ml: p.milk,
    time: i,
  }));
}

function median(values: number[]) {
  const sorted = values.slice().sort((a, b) => a - b);
  return (
    (sorted[Math.floor((sorted.length - 1) / 2)]! + sorted[Math.floor(sorted.length / 2)]!) / 2
  );
}

export function pattern(periods: TrendPeriod[], grouped = false) {
  const from = periods[0]!.from;
  const to = periods.at(-1)!.to;
  const items = periods.flatMap((p, i) => p.items.filter((m) => !i || m.start >= p.from));
  if (!items.length && periods[0]!.previous.size) {
    const previous = periods[0]!.previous;
    const weight = previous.get("Weight");
    const height = previous.get("Height");
    return {
      value: [weight && weight.value / 1000 + " kg", height && height.value + " cm"]
        .filter(Boolean)
        .join(" · "),
      label: "Projected from the last measurements",
    };
  }
  const feeds = items.filter((m) => m.lanes.includes("Food"));
  const sleeps = items.filter((m) => m.lanes.includes("Sleep"));
  const diapers = items.filter((m) =>
    m.lanes.some((l) => l === "Pee" || l === "Poo" || l === "Dry"),
  );
  const weights = items.filter((m) => m.lanes.includes("Weight"));
  const measured = feeds.filter((m) => m.milk !== undefined);
  if (measured.length >= 2)
    return {
      value: Math.round(milkAverage(measured)!) + " mL",
      label: grouped ? "Average per measured feed session" : "Average per measured feed",
    };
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
    if (entries.length === 1)
      return { value: entries[0]!.label, label: "Only " + name + " logged" };
    const gaps = entries.slice(1).map((m, i) => m.start - entries[i]!.start);
    return {
      value: duration(median(gaps)),
      label: "Median gap between logged " + name + "s",
    };
  }
  if (weights.length) {
    const grams = weights.at(-1)!.measurement!;
    const diff = grams - weights[0]!.measurement!;
    return {
      value: grams / 1000 + " kg",
      label:
        weights.length === 1
          ? "One weigh-in"
          : (diff > 0 ? "+" : "") + diff + " g across " + weights.length + " weigh-ins",
    };
  }
  const height = items.filter((m) => m.lanes.includes("Height")).at(-1);
  if (height) return { value: height.label, label: "Latest height" };
  return {
    value: duration(periods.reduce((sum, p) => sum + p.value("Awake"), 0)),
    label: "Estimated awake time since the last sleep log",
  };
}
