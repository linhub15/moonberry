import { Button } from "@base-ui/react/button";
import { useState } from "react";

import { duration, type SleepView } from "#/lib/events";
import type { insights } from "#/lib/insights";
import { diaperCounts, entryContent, feedTypes, trendHeaders, trendLabels } from "#/lib/labels";
import { localDate } from "#/lib/time";

type Stats = ReturnType<typeof insights>;
const day = 86400000;

function SleepStrip({ period, sleeps }: { period: Stats["last24"]; sleeps: SleepView[] }) {
  const { from, to } = period;
  return (
    <div aria-hidden="true" className="sleep-strip">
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
  const { last24, last12 } = stats;
  const periods = expanded ? stats.periods : stats.periods.slice(0, 2);
  const food = kind === "food";
  const sleep = kind === "sleep";
  const peak = Math.max(1, ...periods.map((p) => (food ? p.milk : p.diapers)));
  const clock = (ms: number) => localDate(ms, zone).format("h:mm A");
  return (
    <section className="trend">
      <div className="summary-title">
        <h2>{food ? trendLabels.feeding : entryContent[kind].label} trends</h2>
        {stats.periods.length > 2 && (
          <Button
            className="text-button"
            aria-expanded={expanded}
            onClick={() => setExpanded((current) => !current)}
          >
            {expanded ? trendLabels.showLess : `Show ${stats.periods.length} days`}
          </Button>
        )}
      </div>
      <p className="small">
        24-hour periods ending at {clock(last24.to)}
        {periods.some((p) => p.partial) ? " · * From birthdate" : ""}
      </p>
      <table>
        <thead>
          <tr>
            <th scope="col">{trendLabels.ending}</th>
            {trendHeaders[kind].map((h) => (
              <th scope="col" key={h}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        {periods.map((p, i) => (
          <tbody key={last24.to - p.to}>
            <tr>
              <th scope="row">
                {i === 0 ? trendLabels.now : localDate(p.to, zone).format("MMM D")}
                {p.partial ? "*" : ""}
              </th>
              {food ? (
                <>
                  <td>{p.feeds}</td>
                  <td>{p.milkPerHour === null ? "N/A" : p.milk + " mL"}</td>
                  <td>{p.milkPerHour === null ? "N/A" : p.milkPerHour.toFixed(1)}</td>
                </>
              ) : sleep ? (
                <>
                  <td>
                    {duration(p.sleep)}
                    {p.estimated ? "~" : ""}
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
            <tr aria-hidden="true">
              <td colSpan={4}>
                {sleep ? (
                  <SleepStrip period={p} sleeps={sleeps} />
                ) : (
                  <div className="volume-track">
                    <span style={{ width: ((food ? p.milk : p.diapers) / peak) * 100 + "%" }} />
                  </div>
                )}
              </td>
            </tr>
          </tbody>
        ))}
      </table>
      {food ? (
        <p className="small">
          Hourly average is measured milk divided by 24. {trendLabels.lastDay} · {feedTypes.breast}{" "}
          {last24.breast} mL · {feedTypes.formula} {last24.formula} mL
          {last24.unspecified > 0 && ` · Other milk ${last24.unspecified} mL`} · {feedTypes.nursing}{" "}
          {last24.nursing}
        </p>
      ) : sleep ? (
        <p className="small">
          Bars show sleep from {clock(last24.to - day)} to {clock(last24.to)} the next day.{" "}
          {periods.some((p) => p.estimated) && "~ includes estimated wake-ups. "}
          {last24.ongoing && "Current sleep included. "}
          {periods.some((p) => p.incomplete > 0) && "Unknown wake-ups excluded."}
        </p>
      ) : (
        <p className="small">Last 12h · {diaperCounts(last12)}. Mixed diapers count in both.</p>
      )}
    </section>
  );
}
