import { expect, it } from "vitest";

import type { CareEvent } from "./events";
import { insights, feedChanges } from "./insights";

const hour = 3_600_000;
const now = Date.UTC(2026, 10, 1, 13);
const ago = (hours: number) => now - hours * hour;
function entry(kind: CareEvent["kind"], hours: number, fields: Partial<CareEvent> = {}) {
  return {
    id: crypto.randomUUID(),
    kind,
    start: ago(hours),
    end: null,
    amount: null,
    ...fields,
  } as CareEvent;
}

it("clips the oldest period at birth, without a day before birth or duplicate boundaries", () => {
  const { last24, periods } = insights(
    [
      entry("diaper", 0, { diaperType: "mixed" }),
      entry("diaper", 12, { diaperType: "dirty" }),
      entry("diaper", 24, { diaperType: "wet" }),
      entry("diaper", 25, { diaperType: "dry" }),
      entry("diaper", 26, { diaperType: "mixed" }),
      entry("diaper", -1, { diaperType: "wet" }),
      entry("diaper", 1, { diaperType: "mixed", deleted: true }),
    ],
    now,
    ago(25),
  );
  expect(periods).toHaveLength(2);
  expect(last24).toMatchObject({ pee: 2, poo: 2, diapers: 3, partial: false });
  expect(periods[1]).toMatchObject({ from: ago(25), to: ago(24), partial: true, diapers: 1 });
  expect(insights([], now, ago(24)).periods).toHaveLength(1);
  expect(insights([], now, -Infinity).periods).toHaveLength(7);
});

it("averages gaps between changes in the window, counting mixed diapers once", () => {
  const events = [
    entry("diaper", 4, { diaperType: "mixed" }),
    entry("diaper", 1, { diaperType: "wet" }),
    entry("diaper", 25, { diaperType: "dirty" }),
    entry("diaper", 7, { deleted: true }),
    entry("diaper", 6, { diaperType: "dry" }),
  ];
  expect(insights(events, now, -Infinity).snapshot.averageDiaperInterval).toBe(2.5 * hour);
  expect(insights(events, now, ago(2)).snapshot.averageDiaperInterval).toBeNull();
  expect(insights([], now, -Infinity).snapshot.averageDiaperInterval).toBeNull();
});

it("converts measured milk to mL before calculating the hourly average", () => {
  const unmeasured = [
    entry("food", 1, { foodType: "nursing" }),
    entry("food", 2, { foodType: "solids" }),
    entry("food", 3, { foodType: "bottle" }),
  ];
  expect(insights(unmeasured, now, -Infinity).last24).toMatchObject({
    milkPerHour: null,
    nursing: 1,
    feeds: 3,
  });
  const { last24 } = insights(
    [
      ...unmeasured,
      entry("food", 13, { foodType: "breast", amount: 30, unit: "mL" }),
      entry("food", 14, { foodType: "formula", amount: 2, unit: "fl oz" }),
    ],
    now,
    -Infinity,
  );
  expect(last24.milkPerHour).toBeCloseTo((30 + 2 * 29.5735295625) / 24);
  expect(last24).toMatchObject({ feeds: 5, milk: 89, breast: 30, formula: 59 });
});

it("divides by 24 regardless of feed count or time since birth", () => {
  const feeds = [
    entry("food", 1, { foodType: "formula", amount: 100, unit: "mL" }),
    entry("food", 3, { foodType: "breast", amount: 80, unit: "mL" }),
    entry("food", 25, { foodType: "formula", amount: 120, unit: "mL" }),
  ];
  const { last24, periods } = insights(feeds, now, -Infinity);
  expect(last24.milkPerHour).toBe(7.5);
  expect(periods[1]?.milkPerHour).toBe(5);
  expect(insights(feeds, now, ago(4)).last24.milkPerHour).toBe(7.5);
});

it("splits sleep across windows, including elapsed active sleep and estimated wakes", () => {
  const { periods, last24 } = insights(
    [
      entry("sleep", 26, { end: ago(23) }),
      entry("sleep", 9),
      entry("food", 5, { foodType: "nursing" }),
      entry("sleep", 3),
      entry("food", 1, { foodType: "nursing", fedAsleep: true }),
    ],
    now,
    ago(27),
  );
  expect(last24).toMatchObject({
    sleep: 8 * hour,
    longest: 4 * hour,
    ongoing: true,
    wakes: 2,
    estimated: true,
  });
  expect(periods[1]).toMatchObject({
    sleep: 2 * hour,
    longest: 2 * hour,
    wakes: 0,
    ongoing: false,
    estimated: false,
  });
});

it("does not restart an unknown sleep after its wake evidence was removed", () => {
  const { last24 } = insights(
    [entry("sleep", 5), entry("food", 3, { deleted: true, wasWakeEvidence: true })],
    now,
    ago(8),
  );
  expect(last24).toMatchObject({
    sleep: 0,
    ongoing: false,
    wakes: 0,
    incomplete: 1,
    partial: true,
  });
});

it("compares measured feeds across units, skipping nursing and deleted entries", () => {
  const first = entry("food", 5, { foodType: "formula", amount: 2, unit: "fl oz" });
  const next = entry("food", 1, { foodType: "breast", amount: 80, unit: "mL" });
  const values = feedChanges([
    next,
    entry("food", 2, { foodType: "nursing" }),
    entry("food", 3, { foodType: "formula", amount: 100, deleted: true }),
    first,
  ]);
  expect([...values]).toEqual([[next.id, 21]]);
});

it("keeps rolling totals independent of daily trends and preserves sleep across midnight", () => {
  const events = [
    entry("sleep", 172, { end: ago(164) }),
    entry("food", 168, { foodType: "formula", amount: 336, unit: "mL" }),
    entry("diaper", 720, { diaperType: "mixed" }),
    entry("diaper", 721, { diaperType: "wet" }),
  ];
  const week = insights(events, now, -Infinity, 7);
  const month = insights(events, now, -Infinity, 30);
  expect(week.snapshot).toMatchObject({
    sleep: 4 * hour,
    longest: 4 * hour,
    milkPerHour: 2,
    diapers: 0,
  });
  expect(month.snapshot).toMatchObject({
    sleep: 8 * hour,
    longest: 8 * hour,
    diapers: 1,
    wakes: 1,
  });
  expect(month.snapshot.milkPerHour).toBeCloseTo(336 / 720);
  expect(month.periods).toEqual(week.periods);
  expect(week.last24).toEqual(insights(events, now, -Infinity).snapshot);
  expect(insights(events, now, ago(48), 7).snapshot).toMatchObject({
    partial: true,
    milk: 0,
    sleep: 0,
  });
});

it("groups feeds by local midnight across a 25-hour day alongside the rolling total", () => {
  const midnight = Date.parse("2026-11-02T00:00:00-05:00");
  const feeds = [0, 1, 2, 26, 27].map((offset) =>
    entry("food", 0, {
      start: midnight + (1 - offset) * hour,
      foodType: "formula",
      amount: 50,
      unit: "mL",
    }),
  );
  const stats = insights(feeds, midnight + hour, -Infinity, 1, 7, "America/New_York");
  expect(stats.last24.milk).toBe(150);
  expect(stats.calendarDays).toHaveLength(7);
  expect(stats.calendarDays[0]).toMatchObject({ milk: 100, milkPerHour: 100 });
  expect(stats.calendarDays[1]).toMatchObject({ milk: 100, milkPerHour: 4 });
  expect(stats.calendarDays[2]?.milk).toBe(50);

  const atMidnight = insights(feeds, midnight, midnight - hour, 1, 7, "America/New_York");
  expect(atMidnight.calendarDays).toMatchObject([
    { milk: 50, milkPerHour: null },
    { milk: 50, partial: true },
  ]);
});

it("splits overnight sleep at local midnight and counts the wake only today", () => {
  const { calendarDays, last24 } = insights(
    [entry("sleep", 10, { end: ago(4) })],
    now,
    -Infinity,
    1,
    7,
    "America/New_York",
  );
  expect(last24.sleep).toBe(6 * hour);
  expect(calendarDays[0]).toMatchObject({ sleep: 5 * hour, wakes: 1 });
  expect(calendarDays[1]).toMatchObject({ sleep: hour, wakes: 0 });
});

it("averages feeds by feed day through their next later wake, even across midnight", () => {
  const stats = insights(
    [
      entry("food", 15),
      entry("food", 14, { fedAsleep: true }),
      entry("food", 14.5, { deleted: true }),
      entry("sleep", 14, { end: ago(12) }),
      entry("food", 12),
      entry("sleep", 11),
      entry("food", 9),
      entry("sleep", 8, { end: ago(-1) }),
    ],
    now,
    -Infinity,
    1,
    7,
    "UTC",
  );
  expect(stats.calendarDays[1]).toMatchObject({
    averageFeedToWake: 2.5 * hour,
    estimatedFeedToWake: false,
  });
  expect(stats.calendarDays[0]).toMatchObject({
    averageFeedToWake: 3 * hour,
    estimatedFeedToWake: true,
  });
  expect(stats.last24.averageFeedToWake).toBe((8 * hour) / 3);
  expect(
    insights([entry("food", 2), entry("sleep", 1)], now, -Infinity).last24.averageFeedToWake,
  ).toBeNull();
});
