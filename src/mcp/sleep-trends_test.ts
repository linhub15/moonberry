import { expect, it } from "vitest";

import type { CareEvent } from "../lib/events";
import { sleepTrends } from "./sleep-trends";

const now = Date.parse("2026-11-01T20:00:00Z");
const hour = 3600000;
const ago = (hours: number) => now - hours * hour;
function sleep(start: number, wake: number | null) {
  return {
    id: crypto.randomUUID(),
    kind: "sleep",
    start: ago(start),
    end: wake === null ? null : ago(wake),
  } as CareEvent;
}
const feed = {
  id: "feed",
  kind: "food",
  start: ago(3),
  amount: 80,
  unit: "mL",
  foodType: "formula",
  fedAsleep: false,
  notes: "private",
} as CareEvent;

it("uses local calendar age for each rolling day across a clock change", () => {
  const report = sleepTrends(
    [sleep(14, 2), sleep(38, 26)],
    "2026-07-01",
    now,
    "America/Denver",
    2,
    false,
  );
  expect(report.periods[0]).toMatchObject({
    age: { months: 4 },
    recommendedHours: { min: 12, max: 16 },
    comparison: "within",
    from: "2026-10-31T14:00:00.000-06:00",
    to: "2026-11-01T13:00:00.000-07:00",
  });
  expect(report.periods[1]).toMatchObject({
    age: { months: 3 },
    recommendedHours: { min: 14, max: 17 },
    comparison: "below",
  });
  expect(report).not.toHaveProperty("timeline");
});

it.each([
  ["2025-11-01", 11, 14],
  ["2023-11-01", 10, 13],
] as const)("uses the appropriate toddler or preschool range for %s", (birth, min, max) => {
  expect(sleepTrends([sleep(17, 1)], birth, now, "UTC", 1, false).periods[0]).toMatchObject({
    recommendedHours: { min, max },
    comparison: "above",
  });
});

it("withholds comparisons when age or sleep is unavailable, partial or incomplete", () => {
  for (const date of [null, "2021-11-01", "2026-11-01"]) {
    expect(
      sleepTrends([sleep(8, 1)], date, now, "UTC", 1, false).periods[0]?.comparison,
    ).toBeNull();
  }
  const report = sleepTrends([sleep(10, null), sleep(4, 1)], "2026-04-01", now, "UTC", 2, true);
  expect(report.periods[0]).toMatchObject({ unknownWakes: 1, comparison: null });
  expect(report.periods[1]).toMatchObject({ sleepMs: null, comparison: null });
  expect(report.timeline?.[0]).toMatchObject({ wakeStatus: "unknown" });
});

it("joins feeds and clipped sleeps without leaking notes or duplicating crossing sessions", () => {
  const events = [
    sleep(1, null),
    feed,
    sleep(25, null),
    { ...feed, deleted: true },
    { ...feed, start: ago(-1) },
    { ...feed, start: ago(200) },
  ];
  const report = sleepTrends(events, "2026-03-01", now, "UTC", 30, true);
  expect(report.periods).toHaveLength(30);
  expect(report.periods[0]).toMatchObject({
    sleepMs: 22 * hour,
    longestMs: 21 * hour,
    estimated: true,
    ongoing: true,
    wakes: 1,
    feeds: 1,
    measuredMilkMl: 80,
  });
  expect(report.periods[1]).toMatchObject({ sleepMs: hour, wakes: 0 });
  expect(report.periods[8]?.feeds).toBe(1);
  expect(report.timeline).toMatchObject([
    { kind: "food" },
    { wakeStatus: "estimated" },
    { kind: "food", milkMl: 80 },
    { wakeStatus: "ongoing" },
  ]);
  expect(JSON.stringify(report)).not.toContain("private");
});
