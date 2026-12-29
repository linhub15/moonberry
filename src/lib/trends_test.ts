import { expect, it } from "vitest";

import { sleepViews, type CareEvent } from "./events";
import {
  chartPeriods,
  measurementSeries,
  milkSeries,
  pattern,
  trendMarks,
  trendPeriods,
} from "./trends";

const hour = 3600000;
const midnight = Date.UTC(2025, 10, 2, 6);
const now = midnight + 6 * hour;
const zone = "America/Edmonton";

it("splits sleep at local midnight and keeps mixed diapers on both rows once", () => {
  const live = [
    { id: "sleep", kind: "sleep", start: midnight - hour, end: midnight + 2 * hour },
    { id: "mixed", kind: "diaper", start: midnight, end: null, diaperType: "mixed" },
  ] as CareEvent[];
  const periods = trendPeriods(trendMarks(live, sleepViews(live), now), now, zone, 7);
  const yesterday = periods[5]!;
  const today = periods[6]!;
  expect(yesterday.value("Sleep")).toBe(hour);
  expect(yesterday.value("Pee")).toBe(0);
  expect(today.to - today.from).toBe(25 * hour);
  expect(today.value("Sleep")).toBe(2 * hour);
  expect(today.value("Awake")).toBe(4 * hour);
  expect(today.value("Pee")).toBe(1);
  expect(today.value("Poo")).toBe(1);
  expect(today.items).toHaveLength(3);
});

it("keeps unknown sleep gaps blank and aligns feeding evidence with sleep", () => {
  const live = [
    { id: "unknown", kind: "sleep", start: midnight, end: null },
    { id: "nap", kind: "sleep", start: midnight + hour, end: null },
    { id: "feed", kind: "food", start: midnight + 2 * hour },
    { id: "ongoing", kind: "sleep", start: now - hour, end: null },
  ] as CareEvent[];
  const period = trendPeriods(trendMarks(live, sleepViews(live), now), now, zone, 1)[0]!;
  expect(period.value("Sleep")).toBe(2 * hour);
  expect(period.value("Awake")).toBe(3 * hour);
  expect(period.value("Food")).toBe(1);
  expect(period.items[0]?.estimated).toBe(true);
});

it("does not count a feed as following a wake inferred from that same feed", () => {
  const live = [
    { id: "sleep", kind: "sleep", start: midnight, end: null },
    { id: "feed", kind: "food", start: midnight + hour, end: null },
  ] as CareEvent[];
  const summary = () =>
    pattern(trendPeriods(trendMarks(live, sleepViews(live), now), now, zone, 1));
  expect(summary().value).toBe("1h 0m");
  live[0]!.end = midnight + hour / 2;
  expect(summary().value).toBe("30m");
  live[0]!.end = midnight + hour * 2;
  expect(summary().label).toContain("Time asleep");
});

it("compares logged sleep days without treating today or missing days as full days", () => {
  const live = [1, 2, 3].map(
    (i) =>
      ({
        id: String(i),
        kind: "sleep",
        start: midnight - 24 * i * hour + hour,
        end: midnight - 24 * i * hour + (i + 1) * hour,
      }) as CareEvent,
  );
  const periods = trendPeriods(trendMarks(live, sleepViews(live), now), now, zone, 7);
  expect(pattern(periods)).toMatchObject({
    value: "2h 0m",
    label: expect.stringContaining("3 logged days"),
  });
});

it("leaves full-day gaps blank before and after sleep logging resumes", () => {
  const live = [
    { id: "old", kind: "sleep", start: now - 73 * hour, end: now - 72 * hour },
  ] as CareEvent[];
  const marks = () => trendMarks(live, sleepViews(live), now);
  expect(marks().filter((m) => m.lanes.includes("Awake"))).toHaveLength(0);
  live.push({ id: "new", kind: "sleep", start: now - 2 * hour, end: now - hour } as CareEvent);
  const periods = trendPeriods(marks(), now, zone, 7);
  expect(periods.reduce((sum, p) => sum + p.value("Awake"), 0)).toBe(hour);
  expect(periods[5]!.items).toHaveLength(0);
  live[0]!.end = now - 26 * hour;
  expect(marks().filter((m) => m.lanes.includes("Awake"))).toHaveLength(1);
});

it("keeps the chart summary free of feed percentages", () => {
  const live = [
    { id: "sleep", kind: "sleep", start: midnight, end: midnight + hour },
    { id: "a", kind: "food", start: midnight + hour, end: null },
    { id: "b", kind: "food", start: midnight + 2 * hour, end: null },
  ] as CareEvent[];
  const periods = trendPeriods(trendMarks(live, sleepViews(live), now), now, zone, 1);
  expect(pattern(periods).value).toBe("1h 0m");
});

it("averages only measured feeds, converting ounces and leaving missing periods blank", () => {
  const live = [
    { id: "oz", kind: "food", start: now - hour, foodType: "formula", unit: "fl oz", amount: 2 },
    { id: "ml", kind: "food", start: now - 2 * hour, foodType: "breast", unit: "mL", amount: 100 },
    { id: "solids", kind: "food", start: now - 3 * hour, foodType: "solids", amount: 50 },
    { id: "nurse", kind: "food", start: now - 4 * hour, foodType: "nursing", amount: null },
    {
      id: "older",
      kind: "food",
      start: now - 30 * hour,
      foodType: "bottle",
      unit: "mL",
      amount: 150,
    },
  ] as CareEvent[];
  const marks = trendMarks(live, [], now);
  const series = (days: number) => milkSeries(chartPeriods(trendPeriods(marks, now, zone, days)));
  expect(series(1)).toHaveLength(2);
  expect(series(7).at(-1)?.ml).toBeCloseTo(79.57);
  expect(series(7).at(-3)?.ml).toBeNull();
  expect(series(30)).toHaveLength(15);
  expect(series(30).at(-1)?.ml).toBeCloseTo(103.05);
  expect(series(90).at(-1)?.ml).toBeCloseTo(103.05);
});

it("clips the line from the last earlier reading without adding a measurement", () => {
  const live = [
    [48, 47],
    [30, 50],
    [18, 52],
  ].map(([ago, amount]) => ({
    id: String(ago),
    kind: "height",
    start: now - ago! * hour,
    amount,
    unit: "cm",
  })) as CareEvent[];
  const series = (events: CareEvent[]) =>
    measurementSeries(
      chartPeriods(trendPeriods(trendMarks(events, [], now), now, zone, 1)),
      "Height",
    );
  const { line, points } = series(live);
  expect(line[0]).toEqual({ x: 0, value: 51 });
  expect(points).toMatchObject([{ x: 25, value: 52 }]);
  expect(series(live).projection).toMatchObject({ x: 25, value: 52 });
  expect(series(live.slice(0, 2))).toMatchObject({
    line: [],
    points: [],
    projection: { x: 0, value: 50 },
  });
  expect(series([]).projection).toBeNull();
  expect(series([{ ...live[2]!, start: now }]).projection).toBeNull();
  expect(series(live.slice(2)).line).toHaveLength(1);
});

it.each([7, 30, 90])(
  "projects the latest weight across a %i-day chart without adding weigh-ins",
  (days) => {
    const events = [4, 5].map((amount, i) => ({
      id: String(i),
      kind: "weight",
      unit: "kg",
      amount,
      start: now - (days === 90 ? 14 - i * 6 : 4 - i * 2) * 24 * hour,
    })) as CareEvent[];
    const periods = trendPeriods(trendMarks(events, [], now), now, zone, days);
    const chart = chartPeriods(periods);
    const { points, projection } = measurementSeries(chart, "Weight");
    expect(projection).toMatchObject({ x: points.at(-1)!.x, value: 5000 });
    expect(chart.at(-1)!.value("Weight")).toBe(0);
    expect(pattern(periods).label).toContain("2 weigh-ins");
    expect(measurementSeries(chart, "Height").projection).toBeNull();
  },
);

function portion(minutes: number, changes: Partial<CareEvent> = {}) {
  return {
    id: String(minutes),
    kind: "food",
    foodType: "formula",
    start: now - hour * 2 + minutes * 60000,
    amount: 20,
    unit: "mL",
    ...changes,
  } as CareEvent;
}

it("groups measured portions across diapers up to 30 minutes apart and 60 minutes overall", () => {
  const events = [
    portion(61),
    portion(60),
    portion(30),
    portion(15, { kind: "diaper" }),
    portion(0),
    portion(92),
  ];
  const marks = trendMarks(events, [], now, true);
  expect(marks.map((m) => m.milk)).toEqual([60, undefined, 20, 20]);
  expect(trendMarks(events, [], now).filter((m) => m.milk)).toHaveLength(5);
  expect(pattern(trendPeriods(marks, now, zone, 1), true).value).toBe("33 mL");
});

it("groups nursing with milk without counting it as measured volume", () => {
  const nursing = portion(10, { foodType: "nursing", amount: null });
  const breast = portion(20, { foodType: "breast" });
  const mixed = trendMarks([portion(0), nursing, breast], [], now, true);
  expect(mixed).toMatchObject([{ milk: 40, label: "Feed session · 40 mL + nursing · 3 portions" }]);
  const only = trendMarks(
    [nursing, portion(20, { foodType: "nursing", amount: null })],
    [],
    now,
    true,
  );
  expect(only).toHaveLength(1);
  expect(only[0]?.milk).toBeUndefined();
});

it("respects explicit joins and splits only for consecutive portions without intervening sleep", () => {
  const first = portion(0);
  const next = portion(40, {
    feedLink: { previousId: first.id, join: true },
    unit: "fl oz",
    amount: 1,
  });
  const last = portion(45, { feedLink: { previousId: next.id, join: false } });
  const milk = (...events: CareEvent[]) => trendMarks(events, [], now, true).map((m) => m.milk);
  expect(milk(first, next, last)).toEqual([20 + 29.5735295625, 20]);
  expect(milk(first, portion(20, { kind: "sleep" }), next, last)).toHaveLength(3);
  expect(milk(first, portion(5), next, last)).toHaveLength(3);
  expect(milk(first, portion(1, { kind: "sleep" }), portion(2))).toEqual([20, 20]);
});

it("keeps both automatic and manual groups within a wake window even for a 15 minute nap", () => {
  const first = portion(0);
  const nap = portion(5, { kind: "sleep", end: portion(20).start });
  const wake = portion(20);
  const during = portion(15, { fedAsleep: true });
  const marks = (...events: CareEvent[]) =>
    trendMarks(events, sleepViews(events), now, true)
      .filter((m) => m.milk !== undefined)
      .map((m) => m.milk);
  expect(marks(first, nap, wake)).toEqual([20, 20]);
  expect(marks(first, nap, { ...wake, feedLink: { previousId: first.id, join: true } })).toEqual([
    20, 20,
  ]);
  expect(marks(first, nap, during, wake, portion(25))).toEqual([20, 20, 40]);
  expect(marks(first, { ...nap, end: null }, during, wake, portion(25))).toEqual([20, 20, 40]);
  expect(marks(first, { ...nap, deleted: true }, wake)).toEqual([40]);
});
