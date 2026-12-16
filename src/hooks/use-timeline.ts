import { useCallback, useMemo } from "react";

import { matches, type CareEvent, type SleepView } from "#/lib/events";
import { localDay } from "#/lib/time";

export const emptyFilters = {
  query: "",
  by: "",
  tag: "",
  anyTag: false,
  from: "",
  to: "",
  sleepFilter: "",
};
export type TimelineFilters = typeof emptyFilters;

export function useTimeline({
  live,
  sleepMap,
  zone,
  kind,
  filters,
  timeline,
  showFilters,
}: {
  live: CareEvent[];
  sleepMap: ReadonlyMap<string, SleepView>;
  zone: string;
  kind: string;
  filters: TimelineFilters;
  timeline: boolean;
  showFilters: boolean;
}) {
  const matchingEntries = useCallback(
    ({ query, by, tag, anyTag, from, to, sleepFilter }: TimelineFilters) => {
      const selectedTags = tag
        .split(",")
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean);
      const criteria = {
        query,
        kind,
        author: by,
        tags: selectedTags,
        anyTag,
        from: from ? localDay(from, zone).valueOf() : -Infinity,
        to: to ? localDay(to, zone).endOf("day").valueOf() : Infinity,
      };
      return live.filter((event) => {
        if (!matches(event, criteria)) return false;
        if (!sleepFilter) return true;
        const sleep = sleepMap.get(event.id);
        return sleepFilter === "estimated" ? sleep?.estimated : sleep?.incomplete;
      });
    },
    [kind, live, sleepMap, zone],
  );
  const filtered = useMemo(
    () => (timeline ? matchingEntries(filters) : []),
    [timeline, matchingEntries, filters],
  );
  const authors = useMemo(
    () => (showFilters ? [...new Set(live.map((e) => e.author))].sort() : []),
    [showFilters, live],
  );
  return { matchingEntries, filtered, authors };
}
