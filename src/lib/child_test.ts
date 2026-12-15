import { expect, it } from "vitest";

import { babyAge } from "./child";

it.each([
  ["2024-01-31", "0 days"],
  ["2024-02-01", "1 day"],
  ["2024-02-07", "7 days"],
  ["2024-02-08", "1 week"],
  ["2024-02-14", "2 weeks"],
  ["2024-04-29", "12 weeks"],
  ["2024-04-30", "3 months"],
  ["2025-01-31", "12 months"],
])("shows completed calendar units on %s", (today, expected) => {
  expect(babyAge("2024-01-31", today)).toBe(expected);
});

it("leaves age blank for missing, invalid or future dates", () => {
  for (const birthdate of [null, "2025-02-29", "2025-03-02"]) {
    expect(babyAge(birthdate, "2025-03-01")).toBeNull();
  }
});
