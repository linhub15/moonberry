import { describe, expect, it } from "vitest";

import {
  type CareEvent,
  type Kind,
  csv,
  readStoredEvent,
  matches,
  overlappingSleep,
  previousIntervals,
  sleepViews,
  summarize,
  updatedWakeEvidence,
  validateDraft,
  weightGrams,
} from "./events";
const base = Date.UTC(2026, 9, 31, 9);
function entry(kind: Kind, minutes: number, extra: Partial<CareEvent> = {}): CareEvent {
  return {
    id: crypto.randomUUID(),
    kind,
    start: base + minutes * 60000,
    end: null,
    title: "",
    notes: "",
    tags: [],
    author: "Alex",
    userId: "admin",
    createdAt: base,
    updatedAt: base,
    editedBy: "Alex",
    revision: 1,
    deleted: false,
    mutationId: crypto.randomUUID(),
    timezone: "America/Edmonton",
    foodType: "bottle",
    amount: null,
    unit: "mL",
    side: "",
    diaperType: "wet",
    fedAsleep: false,
    wasWakeEvidence: kind === "food",
    ...extra,
  };
}
it("retains retired entries as notes but rejects new entries in the old category", () => {
  const legacy = { ...entry("note", 0, { notes: "After lunch" }), kind: "burp" as const };
  expect(() => validateDraft(legacy)).toThrow("Invalid category");
  const note = readStoredEvent(legacy);
  expect(note).toEqual({ ...legacy, kind: "note", title: "Burp" });
  expect(readStoredEvent({ ...legacy, title: "Original" }).title).toBe("Original");
  expect(readStoredEvent(note)).toBe(note);
});
describe("sleep reconciliation", () => {
  it("infers at actual feeding time, regardless of recording order", () => {
    const s = entry("sleep", 0);
    const late = entry("food", 75, { createdAt: base + 120 * 60000 });
    const earlier = entry("food", 60);
    const v = sleepViews([late, s, earlier])[0];
    expect(v?.end).toBe(earlier.start);
    expect(v?.estimated).toBe(true);
    expect(v?.source?.id).toBe(earlier.id);
  });
  it("explicit corrections take precedence", () => {
    const s = entry("sleep", 0, { end: base + 65 * 60000 });
    expect(sleepViews([s, entry("food", 75)])[0]).toMatchObject({ end: s.end, estimated: false });
  });
  it("feeding while asleep leaves sleep running", () => {
    expect(
      sleepViews([
        entry("sleep", 0),
        entry("food", 60, { fedAsleep: true, wasWakeEvidence: false }),
      ])[0],
    ).toMatchObject({ end: null, incomplete: false });
  });
  it("removing inference evidence leaves unknown history instead of reopening a timer", () => {
    expect(sleepViews([entry("sleep", 0), entry("food", 60, { deleted: true })])[0]).toMatchObject({
      end: null,
      incomplete: true,
    });
  });
  it.each([
    entry("food", 60, { deleted: true }),
    entry("food", 60, { fedAsleep: true }),
    entry("food", -10, { previousStarts: [base + 60 * 60000] }),
  ])("keeps a backdated timer running after an earlier feeding correction %#", (food) => {
    const sleep = entry("sleep", 0, { createdAt: base + 90 * 60000 });
    expect(sleepViews([sleep, food])[0]).toMatchObject({ end: null, incomplete: false });
  });
  it.each([{ deleted: true }, { fedAsleep: true }])(
    "only marks sleeps recorded before a feeding correction incomplete %#",
    (change) => {
      const feed = entry("food", 60);
      const corrected = { ...feed, ...change, updatedAt: base + 70 * 60000 };
      corrected.removedWakeEvidence = updatedWakeEvidence(feed, corrected, corrected.updatedAt);
      const sleep = entry("sleep", 0, { createdAt: base + 90 * 60000 });
      expect(sleepViews([sleep, corrected])[0]).toMatchObject({ end: null, incomplete: false });
      expect(sleepViews([entry("sleep", 0), corrected])[0]?.incomplete).toBe(true);
    },
  );
  it("keeps the original correction time across subsequent feeding edits", () => {
    const feed = entry("food", 60);
    const moved = { ...feed, start: base - 60000, updatedAt: base + 70 * 60000 };
    moved.removedWakeEvidence = updatedWakeEvidence(feed, moved, moved.updatedAt);
    const edited = { ...moved, notes: "Corrected amount", updatedAt: base + 100 * 60000 };
    edited.removedWakeEvidence = updatedWakeEvidence(moved, edited, edited.updatedAt);
    const sleep = entry("sleep", 0, { createdAt: base + 90 * 60000 });
    expect(sleepViews([sleep, edited])[0]).toMatchObject({ end: null, incomplete: false });
    expect(sleepViews([entry("sleep", 0), edited])[0]?.incomplete).toBe(true);
  });
  it("recalculates from remaining evidence", () => {
    const next = entry("food", 90);
    expect(
      sleepViews([entry("sleep", 0), entry("food", 60, { deleted: true }), next])[0]?.end,
    ).toBe(next.start);
  });
  it("keeps a later sleep independent from a backdated feed", () => {
    const views = sleepViews([entry("sleep", 0), entry("sleep", 180), entry("food", 60)]);
    expect(views[0]?.end).toBe(base + 60 * 60000);
    expect(views[1]).toMatchObject({ end: null, incomplete: false });
  });
  it("marks an earlier unclosed sleep incomplete", () => {
    expect(sleepViews([entry("sleep", 0), entry("sleep", 180)])[0]?.incomplete).toBe(true);
  });
});
it("moving the only feeding outside a sleep interval preserves an unknown wake-up", () => {
  const moved = entry("food", -10, { previousStarts: [base + 60 * 60000] });
  expect(sleepViews([entry("sleep", 0), moved])[0]).toMatchObject({ end: null, incomplete: true });
});
it("an explicit end remains authoritative even when old evidence was moved", () => {
  const sleep = entry("sleep", 0, { end: base + 30 * 60000 });
  expect(
    sleepViews([sleep, entry("food", -10, { previousStarts: [base + 60 * 60000] })])[0],
  ).toMatchObject({ end: sleep.end, incomplete: false });
});
describe("reports", () => {
  it("clips sleep to day boundaries and labels estimates", () => {
    const summary = summarize([entry("sleep", -30), entry("food", 60)], base, base + 120 * 60000);
    expect(summary).toMatchObject({ sleep: 60 * 60000, estimated: true, feeds: 1 });
  });
  it("uses complete history for intervals despite caregiver filters", () => {
    const a = entry("food", 0, { author: "Sam" }),
      b = entry("food", 30),
      c = entry("food", 90, { author: "Sam" });
    expect(previousIntervals([a, b, c]).get(c.id)).toBe(60 * 60000);
  });
  it("uses strictly earlier times per kind without sorting the original journal", () => {
    const first = entry("food", 0);
    const second = entry("food", 20);
    const tied = entry("food", 20);
    const third = entry("food", 35);
    const rows = [
      third,
      second,
      entry("diaper", 30),
      first,
      entry("food", 32, { deleted: true }),
      tied,
    ];
    expect(previousIntervals(rows)).toEqual(
      new Map([
        [second.id, 20 * 60000],
        [tied.id, 20 * 60000],
        [third.id, 15 * 60000],
      ]),
    );
    expect(rows[0]).toBe(third);
  });
  it("combines text, caregiver and tags", () => {
    const e = entry("note", 0, { notes: "Spit-up after feed", tags: ["fussy", "spit-up"] });
    const f = {
      query: "after",
      kind: "note",
      author: "Alex",
      tags: ["fussy", "other"],
      anyTag: false,
      from: 0,
      to: Infinity,
    };
    expect(matches(e, f)).toBe(false);
    expect(matches(e, { ...f, anyTag: true })).toBe(true);
  });
  it("quotes CSV and prevents spreadsheet formula execution", () => {
    const e = entry("note", 0, { title: "=1+1", notes: 'a,"b"' });
    const text = csv([e], [e]);
    expect(text).toContain('"\'=1+1"');
    expect(text).toContain('"a,""b"""');
  });
  it("rejects backwards time intervals", () => {
    expect(() => validateDraft(entry("sleep", 10, { end: base }))).toThrow("Check the date");
  });
});

it("rejects overlapping open sleep while allowing sleep after an inferred wake-up", () => {
  const first = entry("sleep", 0),
    second = entry("sleep", 120);
  expect(overlappingSleep(second, [first])?.id).toBe(first.id);
  expect(overlappingSleep(second, [first, entry("food", 60)])).toBe(null);
});

it("counts a mixed diaper once, with one pee and one poo", () => {
  const data = ["mixed", "wet", "dirty", "dry"].map((diaperType, i) =>
    entry("diaper", i, { diaperType }),
  );
  expect(summarize(data, base, Infinity)).toMatchObject({ diapers: 4, pee: 2, poo: 2 });
});
it("keeps unclassified bottles separate and never invents a nursing volume", () => {
  const data = [
    entry("food", 0, { foodType: "breast", amount: 75 }),
    entry("food", 1, { foodType: "formula", amount: 100 }),
    entry("food", 2, { foodType: "nursing", amount: 30 }),
    entry("food", 3, { amount: 1, unit: "fl oz" }),
    entry("food", 4, { amount: 50, deleted: true }),
  ];
  expect(summarize(data, base, Infinity)).toMatchObject({
    breast: 75,
    formula: 100,
    unspecified: 30,
    nursing: 1,
    milk: 205,
  });
  expect(validateDraft(data[2]).amount).toBeNull();
});
it("stores height in centimetres to the nearest millimetre", () => {
  const height = entry("height", 0, { amount: 52.3, unit: "cm" });
  expect(validateDraft(height)).toMatchObject({ kind: "height", amount: 52.3, unit: "cm" });
  for (const amount of [null, 0, -1, 52.34])
    expect(() => validateDraft({ ...height, amount })).toThrow(/height|Invalid amount/);
  expect(() => validateDraft({ ...height, unit: "kg" })).toThrow("height");
});

it("normalizes weights and rejects invalid measurements", () => {
  expect(weightGrams(entry("weight", 0, { amount: 4.125, unit: "kg" }))).toBe(4125);
  expect(weightGrams(entry("weight", 1, { amount: 4125, unit: "g" }))).toBe(4125);
  expect(() => validateDraft(entry("weight", 0, { amount: -1, unit: "kg" }))).toThrow(
    "Invalid amount",
  );
  for (const amount of [null, 0, 0.0001])
    expect(() => validateDraft(entry("weight", 0, { amount, unit: "kg" }))).toThrow(
      "Enter a positive weight",
    );
  expect(() => validateDraft(entry("weight", 0, { amount: 4, unit: "mL" }))).toThrow(
    "Enter a positive weight",
  );
});

it("accepts the exact text and tag limits and rejects overflow", () => {
  const draft = entry("note", 0, {
    title: "a".repeat(120),
    notes: "b".repeat(5000),
    tags: Array.from({ length: 20 }, (_, i) => String(i).padStart(40, "x")),
  });
  expect(validateDraft(draft).tags).toEqual(draft.tags);
  for (const change of [
    { title: draft.title + "a" },
    { notes: draft.notes + "b" },
    { tags: [...draft.tags, "extra"] },
    { tags: ["x".repeat(41)] },
  ]) {
    expect(() => validateDraft({ ...draft, ...change })).toThrow(
      /Invalid title|Invalid notes|Use up to 20 tags/,
    );
  }
});
