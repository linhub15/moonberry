import { Button } from "@base-ui/react/button";
import { ChevronDown, ChevronUp } from "lucide-react";
import { useState } from "react";

import { duration, type SleepView } from "#/lib/events";
import type { insights } from "#/lib/insights";
import { diaperCounts, entryContent, feedTypes, trendHeaders, trendLabels } from "#/lib/labels";
import { localDate } from "#/lib/time";

type Stats = ReturnType<typeof insights>;
const day = 86400000;

function hasSleep(p: Stats["last24"]) {
  return p.sleep > 0 || p.wakes > 0 || p.ongoing;
}

function SleepStrip({ period, sleeps }: { period: Stats["last24"]; sleeps: SleepView[] }) {
  const { from, to } = period;
  return (
    <span aria-hidden="true" className="sleep-strip">
      {period.partial && (
        <span className="before-birth" style={{ width: (1 - (to - from) / day) * 100 + "%" }} />
      )}
      {sleeps.map((s) => {
        const start = Math.max(from, s.event.start);
        const end = Math.min(to, s.end ?? to);
        if (s.incomplete || end <= start) return null;
        return (
          <span
            key={s.event.id}
            style={{
              left: (1 - (to - start) / day) * 100 + "%",
              width: ((end - start) / day) * 100 + "%",
            }}
          />
        );
      })}
    </span>
  );
}

function sleepLabel(period: Stats["last24"], now: number, zone: string) {
  if (period.to === now) return period.partial ? "Since birth" : trendLabels.lastDay;
  const date = localDate(period.to, zone);
  return date.isSame(localDate(now, zone).subtract(1, "day"), "day")
    ? "Yesterday"
    : date.format("ddd, MMM D");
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
  const clock = (ms: number) => localDate(ms, zone).format("h:mm A");
  return (
    <div className="sleep-chart">
      {periods.map((p, i) => {
        const active = selected === i;
        const logged = hasSleep(p);
        const asleep = (p.estimated ? "~" : "") + duration(p.sleep);
        return (
          <Button
            key={periods[0]!.to - p.to}
            className="sleep-period"
            aria-pressed={active}
            title={
              localDate(p.from, zone).format("MMM D, h:mm A") +
              " to " +
              localDate(p.to, zone).format("MMM D, h:mm A")
            }
            onClick={() => setSelection(i)}
          >
            <span className="flex items-center justify-between">
              <strong>
                {sleepLabel(p, periods[0]!.to, zone)}
                {i > 0 && p.partial && "*"}
              </strong>
              {!logged && (
                <span className="text-muted">
                  {p.incomplete ? "Incomplete" : "No sleep logged"}
                </span>
              )}
              {active && logged && (
                <span className="sleep-legend" aria-hidden="true">
                  <span className="sleep-key">Asleep</span>
                  <span className="sleep-key awake">Awake</span>
                </span>
              )}
              {logged && !active && <strong>{asleep}</strong>}
            </span>
            {active && logged && (
              <span className="sleep-metrics">
                {trendHeaders.sleep.map((label, index) => (
                  <span key={label}>
                    {label}
                    <strong>{[asleep, duration(p.longest), p.wakes][index]}</strong>
                  </span>
                ))}
              </span>
            )}
            {logged ? <SleepStrip period={p} sleeps={sleeps} /> : <span className="sleep-empty" />}
            {active && logged && (
              <span className="sleep-axis">
                <span>{clock(p.to - day)}</span>
                <span>{clock(p.to - day / 2)}</span>
                <span>{i === 0 ? "Now" : clock(p.to)}</span>
              </span>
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
  const history = food ? stats.feedingDays : stats.periods;
  const visible = expanded ? history : history.slice(0, 2);
  const periods = food ? [last24, ...visible] : visible;
  const peak = Math.max(1, ...periods.map((p) => (food ? p.milk : p.diapers)));
  const clock = (ms: number) => localDate(ms, zone).format("h:mm A");
  function rowLabel(period: Stats["last24"], index: number) {
    if (index === 0) return kind === "diaper" ? trendLabels.now : trendLabels.lastDay;
    if (!food) return localDate(period.to, zone).format("MMM D");
    if (index === 1) return "Today";
    if (index === 2) return "Yesterday";
    return localDate(period.from, zone).format("MMM D");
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
          {!food && (
            <p className="text-meta text-muted">
              24-hour periods ending at {clock(last24.to)}
              {!sleep && periods.some((p) => p.partial) ? " · * From birthdate" : ""}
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
              <tbody key={food ? i : last24.to - p.to}>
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
