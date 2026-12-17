import { Button } from "@base-ui/react/button";
import { memo, useMemo } from "react";

import { detail, duration, previousIntervals, type CareEvent, type SleepView } from "#/lib/events";
import { feedChanges } from "#/lib/insights";
import { bottleLabel, entryContent, editorLabels, timelineLabels } from "#/lib/labels";
import type { Pending } from "#/lib/local-store";
import { journalClock, localDay } from "#/lib/time";

import { EntryIcon } from "./entry-icon";

export const TimelineEntries = memo(function TimelineEntries({
  today,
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
  today: string;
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
  const yesterday = localDay(today, zone).subtract(1, "day").format("YYYY-MM-DD");
  const days = new Map<string, CareEvent[]>();
  for (const entry of entries.slice(0, limit)) {
    const day = local(entry.start).format("YYYY-MM-DD");
    const group = days.get(day);
    if (group) group.push(entry);
    else days.set(day, [entry]);
  }

  function renderEntry(e: CareEvent) {
    const s = sleepMap.get(e.id);
    const interval = intervals.get(e.id);
    const delta = changes.get(e.id);
    const pending = pendingById.get(e.id);
    const start = local(e.start);
    const startTime = start.format("h:mm A");
    const date = start.format("MMM D");
    const type = e.foodType === "bottle" && e.kind === "food" ? bottleLabel : detail(e);
    const title = e.title || (e.kind === "food" && type) || entryContent[e.kind].label;
    const heading = [
      title,
      type !== title && type,
      e.kind === "sleep"
        ? s?.end != null
          ? duration(s.end - e.start)
          : s?.incomplete
            ? "Wake-up unknown"
            : "Sleeping"
        : e.end !== null
          ? duration(e.end - e.start)
          : null,
      e.amount !== null &&
      (e.kind === "weight" ||
        e.kind === "height" ||
        (e.kind === "food" && !["nursing", "solids"].includes(e.foodType)))
        ? `${e.amount} ${e.unit}`
        : null,
    ]
      .filter(Boolean)
      .join(" · ");
    const summary = [
      s?.end != null && `Woke ${time(s.end)}${s.estimated ? " · estimated" : ""}`,
      e.kind === "food" && e.fedAsleep && editorLabels.fedAsleep,
      pending && timelineLabels.pending,
    ]
      .filter(Boolean)
      .join(" · ");
    return (
      <article className="event-row relative grid items-center" key={e.id}>
        <span className={`category-icon justify-self-center ${e.kind}`}>
          <EntryIcon kind={e.kind} size={17} />
        </span>
        <Button
          className="event-open text-left text-body"
          onClick={() => onEdit(e)}
          aria-describedby={summary ? `summary-${e.id}` : undefined}
        >
          <strong className="block">
            <span className="sr-only">{editorLabels.edit} </span>
            {heading}
          </strong>
          <span className="sr-only">
            {" "}
            at {startTime}, {date}
          </span>
        </Button>
        <time className="event-time whitespace-nowrap" dateTime={start.toISOString()}>
          {startTime}
        </time>
        <div className="event-content col-start-2 -col-end-1 min-w-0">
          {e.notes && <p className="text-detail text-ink">{e.notes}</p>}
          {summary && <p id={`summary-${e.id}`}>{summary}</p>}
          {s?.estimated && (
            <p className="estimate">Wake-up estimated from feeding. Tap to adjust.</p>
          )}
          {interval !== undefined && (e.kind === "food" || e.kind === "diaper") && (
            <p>
              {duration(interval)} since last {e.kind === "food" ? "feed" : "diaper"}
              {delta !== undefined && ` · ${delta > 0 ? "+" : ""}${delta} mL vs last measured feed`}
            </p>
          )}
          {e.tags.length > 0 && (
            <div className="tags flex flex-wrap gap-compact">
              {e.tags.map((t) => (
                <Button key={t} onClick={() => onTag(t)}>
                  #{t}
                </Button>
              ))}
            </div>
          )}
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
      </article>
    );
  }

  return Array.from(days, ([day, rows]) => {
    const date = localDay(day, zone);
    const relative =
      day === today ? timelineLabels.today : day === yesterday ? timelineLabels.yesterday : null;
    const label = relative
      ? `${relative} · ${date.format("MMM D")}`
      : date.format(day.slice(0, 4) === today.slice(0, 4) ? "dddd · MMM D" : "MMM D, YYYY");
    return (
      <section key={day}>
        <h2 className="day-heading">
          <time dateTime={day}>{label}</time>
        </h2>
        {rows.map(renderEntry)}
      </section>
    );
  });
});
