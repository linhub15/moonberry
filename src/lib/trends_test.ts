import { expect, it } from "vitest";

import { sleepViews, type CareEvent } from "./events";
import { pattern, trendMarks, trendPeriods } from "./trends";

const hour = 3600000;
const midnight = Date.UTC(2025, 10, 2, 6);
const now = midnight + 6 * hour;
const zone = "America/Edmonton";

it("splits sleep at local midnight and keeps mixed diapers on both rows once", () => {
  const live = [
    { id: "sleep", kind: "sleep", start: midnight - hour, end: midnight + 2 * hour },
    { id: "mixed", kind: "diaper", start: midnight, end: null, diaperType: "mixed" },
  ] as CareEvent[];
  const periods = trendPeriods(trendMarks(live, sleepViews(live), now, "all"), now, zone, 7);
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

it("keeps unknown sleep gaps blank and uses feeding evidence even on the sleep tab", () => {
  const live = [
    { id: "unknown", kind: "sleep", start: midnight, end: null },
    { id: "nap", kind: "sleep", start: midnight + hour, end: null },
    { id: "feed", kind: "food", start: midnight + 2 * hour },
    { id: "ongoing", kind: "sleep", start: now - hour, end: null },
  ] as CareEvent[];
  const period = trendPeriods(trendMarks(live, sleepViews(live), now, "sleep"), now, zone, 1)[0]!;
  expect(period.value("Sleep")).toBe(2 * hour);
  expect(period.value("Awake")).toBe(3 * hour);
  expect(period.value("Food")).toBe(0);
  expect(period.items[0]?.estimated).toBe(true);
});

it("does not count a feed as following a wake inferred from that same feed", () => {
  const live = [
    { id: "sleep", kind: "sleep", start: midnight, end: null },
    { id: "feed", kind: "food", start: midnight + hour, end: null },
  ] as CareEvent[];
  const summary = () =>
    pattern(trendPeriods(trendMarks(live, sleepViews(live), now, "all"), now, zone, 1), "all");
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
  const periods = trendPeriods(trendMarks(live, sleepViews(live), now, "sleep"), now, zone, 7);
  expect(pattern(periods, "sleep")).toMatchObject({
    value: "2h 0m",
    label: expect.stringContaining("3 logged days"),
  });
});

it("leaves full-day gaps blank before and after sleep logging resumes", () => {
  const live = [
    { id: "old", kind: "sleep", start: now - 73 * hour, end: now - 72 * hour },
  ] as CareEvent[];
  const marks = () => trendMarks(live, sleepViews(live), now, "sleep");
  expect(marks().filter((m) => m.lanes.includes("Awake"))).toHaveLength(0);
  live.push({ id: "new", kind: "sleep", start: now - 2 * hour, end: now - hour } as CareEvent);
  const periods = trendPeriods(marks(), now, zone, 7);
  expect(periods.reduce((sum, p) => sum + p.value("Awake"), 0)).toBe(hour);
  expect(periods[5]!.items).toHaveLength(0);
  live[0]!.end = now - 26 * hour;
  expect(marks().filter((m) => m.lanes.includes("Awake"))).toHaveLength(1);
});
