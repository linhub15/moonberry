import { Button } from "@base-ui/react/button";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useMemo, useState, type PointerEvent } from "react";

import { duration, type CareEvent, type SleepView } from "#/lib/events";
import { localDate } from "#/lib/time";
import { laneLabel, lanes, pattern, trendMarks, trendPeriods, type Lane } from "#/lib/trends";

const ranges = [1, 7, 30, 90];
const colors = {
  Sleep: "sleep",
  Awake: "activity",
  Food: "food",
  Pee: "diaper",
  Poo: "note",
  Dry: "muted",
  Weight: "weight",
};
function laneColor(row: Lane) {
  const tone = "var(--color-" + colors[row] + ")";
  return "light-dark(" + tone + ", color-mix(in srgb, " + tone + " 54%, white))";
}
type Period = ReturnType<typeof trendPeriods>[number];

function Chart({
  periods,
  rows,
  zone,

  now,
}: {
  periods: Period[];
  rows: Lane[];
  zone: string;

  now: number;
}) {
  const count = periods.length;
  const daily = count > 1;
  const [pinned, pin] = useState<number | null>(null);
  const [hover, preview] = useState<number | null>(null);
  const cursor = hover ?? pinned;
  const active = cursor !== null;
  const first = periods[0]!;
  const { from, to, items } = first;
  const index = daily ? (cursor ?? count - 1) : 0;
  const current = periods[index]!;
  const width = 100 / count;
  const position = (t: number) => (100 * (t - from)) / (to - from);
  const date = (t: number) => localDate(t, zone).format("MMM D");
  const clock = (t: number) => localDate(t, zone).format("h:mm A");
  const eventPeak = useMemo(
    () =>
      Math.max(
        1,
        ...periods.flatMap((p) => [
          p.value("Pee"),
          p.value("Poo"),
          p.value("Food"),
          p.value("Dry"),
        ]),
      ),
    [periods],
  );
  const weightPeak = Math.max(1, ...periods.map((p) => p.value("Weight")));
  const summary = useMemo(() => pattern(periods), [periods]);
  const points = useMemo(
    () =>
      Array.from(
        new Set([
          from,
          ...items.flatMap((m) => [Math.max(m.start, from), Math.min(to, m.end ?? m.start)]),
          to,
        ]),
      ).sort((a, b) => a - b),
    [items, from, to],
  );
  const time = daily ? from : Math.min(to, Math.max(from, cursor ?? to));
  const x = daily ? (index + 0.5) * width : position(time);
  const phase = items.find(
    (m) =>
      m.end !== undefined && m.start <= time && (m.end > time || (time === now && m.end === now)),
  );
  const hits = items.filter((m) => m.start === time && m.end === undefined);
  const context = phase
    ? (phase.lanes.includes("Awake") ? "Awake ~" : "Asleep ") + duration(time - phase.start)
    : "";
  const details = [
    ...hits.map((m) =>
      phase?.lanes.includes("Sleep") ? m.label.replace(/ · Asleep$/, "") : m.label,
    ),
    context,
  ]
    .filter(Boolean)
    .join(" · ");
  const ticks = daily
    ? [from, periods[Math.floor(count / 2)]!.from, periods[count - 1]!.from]
    : [from, (from + to) / 2, to];
  function locate(e: PointerEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    if (daily) return Math.min(count - 1, Math.floor(ratio * count));
    const target = from + ratio * (to - from);
    const row = rows[Math.floor(((e.clientY - rect.top) / rect.height) * rows.length)];
    const near = items.filter(
      (m) =>
        row &&
        m.lanes.includes(row) &&
        m.end === undefined &&
        (Math.abs(m.start - target) * rect.width) / (to - from) < 14,
    );
    const candidates = near.length ? near.map((m) => m.start) : points;
    const closest = candidates.reduce((best, t) =>
      Math.abs(target - t) < Math.abs(target - best) ? t : best,
    );
    return near.length || (Math.abs(closest - target) * rect.width) / (to - from) < 4
      ? closest
      : Math.round(target);
  }
  function clear() {
    pin(null);
    preview(null);
  }
  const selected = daily ? date(current.from) : clock(time);
  const comparison =
    daily &&
    index > 0 &&
    index < count - 1 &&
    rows.find((row) => current.value(row) > 0 && periods[index - 1]!.value(row) > 0);
  const difference = comparison
    ? current.value(comparison) - periods[index - 1]!.value(comparison)
    : 0;
  function caption() {
    if (!active) return summary.label;
    if (!daily) return details || "No entry at this time";
    if (!current.items.length) return "No entries this day";
    if (!comparison) {
      const insight = pattern([current]);
      return insight.label + " · " + insight.value;
    }
    const change =
      difference === 0
        ? "Same as previous day"
        : (difference > 0 ? "+" : "-") +
          laneLabel(comparison, Math.abs(difference)) +
          " vs previous day";
    return comparison + " · " + change;
  }
  return (
    <section className="card trend mt-0">
      <div className="trend-readout">
        <div>
          <div className="text-caption font-control text-muted">
            {active
              ? daily
                ? index === count - 1
                  ? "Today so far"
                  : localDate(current.from, zone).format("dddd")
                : date(time)
              : daily
                ? date(from) + " - " + date(periods[count - 1]!.from)
                : "Last 24 hours"}
          </div>
          <strong>{active ? selected : summary.value}</strong>
        </div>
        {daily && (
          <div className="flex">
            <Button
              className="grid size-touch place-items-center"
              aria-label="Previous day"
              disabled={!index}
              onClick={() => pin(index - 1)}
            >
              <ChevronLeft size={18} />
            </Button>
            <Button
              className="grid size-touch place-items-center"
              aria-label="Next day"
              disabled={index === count - 1}
              onClick={() => pin(index + 1)}
            >
              <ChevronRight size={18} />
            </Button>
          </div>
        )}
        {pinned !== null && (
          <Button
            className="grid size-touch place-items-center"
            aria-label="Clear selection"
            onClick={clear}
          >
            <X size={17} />
          </Button>
        )}
      </div>
      <p className="trend-caption">{caption()}</p>
      <div className="trend-plot">
        <div className="trend-axis">
          {ticks.map((t) => (
            <span key={t}>{daily ? date(t) : clock(t)}</span>
          ))}
        </div>
        <div className="relative">
          {rows.map((row) => {
            return (
              <div
                className="trend-lane"
                key={row}
                style={{
                  color: laneColor(row),
                  minHeight: daily ? Math.max(42, 158 / rows.length) : undefined,
                }}
              >
                <span className="lane-name">
                  {row === "Sleep" ? (
                    <>
                      <span style={{ color: laneColor("Sleep") }}>Sleep</span>
                      <span style={{ color: laneColor("Awake") }}>Awake</span>
                    </>
                  ) : (
                    row
                  )}
                </span>
                <span className="lane-track" aria-hidden="true">
                  {daily ? (
                    periods.map((p, i) => {
                      const sleep = row === "Sleep";
                      const peak = sleep
                        ? p.to - p.from
                        : row === "Weight"
                          ? weightPeak
                          : eventPeak;
                      const height = (lane: Lane) => (100 * p.value(lane)) / peak + "%";
                      if (!p.value(row) && !(sleep && p.value("Awake"))) return null;
                      return (
                        <span
                          key={p.from}
                          className={"lane-column" + (i === count - 1 ? " partial" : "")}
                          style={{
                            left: (i + 0.14) * width + "%",
                            width: width * 0.72 + "%",
                            opacity: active && i !== index ? 0.48 : 1,
                          }}
                        >
                          {sleep && p.value("Awake") > 0 && (
                            <span
                              className="lane-bar"
                              style={{ height: height("Awake"), color: laneColor("Awake") }}
                            />
                          )}
                          {p.value(row) > 0 && (
                            <span className="lane-bar" style={{ height: height(row) }} />
                          )}
                        </span>
                      );
                    })
                  ) : (
                    <>
                      {[0, 25, 50, 75, 100].map((t) => (
                        <span key={t} className="lane-grid" style={{ left: t + "%" }} />
                      ))}
                      {items
                        .filter(
                          (m) =>
                            m.lanes.includes(row) || (row === "Sleep" && m.lanes.includes("Awake")),
                        )
                        .map((m) => {
                          const left = Math.max(0, position(m.start));
                          const focused = phase === m || hits.includes(m);
                          return (
                            <span
                              key={m.id}
                              className={m.end === undefined ? "lane-point" : "lane-span"}
                              style={{
                                color: laneColor(m.lanes[0]!),
                                left: left + "%",
                                width:
                                  m.end === undefined
                                    ? undefined
                                    : Math.min(100, position(m.end)) - left + "%",
                                opacity: active && !focused ? 0.38 : 1,
                              }}
                            />
                          );
                        })}
                    </>
                  )}
                </span>
              </div>
            );
          })}
          <div
            className="trend-scrub"
            onPointerDown={(e) => {
              if (!e.isPrimary) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              preview(locate(e));
            }}
            onPointerMove={(e) => {
              if (
                e.isPrimary &&
                (e.pointerType === "mouse" || e.currentTarget.hasPointerCapture(e.pointerId))
              )
                preview(locate(e));
            }}
            onPointerUp={(e) => {
              if (!e.isPrimary) return;
              pin(locate(e));
              preview(null);
            }}
            onPointerLeave={() => preview(null)}
            onPointerCancel={() => preview(null)}
            onContextMenu={(e) => e.preventDefault()}
          >
            {active && <span className="trend-cursor" style={{ left: x + "%" }} />}
            <input
              type="range"
              aria-label={daily ? "Selected day" : "Selected time"}
              aria-valuetext={
                active ? selected + " " + (daily ? caption() : details) : "Range summary"
              }
              min={0}
              max={daily ? count - 1 : points.length - 1}
              value={daily ? index : points.findIndex((t) => t >= time)}
              onKeyDown={(e) => {
                if (e.key === "Escape") clear();
              }}
              onChange={(e) => {
                preview(null);
                pin(daily ? e.target.valueAsNumber : points[e.target.valueAsNumber]!);
              }}
            />
          </div>
        </div>
      </div>
      <div className="trend-foot">
        {daily ? "Drag to compare days · Stripes mark today" : "Hold and slide to inspect events"}
      </div>
    </section>
  );
}

export function Trends({
  live,
  sleeps,
  now,
  zone,
}: {
  live: CareEvent[];
  sleeps: SleepView[];
  now: number;
  zone: string;
}) {
  const [days, setDays] = useState(1);

  const periods = useMemo(
    () => trendPeriods(trendMarks(live, sleeps, now), now, zone, days),
    [live, sleeps, now, zone, days],
  );
  const present = (row: Lane) => periods.some((p) => p.items.some((m) => m.lanes.includes(row)));
  const rows = lanes.filter(
    (row) => row !== "Awake" && (present(row) || (row === "Sleep" && present("Awake"))),
  );
  return (
    <div className="grid min-w-0 gap-stack">
      <div className="summary-title">
        <h2>Trends</h2>
        <div className="trend-ranges" role="group" aria-label="Trend range">
          {ranges.map((n, i) => (
            <Button
              key={n}
              aria-pressed={days === n}
              onClick={() => {
                setDays(n);
              }}
            >
              {["24H", "7D", "1M", "3M"][i]}
            </Button>
          ))}
        </div>
      </div>
      {!periods.some((p) => p.items.length) ? (
        <section className="card empty">No entries in this range.</section>
      ) : (
        <Chart
          key={days}
          periods={periods}
          rows={rows}
          zone={zone}

          now={now}
        />
      )}
    </div>
  );
}
