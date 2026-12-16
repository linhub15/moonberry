import { expect, it } from "vitest";

import { ageGuide, birthTag } from "./age-guide";
import type { CareEvent } from "./events";
import { insights } from "./insights";

const hour = 3600000;
const day = 24 * hour;
const now = Date.UTC(2026, 11, 15, 12);
function entry(kind: CareEvent["kind"], ago: number, fields: Partial<CareEvent> = {}) {
  return {
    id: crypto.randomUUID(),
    kind,
    start: now - ago * hour,
    end: null,
    tags: [],
    ...fields,
  } as CareEvent;
}
function guide(
  days: number,
  events: CareEvent[] = [],
  override: Partial<ReturnType<typeof insights>["last24"]> = {},
) {
  const birth = now - days * day - 12 * hour;
  const birthdate = new Date(birth).toISOString().slice(0, 10);
  const history = events.filter((e) => e.start >= birth);
  const topics = ageGuide(birthdate, "UTC", history, {
    ...insights(history, now, birth).last24,
    ...override,
  });
  return (kind: CareEvent["kind"]) => topics.find((t) => t.kind === kind);
}
const milk = entry("food", 2, { foodType: "nursing" });
const older = entry("food", 26, { foodType: "nursing" });
const diaper = entry("diaper", 25, { diaperType: "wet" });
const wet = Array.from({ length: 6 }, (_, i) =>
  entry("diaper", i, { diaperType: i < 3 ? "mixed" : "wet" }),
);

it("avoids comparisons for a partial day, missing age or new logs", () => {
  expect(ageGuide(null, "UTC", [], insights([], now, 0).last24)).toEqual([]);
  expect(guide(0, [milk])("food")?.review).toBeUndefined();
  expect(guide(9, [milk])("food")?.review).toBeUndefined();
  expect(guide(9, wet.slice(1))("diaper")?.review).toBeUndefined();
});
it("shows the first week guide and flags low counts conservatively", () => {
  expect(guide(1, [diaper])("diaper")?.firstWeek).toBe(true);
  expect(guide(1, [diaper])("diaper")?.review).toBeUndefined();
  expect(guide(3, [diaper])("diaper")?.review).toContain("wet and dirty");
  expect(guide(7, [diaper])("diaper")?.firstWeek).toBe(false);
});
it("counts mixed diapers twice and ends daily stool comparisons at four weeks", () => {
  const logs = [milk, diaper, ...wet];
  expect(guide(27, logs)("diaper")?.logged).toBe("6 pee · 3 poo");
  expect(guide(27, logs)("diaper")?.review).toContain("dirty");
  expect(guide(28, logs)("diaper")?.review).toBeUndefined();
  expect(guide(28, logs.slice(0, -1))("diaper")?.review).toContain("wet");
  expect(guide(183, logs.slice(0, -1))("diaper")?.review).toBeUndefined();
});
it("excludes solids, deleted, future and expired feeds from the 24h count", () => {
  const logs = [
    older,
    milk,
    entry("food", 24, { foodType: "breast" }),
    entry("food", 1, { foodType: "solids" }),
    { ...milk, deleted: true },
    entry("food", -1, { foodType: "nursing" }),
  ];
  expect(guide(9, logs)("food")?.logged).toBe("2 logged");
  expect(guide(9, logs)("food")?.review).toContain("count");
});
it("compares formula volumes only for formula-only logs", () => {
  const bottles = Array.from({ length: 6 }, (_, i) =>
    entry("food", i * 4, { foodType: "formula", amount: 70, unit: "mL" }),
  );
  expect(guide(20, [older, ...bottles])("food")?.review).toBeUndefined();
  expect(guide(21, [older, ...bottles])("food")?.review).toContain("volume");
  expect(guide(21, [older, ...bottles, milk])("food")?.review).toBeUndefined();
});
it("compares only confirmed birth weights, using age at measurement", () => {
  const birth = entry("weight", 14 * 24, { amount: 3, unit: "kg", tags: [birthTag] });
  const latest = entry("weight", 1, { amount: 2900, unit: "g" });
  expect(guide(14, [birth, latest])("weight")?.review).toContain("two weeks");
  expect(guide(14, [birth, { ...latest, start: now - day }])("weight")?.review).toBeUndefined();
  const loss = { ...latest, start: now - day, amount: 2700 };
  expect(guide(14, [birth, loss])("weight")?.review).toContain("10%");
  expect(guide(14, [{ ...birth, tags: [] }, loss])("weight")?.review).toBeUndefined();
  expect(guide(14, [birth, { ...loss, start: now - 12 * day }])("weight")?.review).toBeUndefined();
});
it("changes sleep guidance by calendar month and skips uncertain sessions", () => {
  const logs = [entry("sleep", 30, { end: now - 11 * hour })];
  expect(guide(121, logs)("sleep")?.review).toContain("outside");
  expect(guide(122, logs)("sleep")?.review).toBeUndefined();
  expect(guide(365, logs)("sleep")?.facts).toContain("11-14");
  for (const flag of [{ ongoing: true }, { incomplete: 1 }, { estimated: true }])
    expect(guide(121, logs, flag)("sleep")?.review).toBeUndefined();
});
