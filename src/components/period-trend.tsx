import { Button } from "@base-ui/react/button";
import { Check, ChevronDown, ChevronRight, ChevronUp } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { duration, type SleepView } from "#/lib/events";
import type { insights } from "#/lib/insights";
import { diaperCounts, entryContent, feedTypes, trendHeaders, trendLabels } from "#/lib/labels";
import { localDate } from "#/lib/time";

import { Sheet } from "./controls";

type Stats = ReturnType<typeof insights>;
const day = 86400000;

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

function SleepDetails({
  period,
  sleeps,
  zone,
  label,
  close,
  now,
}: {
  now: number;
  period: Stats["last24"];
  sleeps: SleepView[];
  zone: string;
  label: string;
  close: () => void;
}) {
  const dateTime = (ms: number) => localDate(ms, zone).format("MMM D, h:mm A");
  const clock = (ms: number) => localDate(ms, zone).format("h:mm A");
  const segments = sleepSegments(period, sleeps);
  const spansDates = !localDate(period.from, zone).isSame(localDate(period.to - 1, zone), "day");
  return (
    <Sheet title={label} close={close} dismissible>
      <p className="text-meta text-muted">
        {dateTime(period.from)} to {dateTime(period.to)}
      </p>
      <h3 className="mt-stack">
        {hasSleep(period) ? sleepTotal(period) + " asleep" : "No sleep logged"}
      </h3>
      <ul>
        {segments.map(({ sleep, start, end }) => {
          const ongoing = sleep.end === null && end === now;
          return (
            <li key={sleep.event.id} className="sleep-session">
              {spansDates && (
                <div className="text-caption text-muted">
                  {localDate(start, zone).format("ddd, MMM D")}
                </div>
              )}
              <div className="flex items-center justify-between">
                <span>
                  {clock(start)} to {ongoing ? "now" : clock(end)}
                </span>
                <strong>{duration(end - start)}</strong>
              </div>
              <div className="text-meta text-muted">
                {sleep.event.start < start && "Started earlier. "}
                {ongoing
                  ? "Still asleep"
                  : sleep.end === null || sleep.end > end
                    ? "Continued past midnight"
                    : sleep.estimated
                      ? "Estimated wake-up"
                      : ""}
              </div>
            </li>
          );
        })}
      </ul>
      {period.incomplete > 0 && <p className="text-meta text-muted">Unknown wake-ups excluded.</p>}
    </Sheet>
  );
}

function SleepChart({
  periods,
  sleeps,
  zone,
}: {
  periods: Stats["periods"];
  sleeps: SleepView[];
  zone: string;
}) {
  const [selection, setSelection] = useState(0);
  const selected = periods[selection] ? selection : 0;
  const current = periods[selected]!;
  const metrics = [sleepTotal(current), duration(current.longest), current.wakes];
  const [details, setDetails] = useState(false);
  const hold = useRef<number | undefined>(undefined);
  function cancelHold() {
    window.clearTimeout(hold.current);
  }
  useEffect(() => cancelHold, []);
  const label =
    sleepPeriodLabel(current, selected, zone) +
    (selected > 0 && selected <= 2 ? " · " + localDate(current.from, zone).format("MMM D") : "");
  return (
    <div className="sleep-chart">
      <div className="sleep-summary">
        <div role="status" aria-atomic="true">
          <strong className="sleep-date">{label}</strong>
          <div className="sleep-metrics">
            {trendHeaders.sleep.map((metric, index) => (
              <span key={metric}>
                {metric}
                <strong>{hasSleep(current) ? metrics[index] : "N/A"}</strong>
              </span>
            ))}
          </div>
        </div>
        <Button className="sleep-details" aria-haspopup="dialog" onClick={() => setDetails(true)}>
          Details <ChevronRight size={15} />
        </Button>
      </div>
      {details && (
        <SleepDetails
          now={periods[0]!.to}
          period={current}
          sleeps={sleeps}
          zone={zone}
          label={label}
          close={() => setDetails(false)}
        />
      )}
      <div className="sleep-legend">
        <span className="sleep-key">Asleep</span>
        <span className="sleep-key awake">Awake</span>
        <span className="sleep-key later">Later</span>
      </div>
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
            onPointerDown={(event) => {
              if (!event.isPrimary || event.pointerType === "mouse") return;
              cancelHold();
              hold.current = window.setTimeout(() => {
                setSelection(i);
                setDetails(true);
              }, 500);
            }}
            onPointerUp={cancelHold}
            onPointerCancel={cancelHold}
            onPointerLeave={cancelHold}
            onContextMenu={(event) => {
              if (
                event.nativeEvent instanceof PointerEvent &&
                event.nativeEvent.pointerType === "touch"
              )
                event.preventDefault();
            }}
            onClick={() => setSelection(i)}
          >
            <span className="flex items-center justify-between">
              <strong className="flex items-center gap-tight">
                {sleepPeriodLabel(p, i, zone)}
                {active && <Check size={14} aria-hidden="true" />}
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
          </Button>
        );
      })}
    </div>
  );
}

export function PeriodTrend({
  kind,
  stats,
  sleeps,
  zone,
}: {
  kind: "food" | "sleep" | "diaper";
  stats: Stats;
  sleeps: SleepView[];
  zone: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const [table, setTable] = useState(false);
  const { last24, last12 } = stats;
  const food = kind === "food";
  const sleep = kind === "sleep";
  const history = food || sleep ? stats.calendarDays : stats.periods;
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
      className={sleep ? "sleep-history" : "text-button"}
      aria-expanded={expanded}
      onClick={() => setExpanded((current) => !current)}
    >
      {expanded ? trendLabels.showLess : `Show ${history.length} days`}
      {sleep && (expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />)}
    </Button>
  );
  return (
    <section className={sleep ? "card trend sleep-trend" : "card trend"}>
      <div className="summary-title">
        <h2>{food ? trendLabels.feeding : entryContent[kind].label} trends</h2>
        {sleep ? (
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
        ) : (
          toggleHistory
        )}
      </div>
      {sleep && !table ? (
        <SleepChart periods={periods} sleeps={sleeps} zone={zone} />
      ) : (
        <>
          {kind === "diaper" && (
            <p className="text-meta text-muted">
              24-hour periods ending at {clock(last24.to)}
              {periods.some((p) => p.partial) ? " · * From birthdate" : ""}
            </p>
          )}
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
                    {p.partial ? "*" : ""}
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
                {!sleep && (
                  <tr aria-hidden="true">
                    <td colSpan={4} aria-label={food ? "Milk volume" : "Diaper count"}>
                      <div className="volume-track">
                        <span style={{ width: ((food ? p.milk : p.diapers) / peak) * 100 + "%" }} />
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            ))}
          </table>
        </>
      )}
      {food ? (
        <p className="text-meta text-muted">
          {periods.some((p) => p.partial) && "* From birthdate. "}
          Hourly averages use elapsed hours in each period. {trendLabels.lastDay} ·{" "}
          {feedTypes.breast} {last24.breast} mL · {feedTypes.formula} {last24.formula} mL
          {last24.unspecified > 0 && ` · Other milk ${last24.unspecified} mL`} · {feedTypes.nursing}{" "}
          {last24.nursing}
        </p>
      ) : sleep ? (
        <p className="text-meta text-muted">
          {periods.some((p, i) => p.partial && (table || i > 0)) && "* From birthdate. "}
          {periods.some((p) => p.estimated) && "~ includes estimated wake-ups. "}
          {last24.ongoing && "Current sleep included. "}
          {periods.some((p) => p.incomplete > 0) && "Unknown wake-ups excluded."}
        </p>
      ) : (
        <p className="text-meta text-muted">
          Last 12h · {diaperCounts(last12)}. Mixed diapers count in both.
        </p>
      )}
      {sleep && toggleHistory}
    </section>
  );
}
