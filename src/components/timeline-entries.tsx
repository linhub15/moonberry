import { Button } from "@base-ui/react/button";
import { ChevronDown } from "lucide-react";
import { memo, useMemo, useState } from "react";

import { detail, duration, previousIntervals, type CareEvent, type SleepView } from "#/lib/events";
import { feedSessionLabel, feedSessions } from "#/lib/feed-sessions";
import { feedChanges, type insights } from "#/lib/insights";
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
  feedGaps,
  pending: pendingEntries,
  zone,
  onEdit,
  onLink,
  onTag,
  onDiscard,
}: {
  today: string;
  entries: CareEvent[];
  history: CareEvent[];
  limit: number;
  feedGaps: ReturnType<typeof insights>["feedGaps"];
  sleepMap: ReadonlyMap<string, SleepView>;
  pending: Pending[];
  zone: string;
  onLink: (event: CareEvent) => void;
  onEdit: ((event: CareEvent) => void) | undefined;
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
  const [expanded, setExpanded] = useState<string | null>(null);
  const { sessions, previous } = useMemo(
    () => feedSessions(history, sleepMap),
    [history, sleepMap],
  );
  const visible = entries.slice(0, limit);
  const ids = new Set(visible.map((e) => e.id));
  const groups = new Map<string, CareEvent[]>();
  for (const e of visible) {
    const session = sessions.get(e.id);
    if (
      session &&
      session.first.id === e.id &&
      session.portions.length > 1 &&
      session.portions.every((p) => ids.has(p.id) && !pendingById.has(p.id))
    ) {
      const newestFirst = [...session.portions].reverse();
      for (const p of newestFirst) groups.set(p.id, newestFirst);
    }
  }
  const days = new Map<string, CareEvent[]>();
  for (const entry of visible) {
    const latest = groups.get(entry.id)?.[0];
    if (latest && entry.id !== latest.id) continue;
    const day = local(entry.start).format("YYYY-MM-DD");
    const group = days.get(day);
    if (group) group.push(entry);
    else days.set(day, [entry]);
  }

  function renderEntry(e: CareEvent) {
    const prior = previous.get(e.id);
    const joined = prior && sessions.get(prior.id) === sessions.get(e.id);
    const s = sleepMap.get(e.id);
    const interval = intervals.get(e.id);
    const gap = feedGaps.get(e.id);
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
      gap && `${gap.estimated ? "~" : ""}${duration(gap.duration)} until next wake`,
      pending && timelineLabels.pending,
    ]
      .filter(Boolean)
      .join(" · ");
    return (
      <article className="event-row relative grid items-center" key={e.id}>
        {groups.has(e.id) ? (
          <span className="portion-branch" aria-hidden="true" />
        ) : (
          <span className={`category-icon justify-self-center ${e.kind}`}>
            <EntryIcon kind={e.kind} size={17} />
          </span>
        )}
        <Button
          className="event-open text-left text-body"
          disabled={!onEdit}
          onClick={() => onEdit?.(e)}
          aria-describedby={summary ? `summary-${e.id}` : undefined}
        >
          <strong className="block">
            {onEdit && <span className="sr-only">{editorLabels.edit} </span>}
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
            <p className="estimate">Wake-up estimated from feeding.{onEdit && " Tap to adjust."}</p>
          )}
          {interval !== undefined && (e.kind === "food" || e.kind === "diaper") && (
            <p>
              {duration(interval)} since last {e.kind === "food" ? "feed" : "diaper"}
              {delta !== undefined && ` · ${delta > 0 ? "+" : ""}${delta} mL vs last measured feed`}
            </p>
          )}
          {onEdit && prior && ids.has(prior.id) && (
            <Button
              className="text-button relative z-10 min-h-touch"
              onClick={() => onLink({ ...e, feedLink: { previousId: prior.id, join: !joined } })}
            >
              {joined ? "Split session here" : "Group with " + time(prior.start) + " feed"}
            </Button>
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

  function renderRow(e: CareEvent) {
    const portions = groups.get(e.id);
    if (!portions) return renderEntry(e);
    const open = expanded === e.id;
    const session = sessions.get(e.id)!;
    return (
      <div key={e.id} className="feed-session">
        <div className="event-row relative grid items-center">
          <span className="category-icon food justify-self-center">
            <EntryIcon kind="food" size={17} />
          </span>
          <Button
            className="event-open text-left text-body"
            aria-expanded={open}
            onClick={() => setExpanded(open ? null : e.id)}
          >
            <strong>{feedSessionLabel(session)}</strong>
            <span className="flex items-center gap-compact text-detail text-muted">
              {portions.length} portions · {duration(e.start - session.first.start)}{" "}
              <ChevronDown size={16} className={open ? "rotate-180" : ""} />
            </span>
          </Button>
          <time className="event-time whitespace-nowrap">{time(e.start)}</time>
        </div>
        {open && (
          <div className="feed-portions" role="group" aria-label="Feed portions">
            {portions.map(renderEntry)}
          </div>
        )}
      </div>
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
        {rows.map(renderRow)}
      </section>
    );
  });
});
