import { expect, it } from "vitest";

import { milestones, milestoneStage } from "./milestones";

it("shows the current checkpoint or the next one between ages", () => {
  expect([0, 2, 3, 5, 7, 9, 10, 12, 13].map((age) => milestoneStage(age).months)).toEqual([
    2, 2, 4, 6, 9, 9, 12, 12, 12,
  ]);
});

it("keeps a distinct journal entry for each observation", () => {
  const ids = milestones.flatMap((stage) => stage.items.map((item) => item.id));
  expect(new Set(ids).size).toBe(ids.length);
});
