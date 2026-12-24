import { Button } from "@base-ui/react/button";
import { ChevronDown, ChevronUp } from "lucide-react";
import { useMemo, useState, type UIEventHandler, type PointerEvent } from "react";

import { duration, type CareEvent, type SleepView } from "#/lib/events";
import { insights } from "#/lib/insights";
import { diaperCounts, entryContent, trendHeaders, trendLabels } from "#/lib/labels";
import { localDate } from "#/lib/time";

type Stats = ReturnType<typeof insights>;
const day = 86400000;

function fitFeedingWeek(list: HTMLDivElement) {
  const table = list.querySelector("table")!;
  const resize = () => {
    const lastDay = table.tBodies[7];
    if (!lastDay) return;
    const top = table.getBoundingClientRect().top;
    list.style.maxHeight = Math.ceil(lastDay.getBoundingClientRect().bottom - top) + "px";
    list.style.setProperty("--header-height", table.tHead!.offsetHeight + "px");
  };
  const observer = new ResizeObserver(resize);
  observer.observe(table);
  return () => {
    observer.disconnect();
    list.style.removeProperty("max-height");
    list.style.removeProperty("--header-height");
  };
}

function hasSleep(p: Stats["last24"]) {
  return p.sleep > 0 || p.wakes > 0 || p.ongoing;
}

function sleepSegments(period: Stats["last24"], sleeps: SleepView[]) {
  return sleeps.flatMap((sleep) => {
    const start = Math.max(period.from, sleep.event.start);
    const end = Math.min(period.to, sleep.end ?? period.to);
    if (sleep.incomplete || end <= start) return [];
    return [{ sleep, start, end }];
  });
}

function SleepStrip({
  period,
  sleeps,
  startTime,
  endTime,
}: {
  period: Stats["last24"];
  sleeps: SleepView[];
  startTime: number;
  endTime: number;
}) {
  const span = endTime - startTime;
  const position = (time: number) => ((time - startTime) / span) * 100 + "%";
  const { from, to } = period;
  return (
    <span aria-hidden="true" className="sleep-strip">
      {period.partial && <span className="before-birth" style={{ width: position(from) }} />}
      {sleepSegments(period, sleeps).map(({ sleep, start, end }) => (
        <span
          key={sleep.event.id}
          style={{
            left: position(start),
            width: ((end - start) / span) * 100 + "%",
          }}
        />
      ))}
      {to < endTime && <span className="sleep-future" style={{ left: position(to) }} />}
    </span>
  );
}

function calendarLabel(period: Stats["last24"], index: number, zone: string) {
  if (index === 1) return "Today";
  if (index === 2) return "Yesterday";
  return localDate(period.from, zone).format("MMM D");
}

function sleepPeriodLabel(p: Stats["last24"], index: number, zone: string) {
  if (index === 0) return p.partial ? "Since birth" : trendLabels.lastDay;
  return calendarLabel(p, index, zone) + (p.partial ? "*" : "");
}

function sleepTotal(p: Stats["last24"]) {
  return (p.estimated ? "~" : "") + duration(p.sleep);
}

function SleepChart({
  expanded,
  loadOlder,
  periods,
  sleeps,
  zone,
}: {
  expanded: boolean;
  loadOlder: UIEventHandler<HTMLDivElement>;
  periods: Stats["periods"];
  sleeps: SleepView[];
  zone: string;
}) {
  const [marker, setMarker] = useState<{ index: number; ratio: number; time: string } | null>(null);
  function inspect(e: PointerEvent<HTMLButtonElement>, index: number, start: number, end: number) {
    const strip = e.currentTarget.querySelector(".sleep-strip, .sleep-empty")!;
    const rect = strip.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    setMarker({
      index,
      ratio,
      time: localDate(Math.min(end - 1, start + ratio * (end - start)), zone).format("h:mm A"),
    });
  }
  const [selection, setSelection] = useState(0);
  const selected = periods[selection] ? selection : 0;
  const current = periods[selected]!;
  const metrics = [sleepTotal(current), duration(current.longest), current.wakes];
  const label =
    sleepPeriodLabel(current, selected, zone) +
    (selected > 0 && selected <= 2 ? " · " + localDate(current.from, zone).format("MMM D") : "");
  return (
    <div className="sleep-chart">
      <div className="sleep-metrics" role="status" aria-atomic="true">
        <span className="sr-only">{label}</span>
        {trendHeaders.sleep.map((metric, index) => (
          <span key={metric}>
            {metric}
            <strong>{hasSleep(current) ? metrics[index] : "N/A"}</strong>
          </span>
        ))}
      </div>
      <div className="relative">
        <div className="sleep-legend" style={{ visibility: marker ? "hidden" : "visible" }}>
          <span className="sleep-key">Asleep</span>
          <span className="sleep-key awake">Awake</span>
          <span className="sleep-key later">Later</span>
        </div>
        {marker && (
          <span className="sleep-guide" aria-hidden="true">
            <span
              className="cursor-time"
              style={{ left: `clamp(36px, ${marker.ratio * 100}%, 100% - 36px)` }}
            >
              {marker.time}
            </span>
          </span>
        )}
      </div>
      <div className={expanded ? "trend-days" : undefined} onScroll={loadOlder}>
        {periods.map((p, i) => {
          const active = selected === i;
          const midnight = localDate(p.from, zone).startOf("day");
          const startTime = i === 0 ? p.to - day : midnight.valueOf();
          const endTime = i === 0 ? p.to : midnight.clone().add(1, "day").valueOf();
          const logged = hasSleep(p);
          return (
            <Button
              key={i === 0 ? "rolling" : p.from}
              className="sleep-period"
              aria-pressed={active}
              onPointerDown={(e) => {
                if (!e.isPrimary) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                inspect(e, i, startTime, endTime);
              }}
              onPointerMove={(e) => {
                if (e.isPrimary && e.currentTarget.hasPointerCapture(e.pointerId))
                  inspect(e, i, startTime, endTime);
              }}
              onLostPointerCapture={() => setMarker(null)}
              onContextMenu={(e) => e.preventDefault()}
              onClick={() => setSelection(i)}
            >
              <span className="flex items-center justify-between">
                <strong className="flex items-center gap-tight">
                  {sleepPeriodLabel(p, i, zone)}
                  {i === 0 && logged && !p.partial && (
                    <span className="text-caption font-body text-muted">
                      · from {localDate(startTime, zone).format("h:mm A")}
                    </span>
                  )}
                </strong>
                {!logged && (
                  <span className="text-muted">
                    {p.incomplete ? "Incomplete" : "No sleep logged"}
                  </span>
                )}
                {logged && (
                  <>
                    <span aria-hidden="true" className="sleep-preview">
                      Longest {duration(p.longest)} · {p.wakes} {p.wakes === 1 ? "wake" : "wakes"}
                    </span>
                    <strong>{sleepTotal(p)}</strong>
                  </>
                )}
              </span>
              {logged ? (
                <SleepStrip period={p} sleeps={sleeps} startTime={startTime} endTime={endTime} />
              ) : (
                <span className="sleep-empty" />
              )}
              {marker && (marker.index === 0) === (i === 0) && (
                <span aria-hidden="true" className="sleep-guide">
                  <span className="trend-cursor" style={{ left: marker.ratio * 100 + "%" }} />
                </span>
              )}
            </Button>
          );
        })}
      </div>
    </div>
  );
}

export function PeriodTrend({
  kind,
  events,
  birth,
  stats,
  sleeps,
  zone,
}: {
  kind: "food" | "sleep" | "diaper";
  events: CareEvent[];
  birth: number;
  stats: Stats;
  sleeps: SleepView[];
  zone: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const [table, setTable] = useState(false);
  const { last24 } = stats;
  const food = kind === "food";
  const sleep = kind === "sleep";
  const [count, setCount] = useState(7);
  const data = useMemo(
    () => (count <= 7 ? stats : insights(events, last24.to, birth, 1, count, zone)),
    [count, stats, events, last24.to, birth, zone],
  );
  const history = food || sleep ? data.calendarDays : data.periods;
  const oldest = history.at(-1)!.from;
  const hasMore = Number.isFinite(birth)
    ? oldest > birth
    : events.some((e) => !e.deleted && e.start < oldest);
  const loadOlder: UIEventHandler<HTMLDivElement> = ({ currentTarget: list }) => {
    if (expanded && hasMore && list.scrollHeight - list.scrollTop - list.clientHeight < 48)
      setCount(count + 7);
  };
  const visible = expanded ? history : history.slice(0, 2);
  const periods = food || sleep ? [last24, ...visible] : visible;
  const peak = Math.max(1, ...periods.map((p) => (food ? p.milk : p.diapers)));
  const clock = (ms: number) => localDate(ms, zone).format("h:mm A");
  function rowLabel(period: Stats["last24"], index: number) {
    if (index === 0) return kind === "diaper" ? trendLabels.now : trendLabels.lastDay;
    if (kind === "diaper") return localDate(period.to, zone).format("MMM D");
    return calendarLabel(period, index, zone);
  }

  const toggleHistory = history.length > 2 && (
    <Button
      className="trend-history"
      aria-expanded={expanded}
      onClick={() => {
        setCount(food && !expanded && hasMore ? 14 : 7);
        setExpanded(!expanded);
      }}
    >
      {expanded ? trendLabels.showLess : `Show ${history.length} days`}
      {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
    </Button>
  );
  return (
    <section className={sleep ? "card trend sleep-trend" : "card trend"}>
      <div className="summary-title">
        <h2>{food ? trendLabels.feeding : entryContent[kind].label} trends</h2>
        {sleep && (
          <div className="sleep-options" role="group" aria-label="Sleep view">
            {["Chart", "Table"].map((label) => (
              <Button
                key={label}
                aria-pressed={table === (label === "Table")}
                onClick={() => setTable(label === "Table")}
              >
                <span>{label}</span>
              </Button>
            ))}
          </div>
        )}
      </div>
      {sleep && !table ? (
        <SleepChart
          loadOlder={loadOlder}
          expanded={expanded}
          periods={periods}
          sleeps={sleeps}
          zone={zone}
        />
      ) : (
        <>
          {kind === "diaper" && (
            <p className="text-meta text-muted">
              24-hour periods ending at {clock(last24.to)}
              {periods.some((p) => p.partial) ? " · * From birthdate" : ""}
            </p>
          )}
          <div
            ref={food && expanded ? fitFeedingWeek : undefined}
            className={expanded ? (food ? "trend-days feeding-week" : "trend-days") : undefined}
            onScroll={loadOlder}
          >
            <table>
              <thead>
                <tr>
                  <th scope="col">{sleep || food ? "Day" : trendLabels.ending}</th>
                  {trendHeaders[kind].map((h) => (
                    <th scope="col" key={h}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              {periods.map((p, i) => (
                <tbody key={i === 0 ? "rolling" : p.from}>
                  <tr>
                    <th scope="row">
                      {rowLabel(p, i)}
                      {p.partial && !food ? "*" : ""}
                    </th>
                    {food ? (
                      <>
                        <td>{p.feeds}</td>
                        <td>{p.milkPerHour === null && !p.milk ? "N/A" : p.milk + " mL"}</td>
                        <td>{p.milkPerHour === null ? "N/A" : p.milkPerHour.toFixed(1)}</td>
                      </>
                    ) : sleep && !hasSleep(p) ? (
                      <td colSpan={3}>{p.incomplete ? "Incomplete" : "No sleep logged"}</td>
                    ) : sleep ? (
                      <>
                        <td>
                          {p.estimated ? "~" : ""}
                          {duration(p.sleep)}
                        </td>
                        <td>{duration(p.longest)}</td>
                        <td>{p.wakes}</td>
                      </>
                    ) : (
                      <>
                        <td>{p.diapers}</td>
                        <td>{p.pee}</td>
                        <td>{p.poo}</td>
                      </>
                    )}
                  </tr>
                  {food && (
                    <tr>
                      <td colSpan={4} className="text-caption text-muted">
                        Avg feed to next wake ·{" "}
                        {p.averageFeedToWake === null
                          ? "N/A"
                          : (p.estimatedFeedToWake ? "~" : "") + duration(p.averageFeedToWake)}
                      </td>
                    </tr>
                  )}
                  {!sleep && (
                    <tr aria-hidden="true">
                      <td colSpan={4} aria-label={food ? "Milk volume" : "Diaper count"}>
                        <div className="volume-track">
                          <span
                            style={{ width: ((food ? p.milk : p.diapers) / peak) * 100 + "%" }}
                          />
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              ))}
            </table>
          </div>
        </>
      )}
      {sleep && (
        <p className="text-meta text-muted">
          {periods.some((p, i) => p.partial && (table || i > 0)) && "* From birthdate. "}
          {periods.some((p) => p.incomplete > 0) && "Unknown wake-ups excluded."}
        </p>
      )}
      {kind === "diaper" && (
        <p className="text-meta text-muted">
          Last 24h · {diaperCounts(last24)}. Mixed diapers count in both.
        </p>
      )}
      {toggleHistory}
    </section>
  );
}
