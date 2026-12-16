import { Button } from "@base-ui/react/button";
import { ChevronRight } from "lucide-react";
import { memo, useMemo } from "react";

import { entryContent } from "#/lib/entry-content";
import { detail, duration, previousIntervals, type CareEvent, type SleepView } from "#/lib/events";
import { feedChanges } from "#/lib/insights";
import type { Pending } from "#/lib/local-store";
import { journalClock } from "#/lib/time";

import { EntryIcon } from "./entry-icon";

export const TimelineEntries = memo(function TimelineEntries({
  entries,
  history,
  limit,
  sleepMap,
  pending: pendingEntries,
  zone,
  onEdit,
  onTag,
  onDiscard,
}: {
  entries: CareEvent[];
  history: CareEvent[];
  limit: number;
  sleepMap: ReadonlyMap<string, SleepView>;
  pending: Pending[];
  zone: string;
  onEdit: (event: CareEvent) => void;
  onTag: (tag: string) => void;
  onDiscard: (id: string) => Promise<void>;
}) {
  const { local, time } = journalClock(zone);
  const intervals = useMemo(() => previousIntervals(history), [history]);
  const changes = useMemo(() => feedChanges(history), [history]);
  const pendingById = useMemo(
    () => new Map(pendingEntries.map((item) => [item.event.id, item])),
    [pendingEntries],
  );
  return entries.slice(0, limit).map((e) => {
    const s = sleepMap.get(e.id);
    const interval = intervals.get(e.id);
    const delta = changes.get(e.id);
    const pending = pendingById.get(e.id);
    const start = local(e.start);
    const startTime = start.format("h:mm A");
    const date = start.format("MMM D");
    const description = detail(e);
    const summary = [
      e.kind === "sleep"
        ? s?.end != null
          ? `${duration(s.end - e.start)} · Woke ${time(s.end)}${s.estimated ? " · estimated" : ""}`
          : s?.incomplete
            ? "Wake-up unknown"
            : "Sleeping"
        : e.end !== null
          ? duration(e.end - e.start)
          : null,
      e.amount !== null &&
      (e.kind === "weight" || (e.kind === "food" && !["nursing", "solids"].includes(e.foodType)))
        ? `${e.amount} ${e.unit}`
        : null,
      pending && "Pending",
    ]
      .filter(Boolean)
      .join(" · ");
    return (
      <article className="event-row relative flex items-start" key={e.id}>
        <div className="event-time shrink-0 tabular-nums">
          {startTime}
          <small className="block">{date}</small>
        </div>
        <span className={`event-icon ${e.kind}`}>
          <EntryIcon kind={e.kind} />
        </span>
        <div className="event-content min-w-0 flex-1">
          <Button
            className="event-open grid min-h-section w-full text-left text-body"
            onClick={() => onEdit(e)}
          >
            <strong>
              <span className="sr-only">Edit </span>
              {e.title || entryContent[e.kind].label}
              {description && ` · ${description}`}
            </strong>
            {summary && <span>{summary}</span>}
            <span className="sr-only">
              {" "}
              at {startTime}, {date}
            </span>
          </Button>
          {e.notes && <p>{e.notes}</p>}
          {s?.estimated && (
            <p className="estimate">Wake-up estimated from feeding. Tap to adjust.</p>
          )}
          {interval !== undefined && (e.kind === "food" || e.kind === "diaper") && (
            <p>
              {duration(interval)} since last {e.kind === "food" ? "feed" : "diaper"}
              {delta !== undefined && ` · ${delta > 0 ? "+" : ""}${delta} mL vs last measured feed`}
            </p>
          )}
          <div className="tags flex flex-wrap gap-compact">
            {e.tags.map((t) => (
              <Button key={t} onClick={() => onTag(t)}>
                #{t}
              </Button>
            ))}
          </div>
          {pending?.conflict && (
            <div className="error">
              {pending.conflict}
              <Button
                className="text-button"
                onClick={() => {
                  if (
                    window.confirm(
                      "Discard this phone's pending change and use the latest shared entry?",
                    )
                  )
                    void onDiscard(e.id);
                }}
              >
                Use latest shared entry
              </Button>
            </div>
          )}
        </div>
        <ChevronRight className="mt-0.75 text-muted" aria-hidden="true" size={18} />
      </article>
    );
  });
});
