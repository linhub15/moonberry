import { Button } from "@base-ui/react/button";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useMemo, useState, type PointerEvent } from "react";

import { duration, type CareEvent, type SleepView } from "#/lib/events";
import { snapshotWindows } from "#/lib/labels";
import { localDate } from "#/lib/time";
import {
  chartPeriods,
  milkSeries,
  pattern,
  trendMarks,
  trendPeriods,
  measurementSeries,
  type Lane,
} from "#/lib/trends";

import { TimeframeSelector } from "./timeframe-selector";

const ranges = [
  ...snapshotWindows,
  { days: 90, label: "3M", description: "Last 90 days" },
] as const;
const colors = {
  Sleep: "sleep",
  Awake: "activity",
  Food: "food",
  Pee: "diaper",
  Poo: "note",
  Dry: "muted",
  Weight: "weight",
  Height: "height",
};
function laneColor(row: Lane) {
  const tone = "var(--color-" + colors[row] + ")";
  return "light-dark(" + tone + ", color-mix(in srgb, " + tone + " 54%, white))";
}
type Period = ReturnType<typeof trendPeriods>[number];
const dotLanes = ["Food", "Pee", "Poo", "Dry"] as const;
const mlLabel = (n: number) => Math.round(n) + " mL";

function MeasurementOverlay({
  lane,
  shared,
  series,
  cursor,
}: {
  lane: "Weight" | "Height";
  shared: boolean;
  series: ReturnType<typeof measurementSeries>;
  cursor: number | null;
}) {
  const { points, line, projection } = series;
  const values = line.map((p) => p.value);
  if (projection) values.push(projection.value);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const span = Math.max(high - low, high * 0.1);
  const center = shared ? (lane === "Height" ? 75 : 49) : 55;
  const y = (value: number) => center - ((shared ? 20 : 56) * (value - (low + high) / 2)) / span;
  return (
    <div className="measurement-line" data-measurement={lane} style={{ color: laneColor(lane) }}>
      {(line.length > 1 || projection) && (
        <svg viewBox="0 0 100 100" preserveAspectRatio="none">
          {projection && (
            <line
              x1={projection.x}
              x2="100"
              y1={y(projection.value)}
              y2={y(projection.value)}
              stroke="currentColor"
              strokeWidth="1.5"
              strokeDasharray="1 4"
              strokeLinecap="round"
              strokeOpacity="0.5"
              vectorEffect="non-scaling-stroke"
            />
          )}
          {line.length > 1 && (
            <polyline
              points={line.map((p) => p.x + "," + y(p.value)).join(" ")}
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeDasharray={lane === "Height" ? "2 3" : "5 4"}
              strokeOpacity="0.65"
              vectorEffect="non-scaling-stroke"
            />
          )}
        </svg>
      )}
      {points.map((p) => (
        <span
          key={p.id}
          className="measurement-point"
          data-selected={cursor === p.time}
          style={{ left: p.x + "%", top: y(p.value) + "%" }}
        />
      ))}
    </div>
  );
}

function CombinedPlot({
  measurements,
  grouped,
  periods,
  days,
  cursor,
}: {
  grouped: boolean;
  measurements: { lane: "Weight" | "Height"; series: ReturnType<typeof measurementSeries> }[];
  periods: ReturnType<typeof chartPeriods>;
  days: Period[];
  cursor: number | null;
}) {
  const day = days.length === 1;
  const series = useMemo(() => milkSeries(periods), [periods]);
  const measured = series.filter((p) => p.ml !== null);
  const labels = new Set<string>();
  let lastLabel = Infinity;
  for (const p of measured.slice().reverse()) {
    if (lastLabel - p.x >= 12) {
      labels.add(p.id);
      lastLabel = p.x;
    }
  }
  const peak = Math.max(1, ...measured.map((p) => p.ml!));
  const y = (n: number) => 88 - (68 * n) / peak;
  const hasSleep = days.some((p) => p.value("Sleep") || p.value("Awake"));
  if (!hasSleep && !measured.length && !measurements.length) return null;
  const segments = days.flatMap((p, i) =>
    p.items.flatMap((m) => {
      if (m.end === undefined) return [];
      const span = p.to - p.from;
      const start = Math.max(p.from, m.start);
      return [
        {
          key: m.id + "-" + p.from,
          awake: m.lanes.includes("Awake"),
          left: (100 * (i + (start - p.from) / span)) / days.length,
          width: (100 * (Math.min(m.end, p.to) - start)) / span / days.length,
        },
      ];
    }),
  );
  return (
    <div className="trend-lane">
      <div className="lane-name">
        {hasSleep && (
          <>
            <span className="sleep-key">Sleep</span>
            <span className="sleep-key awake">Awake</span>
          </>
        )}
        {!!measured.length && (
          <span className="milk-key" style={{ color: laneColor("Food") }}>
            {day ? "Milk · mL" : grouped ? "Avg mL/session" : "Avg mL/feed"}
          </span>
        )}
        {!!measurements.length && (
          <span className="flex items-center gap-stack">
            {measurements.map(({ lane }) => (
              <span
                key={lane}
                className="measurement-key"
                data-measurement={lane}
                style={{ color: laneColor(lane) }}
              >
                {lane} · {lane === "Height" ? "cm" : "kg"}
              </span>
            ))}
          </span>
        )}
      </div>
      <div className="lane-track milk-plot" aria-hidden="true">
        <div className="sleep-bands">
          {segments.map((s) => (
            <span
              key={s.key}
              className={s.awake ? "awake" : ""}
              style={{ left: s.left + "%", width: s.width + "%" }}
            />
          ))}
        </div>
        {measurements.map(({ lane, series }) => (
          <MeasurementOverlay
            key={lane}
            lane={lane}
            series={series}
            shared={measurements.length > 1}
            cursor={cursor}
          />
        ))}
        {!!measured.length && (
          <div className="milk-line" style={{ color: laneColor("Food") }}>
            <svg viewBox="0 0 100 100" preserveAspectRatio="none">
              <path
                d={series
                  .map((p, i) =>
                    p.ml === null
                      ? ""
                      : (series[i - 1]?.ml == null ? "M" : "L") + p.x + " " + y(p.ml),
                  )
                  .join(" ")}
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
            {measured.map((p) => {
              const focused = cursor === p.time;
              const show = cursor === null && labels.has(p.id);
              return (
                <span
                  className="milk-point"
                  key={p.id}
                  data-selected={focused}
                  style={{ left: p.x + "%", top: y(p.ml!) + "%" }}
                >
                  {(focused || show) && (
                    <span
                      className="milk-value"
                      style={{
                        transform:
                          p.x < 5 ? "translateX(-15%)" : p.x > 95 ? "translateX(-85%)" : undefined,
                      }}
                    >
                      {Math.round(p.ml!)}
                    </span>
                  )}
                </span>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function Chart({
  days,
  zone,
  now,
  grouped,
}: {
  grouped: boolean;
  days: Period[];
  zone: string;
  now: number;
}) {
  const periods = useMemo(() => chartPeriods(days), [days]);
  const measurements = useMemo(
    () =>
      (["Weight", "Height"] as const)
        .map((lane) => ({
          lane,
          series: measurementSeries(periods, lane),
        }))
        .filter(({ series }) => series.points.length || series.projection),
    [periods],
  );
  const count = periods.length;
  const daily = count > 1;
  const size = days.length / count;
  const rows = useMemo(
    () =>
      dotLanes.filter((row) =>
        periods.some((p) => p.items.some((m) => m.lanes.includes(row) && m.milk === undefined)),
      ),
    [periods],
  );
  const [pinned, pin] = useState<number | null>(null);
  const [hover, preview] = useState<number | null>(null);
  const cursor = hover ?? pinned;
  const active = cursor !== null;
  const first = periods[0]!;
  const { from, to, items } = first;
  const index = daily ? Math.min(count - 1, Math.floor(cursor ?? count - 1)) : 0;
  const current = periods[index]!;
  const width = 100 / count;
  const position = (t: number) => (100 * (t - from)) / (to - from);
  const date = (t: number) => localDate(t, zone).format("MMM D");
  const clock = (t: number) => localDate(t, zone).format("h:mm A");
  const summary = useMemo(() => pattern(days, grouped), [days, grouped]);
  const hasMilk = periods.some((p) => p.milk !== null);
  const hasDiapers = rows.some((row) => row === "Pee" || row === "Poo" || row === "Dry");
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
  const x = daily
    ? (cursor ?? index + 0.5) * width
    : position(Math.min(to, Math.max(from, cursor ?? to)));
  const dayPosition = (x * days.length) / 100;
  const dayIndex = Math.min(days.length - 1, Math.floor(dayPosition));
  const day = days[dayIndex]!;
  const time = daily
    ? Math.min(day.to - 1, day.from + (dayPosition - dayIndex) * (day.to - day.from))
    : Math.min(to, Math.max(from, cursor ?? to));
  const phase = items.find(
    (m) =>
      m.end !== undefined && m.start <= time && (m.end > time || (time === now && m.end === now)),
  );
  const nearby = !daily
    ? points.reduce((best, t) => (Math.abs(t - time) < Math.abs(best - time) ? t : best))
    : time;
  const eventTime = Math.abs(nearby - time) <= 10 * 60000 ? nearby : time;
  const hits = items.filter((m) => m.start === eventTime && m.end === undefined);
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
    ? [from, days[Math.floor(days.length / 2)]!.from, days[days.length - 1]!.from]
    : [from, (from + to) / 2, to];
  function locate(e: PointerEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    return daily ? ratio * count : Math.round(from + ratio * (to - from));
  }
  function clear() {
    pin(null);
    preview(null);
  }
  const endDate = localDate(current.to - 1, zone);
  const selected = daily
    ? date(current.from) +
      (size > 1
        ? " - " +
          endDate.format(endDate.isSame(localDate(current.from, zone), "month") ? "D" : "MMM D")
        : "")
    : clock(time);
  function caption() {
    if (!active) return summary.label;
    const notes = [];
    for (const { lane, series } of measurements) {
      const projected = series.projection;
      if (projected && (daily ? index : time) > projected.time) {
        const value = lane === "Weight" ? projected.value / 1000 + " kg" : projected.value + " cm";
        notes.push(value + " (projected)");
      }
    }
    if (!daily) return [details, ...notes].filter(Boolean).join(" · ") || "No entry at this time";
    if (!current.items.length) return notes.join(" · ") || "No entries in this period";
    if (current.milk !== null)
      notes.push(mlLabel(current.milk) + (grouped ? " per feed session" : " per feed"));
    if (current.value("Sleep")) notes.push(duration(current.value("Sleep")) + " asleep");
    if (current.value("Weight")) notes.push(current.value("Weight") / 1000 + " kg");
    if (current.value("Height")) notes.push(current.value("Height") + " cm");
    for (const row of rows) {
      const n = current.items.filter((m) => m.lanes.includes(row) && m.milk === undefined).length;
      if (n) notes.push(n + " " + (row === "Food" ? "other feeds" : row.toLowerCase()));
    }
    return notes.join(" · ") || "Estimated awake time";
  }
  return (
    <section className="card trend mt-0">
      <div className="trend-readout">
        <div>
          {daily && (
            <div className="text-caption font-control text-muted">
              {!active
                ? date(from) + " - " + date(days[days.length - 1]!.from)
                : index === count - 1
                  ? size === 1
                    ? "Today so far"
                    : "Through today"
                  : size > 1
                    ? size + " days"
                    : localDate(current.from, zone).format("dddd")}
            </div>
          )}
          <div className="flex items-baseline gap-inline">
            <strong>{active ? selected : summary.value}</strong>
            {!daily && active && <span className="text-caption text-muted">{date(time)}</span>}
          </div>
        </div>
        {daily && (
          <div className="flex">
            <Button
              className="grid size-touch place-items-center"
              aria-label={size === 1 ? "Previous day" : "Previous period"}
              disabled={!index}
              onClick={() => pin(index - 0.5)}
            >
              <ChevronLeft size={18} />
            </Button>
            <Button
              className="grid size-touch place-items-center"
              aria-label={size === 1 ? "Next day" : "Next period"}
              disabled={index === count - 1}
              onClick={() => pin(index + 1.5)}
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
        <div className="trend-axis" style={{ visibility: active ? "hidden" : "visible" }}>
          {ticks.map((t) => (
            <span key={t}>{daily ? date(t) : clock(t)}</span>
          ))}
        </div>
        <div className="relative">
          <CombinedPlot
            measurements={measurements}
            grouped={grouped}
            periods={periods}
            days={days}
            cursor={active ? (daily ? index : eventTime) : null}
          />
          {rows.map((row) => (
            <div className="trend-lane" key={row} data-lane={row} style={{ color: laneColor(row) }}>
              <div className="lane-name">{row === "Food" ? "Other food" : row}</div>
              <div className="lane-track" aria-hidden="true">
                {periods.map((p, i) => {
                  const events = p.items.filter(
                    (m) => m.lanes.includes(row) && m.milk === undefined,
                  );
                  if (daily) {
                    if (!events.length) return null;
                    const diameter = Math.min(14, 4 + Math.sqrt(events.length / size) * 3);
                    return (
                      <span
                        key={p.from}
                        className="lane-point"
                        style={{
                          left: (i + 0.5) * width + "%",
                          width: diameter,
                          height: diameter,
                          opacity: active && i !== index ? 0.45 : 1,
                        }}
                      />
                    );
                  }
                  return events.map((m) => (
                    <span
                      key={m.id}
                      className="lane-point"
                      style={{
                        left: position(m.start) + "%",
                        opacity: active && !hits.includes(m) ? 0.45 : 1,
                      }}
                    />
                  ));
                })}
              </div>
            </div>
          ))}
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
            {active && (
              <>
                <span className="trend-cursor" style={{ left: x + "%" }} />
                <span
                  className="cursor-time"
                  style={{
                    left:
                      size > 1
                        ? `clamp(68px, ${x}%, 100% - 68px)`
                        : `clamp(36px, ${x}%, 100% - 36px)`,
                  }}
                >
                  {size > 1 && date(time) + " · "}
                  {clock(time)}
                </span>
              </>
            )}
            <input
              type="range"
              aria-label={size > 1 ? "Selected period" : daily ? "Selected day" : "Selected time"}
              aria-valuetext={active ? selected + " " + caption() : "Range summary"}
              min={0}
              max={daily ? count - 1 : points.length - 1}
              value={daily ? index : points.findIndex((t) => t >= time)}
              onKeyDown={(e) => {
                if (e.key === "Escape") clear();
              }}
              onChange={(e) => {
                preview(null);
                pin(daily ? e.target.valueAsNumber + 0.5 : points[e.target.valueAsNumber]!);
              }}
            />
          </div>
        </div>
      </div>
      <div className="trend-foot">
        {daily
          ? [
              hasMilk
                ? (size === 1 ? "Daily" : size + "-day") + " milk averages"
                : "Drag to compare",
              hasDiapers ? "Larger dots mean more changes" : null,
            ]
              .filter(Boolean)
              .join(" · ")
          : "Hold and slide to inspect events"}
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
  const [grouped, setGrouped] = useState(true);
  const [days, setDays] = useState(1);

  const periods = useMemo(
    () => trendPeriods(trendMarks(live, sleeps, now, grouped), now, zone, days),
    [live, sleeps, now, zone, days, grouped],
  );
  return (
    <div className="grid min-w-0 gap-tight">
      <div className="justify-self-end">
        <TimeframeSelector
          label="Trend range"
          options={ranges}
          days={days}
          onChange={(option) => setDays(option.days)}
        />
      </div>
      <div
        role="group"
        aria-label="Milk trends"
        className="flex text-detail font-control text-muted"
      >
        {["Feed sessions", "Individual feeds"].map((label, i) => (
          <Button
            key={label}
            className="min-h-touch flex-1 rounded-pill aria-pressed:bg-accent-soft aria-pressed:text-accent"
            aria-pressed={grouped === (i === 0)}
            onClick={() => setGrouped(i === 0)}
          >
            {label}
          </Button>
        ))}
      </div>
      {!periods.some((p) => p.items.length || p.previous.size) ? (
        <section className="card empty">No entries in this range.</section>
      ) : (
        <Chart
          grouped={grouped}
          key={days + String(grouped)}
          days={periods}
          zone={zone}
          now={now}
        />
      )}
    </div>
  );
}
