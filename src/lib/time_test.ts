import { expect, it } from "vitest";

import { instant, eventInstant, localISO, localDay } from "./time";

it("records the 1:30 PM Alberta wake-up before 2:08 PM on December 15", () => {
  const now = Date.parse("2026-12-15T20:08:00Z");
  for (const zone of ["America/Edmonton", "America/Resolute"]) {
    const wake = eventInstant("2026-12-15T13:30", zone, now);
    expect(new Date(wake).toISOString()).toBe("2026-12-15T19:30:00.000Z");
    expect(localISO(wake, zone)).toBe("2026-12-15T13:30:00.000-06:00");
    expect(() => eventInstant("2026-12-15T13:30:00-07:00", zone, now)).toThrow("14:30");
    expect(() => eventInstant("2026-12-15T15:30", zone, now)).toThrow("Future time");
  }
});
it("respects explicit instants, preserves milliseconds and rolls over midnight locally", () => {
  const t = instant("2026-12-16T01:30:00.123Z", "America/Edmonton");
  expect(localISO(t, "America/Edmonton")).toBe("2026-12-15T19:30:00.123-06:00");
  expect(instant("2026-12-15T18:30:00.123-07:00")).toBe(t);
});
it("requires a zone and disambiguates clock transitions", () => {
  expect(() => instant("2026-12-15T13:30")).toThrow("timezone");
  expect(() => instant("2026-03-08T02:30", "America/Denver")).toThrow("does not exist");
  expect(() => instant("2026-11-01T01:30", "America/Denver")).toThrow("twice");
  expect(instant("2026-11-01T01:30-07:00") - instant("2026-11-01T01:30-06:00")).toBe(3600000);
});

it("keeps local reports aligned with midnight across time changes", () => {
  const day = localDay("2026-12-15", "America/Edmonton");
  expect(day.toISOString()).toBe("2026-12-15T06:00:00.000Z");
  const spring = localDay("2026-03-08", "America/Denver");
  expect(spring.clone().add(1, "day").diff(spring, "hours")).toBe(23);
});
