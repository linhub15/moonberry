import { useMemo } from "react";

import { ageGuide } from "#/lib/age-guide";
import { babyAge } from "#/lib/child";
import { sleepViews, type CareEvent } from "#/lib/events";
import { insights, type SnapshotDays } from "#/lib/insights";
import { localDate } from "#/lib/time";

export function useJournalHistory(history: CareEvent[], birth: number) {
  return useMemo(() => {
    const events = history.filter((entry) => entry.start >= birth);
    const sleeps = sleepViews(events);
    const live = events.filter((entry) => !entry.deleted).sort((a, b) => b.start - a.start);
    const [lastWeight, priorWeight] = live.filter((entry) => entry.kind === "weight");
    return {
      events,
      live,
      sleeps,
      lastHeight: live.find((entry) => entry.kind === "height"),
      lastWeight,
      priorWeight,
      sleepMap: new Map(sleeps.map((sleep) => [sleep.event.id, sleep])),
      active: sleeps.find((sleep) => sleep.end === null && !sleep.incomplete),
      latestSleep: sleeps.at(-1),
      lastFood: live.find((entry) => entry.kind === "food"),
      lastDiaper: live.find((entry) => entry.kind === "diaper"),
      tags: [...new Set(live.flatMap((entry) => entry.tags))].sort(),
    };
  }, [history, birth]);
}

export function useJournalSummary(
  events: CareEvent[],
  now: number,
  birth: number,
  birthdate: string | null,
  zone: string,
  days: SnapshotDays,
) {
  return useMemo(() => {
    const stats = insights(events, now, birth, days, 7, zone);
    const topics = ageGuide(birthdate, zone, events, stats.last24);
    const age = babyAge(birthdate, localDate(now, zone).format("YYYY-MM-DD"));
    return { stats, topics, age };
  }, [birth, birthdate, days, events, now, zone]);
}
