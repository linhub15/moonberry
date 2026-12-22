import { Button } from "@base-ui/react/button";
import { Sun } from "lucide-react";
import type { ReactNode } from "react";

import type { useJournalHistory } from "#/hooks/use-journal-history";
import { type SleepView, duration, weightGrams, type Kind } from "#/lib/events";
import type { insights, Timeframe } from "#/lib/insights";
import { snapshotWindows, homeLabels, diaperCounts, entryContent } from "#/lib/labels";
import { journalClock } from "#/lib/time";

import { EntryIcon } from "./entry-icon";
import { TimeframeSelector } from "./timeframe-selector";

function lastLogged(ms: number) {
  return ms < 60000 ? "Just now" : `${duration(ms)} ago`;
}

function wakeDetail(sleep: SleepView | undefined, now: number, asleepSince?: number) {
  if (!sleep) return "No wake-up yet";
  if (sleep.end === null) return "Wake-up time unknown";
  const elapsed = now - sleep.end;
  const woke = elapsed < 60000 ? "Just woke up" : `Woke ${duration(elapsed)} ago`;
  const estimate = sleep.estimated ? " (estimated)" : "";
  if (asleepSince === undefined || asleepSince < sleep.end) return woke + estimate;
  const awake = asleepSince - sleep.end;
  return `${woke}${estimate} · Awake for ${awake < 60000 ? "<1m" : duration(awake)}`;
}

function Snapshot({
  kind,
  open,
  detail,
  children,
}: {
  kind: Kind;
  open: (kind: Kind) => void;
  detail: string;
  children: ReactNode;
}) {
  return (
    <Button
      className={`card snapshot ${kind} grid w-full grid-cols-entry items-center gap-stack text-left phone:gap-inline phone:rounded-panel phone:px-3.25 phone:py-gutter narrow:gap-compact narrow:px-2.5 narrow:py-3.25 short:py-2.75 compact:py-2.25`}
      onClick={() => open(kind)}
    >
      <span className="quick-icon narrow:size-8">
        <EntryIcon kind={kind} />
      </span>
      <span className="grid gap-tight">
        <strong className="text-subheading font-label phone:text-mobile-label narrow:text-detail">
          {entryContent[kind].label}
        </strong>
        <small className="text-balance">{detail}</small>
      </span>
      <span
        data-testid="metric"
        className="grid gap-tight text-right text-subheading font-emphasis tracking-label phone:text-mobile-metric narrow:text-detail"
      >
        {children}
      </span>
    </Button>
  );
}

export function Dashboard({
  history,
  stats,
  now,
  zone,
  timeframe,
  setTimeframe,
  openTimeline,
  syncing,
  onSleep,
  children,
}: {
  history: ReturnType<typeof useJournalHistory>;
  stats: ReturnType<typeof insights>;
  now: number;
  zone: string;
  timeframe: Timeframe;
  setTimeframe: (value: Timeframe) => void;
  openTimeline: (kind: Kind) => void;
  syncing: boolean;
  onSleep: (() => void) | undefined;
  children: ReactNode;
}) {
  const { active, latestSleep, lastFood, lastDiaper, lastHeight, lastWeight, priorWeight } =
    history;
  const { local, time } = journalClock(zone);
  const { snapshot } = stats;
  const latestWake = latestSleep?.end ?? null;
  const gain =
    lastWeight && priorWeight ? weightGrams(lastWeight) - weightGrams(priorWeight) : null;
  return (
    <div className="today-tools">
      <section className="sleep-banner rounded-sheet p-section text-on-action phone:p-4.5 short:px-gutter short:py-stack">
        <div className="max-w-[59%] phone:max-w-3/5">
          <h2 className="mb-1.25 text-hero phone:text-heading">
            {active
              ? now - active.event.start < 60000
                ? "Just fell asleep"
                : `Asleep for ${duration(now - active.event.start)}`
              : latestSleep?.incomplete
                ? "Wake-up time unknown"
                : latestWake !== null
                  ? now - latestWake < 60000
                    ? "Just woke up"
                    : `Awake for ${duration(now - latestWake)}`
                  : "No sleep logged"}
          </h2>
          <p className="text-meta font-body text-banner-copy">
            {active
              ? `Since ${time(active.event.start)}`
              : latestSleep?.incomplete
                ? "Open sleep history to add a wake-up time."
                : latestWake !== null
                  ? `Woke at ${time(latestWake)}${latestSleep?.estimated ? " · estimated from feeding" : ""}`
                  : "Start a timer for the next nap."}
          </p>
        </div>
        {onSleep && (
          <Button
            className="mt-gutter flex min-h-touch items-center gap-inline rounded-pill bg-white px-4.5 text-detail font-control text-banner-action phone:mt-stack short:mt-inline"
            disabled={syncing}
            onClick={onSleep}
          >
            {active ? homeLabels.wokeUp : homeLabels.fellAsleep}
            {active ? <Sun size={17} /> : <EntryIcon kind="sleep" size={17} />}
          </Button>
        )}
      </section>
      <div className="mt-tight flex min-h-touch items-center justify-between pl-tight text-meta font-control text-muted">
        <h2 className="text-meta font-control">
          {snapshot.partial ? homeLabels.sinceBirth : timeframe.description}
        </h2>
        <TimeframeSelector
          label={homeLabels.timeframe}
          options={snapshotWindows}
          days={timeframe.days}
          onChange={setTimeframe}
        />
      </div>
      <div className="grid gap-stack phone:gap-inline">
        <Snapshot
          kind="sleep"
          open={openTimeline}
          detail={wakeDetail(
            active ? history.sleeps.at(-2) : latestSleep,
            now,
            active?.event.start,
          )}
        >
          <span>{duration(snapshot.sleep)}</span>
          {snapshot.longest > 0 && <small>Longest {duration(snapshot.longest)}</small>}
        </Snapshot>
        <Snapshot
          kind="food"
          open={openTimeline}
          detail={lastFood ? lastLogged(now - lastFood.start) : homeLabels.noneLogged}
        >
          <span>{snapshot.milkPerHour === null ? homeLabels.noVolume : snapshot.milk + " mL"}</span>
          <small>
            {snapshot.feeds} {snapshot.feeds === 1 ? "feed" : "feeds"}
            {!snapshot.partial &&
              snapshot.milkPerHour !== null &&
              " · " + snapshot.milkPerHour.toFixed(1) + " mL/h"}
          </small>
        </Snapshot>
        <Snapshot
          kind="diaper"
          open={openTimeline}
          detail={lastDiaper ? lastLogged(now - lastDiaper.start) : homeLabels.noneLogged}
        >
          <span>{diaperCounts(snapshot)}</span>
          {snapshot.averageDiaperInterval !== null && (
            <small>Avg {duration(snapshot.averageDiaperInterval)} apart</small>
          )}
        </Snapshot>
      </div>
      {(lastWeight || lastHeight) && (
        <>
          <h2 className="flex min-h-touch items-center px-tight text-meta font-control text-muted">
            {lastWeight && lastHeight ? homeLabels.measurements : homeLabels.measurement}
          </h2>
          <div className="grid gap-stack phone:gap-inline">
            {lastWeight && (
              <Snapshot
                kind="weight"
                open={openTimeline}
                detail={local(lastWeight.start).format("MMM D")}
              >
                {weightGrams(lastWeight) / 1000} kg
                {gain !== null && priorWeight && (
                  <small>
                    {gain > 0 ? "+" : ""}
                    {gain} g since {local(priorWeight.start).format("MMM D")}
                  </small>
                )}
              </Snapshot>
            )}
            {lastHeight && (
              <Snapshot
                kind="height"
                open={openTimeline}
                detail={local(lastHeight.start).format("MMM D")}
              >
                {lastHeight.amount} cm
              </Snapshot>
            )}
          </div>
        </>
      )}
      {children}
    </div>
  );
}
