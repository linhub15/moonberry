import { Button } from "@base-ui/react/button";
import { Input } from "@base-ui/react/input";
import { ArrowLeft, CalendarDays, Clock3 } from "lucide-react";
import moment from "moment-timezone";
import { useRef, useState, type SubmitEvent } from "react";
import { flushSync } from "react-dom";

import { birthTag } from "#/lib/age-guide";
import {
  type CareEvent,
  entryLimits,
  isMilkFeed,
  milkUnits,
  weightUnits,
  nursingSides,
} from "#/lib/events";
import { diaperTypes, editorLabels, entryContent, feedTypes } from "#/lib/labels";
import { instant, journalClock } from "#/lib/time";

import { Dropdown, Sheet, dropdownOptions } from "./controls";
import { EntryIcon } from "./entry-icon";

export function EntryEditor({
  zone: initialZone,
  birthdate,
  baby,
  event,
  saving,
  inferredEnd,
  now,
  wakeNow,
  onClose,
  onSave,
}: {
  zone: string;
  birthdate: string | null;
  baby: string;
  event: CareEvent;
  saving: boolean;
  now: number;
  wakeNow?: boolean;
  inferredEnd?: number | null;
  onClose: () => void;
  onSave: (e: CareEvent) => Promise<void>;
}) {
  const [zone] = useState(initialZone);
  const { local, time, dateInput } = journalClock(zone);
  const [draft, setDraft] = useState(event);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [startTime, setStartTime] = useState<EntryTime>(
    event.revision ? { at: event.start } : "now",
  );
  const [endTime, setEndTime] = useState<EntryTime>(
    event.end !== null
      ? { at: event.end }
      : inferredEnd != null && !wakeNow
        ? { at: inferredEnd }
        : "now",
  );
  const [ended, setEnded] = useState(wakeNow || event.end !== null);
  const entryDay = wallTime(startTime, now, zone).slice(0, 10);
  const change = <K extends keyof CareEvent>(key: K, value: CareEvent[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));
  async function submit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const savedAt = Date.now();
      const start = resolveTime(startTime, savedAt, zone);
      const end = ended ? resolveTime(endTime, savedAt, zone) : null;
      await onSave({
        ...draft,
        start,
        end,
        timezone: start === event.start ? event.timezone : zone,
        endTimezone:
          end === null
            ? undefined
            : end === event.end
              ? (event.endTimezone ?? event.timezone)
              : zone,
        tags: draft.tags
          .map((t) => t.trim())
          .filter(
            (t) =>
              t &&
              (event.kind !== "weight" ||
                t !== birthTag ||
                dateInput(start).slice(0, 10) === birthdate),
          ),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save. Try again.");
    }
    setBusy(false);
  }
  return (
    <Sheet
      close={onClose}
      footer={
        <>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <Button type="submit" form="journal-entry" className="primary" disabled={busy || saving}>
            {busy ? editorLabels.saving : saving ? editorLabels.syncing : editorLabels.save}
          </Button>
        </>
      }
      title={
        <>
          <span className={`quick-icon ${event.kind}`}>
            <EntryIcon kind={event.kind} />
          </span>
          {event.revision ? editorLabels.edit : editorLabels.log}{" "}
          {entryContent[event.kind].label.toLowerCase()}
        </>
      }
    >
      <p className="sheet-intro">
        {baby} · {zone}
      </p>
      <form id="journal-entry" className="entry-form" onSubmit={(event) => void submit(event)}>
        <TimePicker
          label={event.kind === "sleep" ? editorLabels.startSleep : editorLabels.start}
          name="start"
          value={startTime}
          change={setStartTime}
          now={now}
          zone={zone}
        />
        {event.kind === "food" && (
          <>
            <div className="choices" role="group" aria-label={editorLabels.feedingType}>
              {Object.entries(feedTypes)
                .filter(([id]) => id !== "bottle" || event.foodType === "bottle")
                .map(([id, name]) => (
                  <Button
                    type="button"
                    key={id}
                    aria-pressed={draft.foodType === id}
                    onClick={() => change("foodType", id)}
                  >
                    {name}
                  </Button>
                ))}
            </div>
            {isMilkFeed(draft.foodType) && <Measurement draft={draft} change={change} />}
            {draft.foodType === "nursing" && (
              <label>
                {editorLabels.side}
                <Dropdown
                  label={editorLabels.side}
                  value={draft.side}
                  change={(v) => change("side", v)}
                  items={[
                    { value: "", label: editorLabels.notRecorded },
                    ...dropdownOptions(nursingSides),
                  ]}
                />
              </label>
            )}
            <label className="checkbox">
              <Input
                type="checkbox"
                checked={draft.fedAsleep}
                onChange={(e) => change("fedAsleep", e.target.checked)}
              />
              {editorLabels.fedAsleep}
            </label>
          </>
        )}
        {event.kind === "height" && (
          <label>
            {entryContent.height.label} (cm)
            <Input
              type="number"
              inputMode="decimal"
              required
              min="0.1"
              step="0.1"
              value={draft.amount ?? ""}
              onChange={(e) =>
                change("amount", e.target.value === "" ? null : Number(e.target.value))
              }
            />
          </label>
        )}
        {event.kind === "weight" && (
          <>
            <Measurement draft={draft} change={change} />
            {birthdate === entryDay && (
              <label className="checkbox">
                <Input
                  type="checkbox"
                  checked={draft.tags.includes(birthTag)}
                  onChange={(e) =>
                    change(
                      "tags",
                      e.target.checked
                        ? [...draft.tags, birthTag]
                        : draft.tags.filter((t) => t !== birthTag),
                    )
                  }
                />
                {editorLabels.birthWeight}
              </label>
            )}
          </>
        )}
        {event.kind === "diaper" && (
          <div className="choices" role="group" aria-label={editorLabels.diaperType}>
            {Object.entries(diaperTypes).map(([id, name]) => (
              <Button
                type="button"
                key={id}
                aria-pressed={draft.diaperType === id}
                onClick={() => change("diaperType", id)}
              >
                {name}
              </Button>
            ))}
          </div>
        )}
        {(event.kind === "sleep" || event.kind === "food" || event.kind === "activity") && (
          <>
            <label className="checkbox">
              <Input type="checkbox" checked={ended} onChange={(e) => setEnded(e.target.checked)} />
              {event.kind === "sleep" ? editorLabels.includeWake : editorLabels.includeEnd}
            </label>
            {ended && (
              <TimePicker
                label={event.kind === "sleep" ? editorLabels.endSleep : editorLabels.end}
                name="end"
                value={endTime}
                change={setEndTime}
                now={now}
                zone={zone}
              />
            )}
            {inferredEnd && !ended && (
              <p className="estimate">
                Wake-up currently estimated at {time(inferredEnd)} from feeding. Check the box above
                to correct it.
              </p>
            )}
          </>
        )}
        <details
          open={
            event.kind === "note" ||
            event.kind === "activity" ||
            draft.foodType === "solids" ||
            !!event.notes ||
            !!event.title ||
            !!event.tags.length
          }
        >
          <summary>{editorLabels.details}</summary>
          <label>
            {event.kind === "food" && draft.foodType === "solids"
              ? editorLabels.meal
              : editorLabels.title}
            <Input
              maxLength={entryLimits.title}
              value={draft.title}
              placeholder={
                event.kind === "note" ? "What did you notice?" : "Optional short description"
              }
              onChange={(e) => change("title", e.target.value)}
            />
          </label>
          <label>
            {editorLabels.notes}
            <textarea
              rows={3}
              maxLength={entryLimits.notes}
              value={draft.notes}
              placeholder="Anything you'd like to remember…"
              onChange={(e) => change("notes", e.target.value)}
            />
          </label>
          <label>
            {editorLabels.tags}
            <Input
              list="tag-list"
              value={draft.tags.join(", ")}
              placeholder="fussy, spit-up, tummy-time"
              onChange={(e) =>
                change(
                  "tags",
                  e.target.value.split(",").map((t) => t.trimStart()),
                )
              }
            />
            <small>Separate tags with commas.</small>
          </label>
        </details>
        {event.revision > 0 && (
          <details>
            <summary>{editorLabels.history}</summary>
            <p className="text-meta text-muted">
              Originally logged by {event.author} at{" "}
              {local(event.createdAt).format("MMM D, YYYY h:mm A")}. Last edited by {event.editedBy}
              {event.source === "mcp" ? " via a connected app" : ""} at{" "}
              {local(event.updatedAt).format("MMM D, YYYY h:mm A")}.
            </p>
          </details>
        )}
        {event.revision > 0 && (
          <Button
            className="delete-button"
            type="button"
            disabled={busy || saving}
            onClick={() => {
              if (
                !window.confirm(
                  "Delete this entry? Related estimated wake-ups will be recalculated.",
                )
              )
                return;
              setBusy(true);
              void onSave({ ...draft, deleted: true })
                .catch((err: unknown) =>
                  setError(err instanceof Error ? err.message : "Could not delete"),
                )
                .finally(() => setBusy(false));
            }}
          >
            {editorLabels.delete}
          </Button>
        )}
      </form>
    </Sheet>
  );
}

function Measurement({
  draft,
  change,
}: {
  draft: CareEvent;
  change: <K extends keyof CareEvent>(key: K, value: CareEvent[K]) => void;
}) {
  const weight = draft.kind === "weight";
  return (
    <div className="grid grid-cols-2 gap-stack">
      <label>
        {weight ? entryContent.weight.label : editorLabels.milkAmount}
        <Input
          type="number"
          inputMode={draft.unit === "g" ? "numeric" : "decimal"}
          required={weight || draft.foodType !== "bottle"}
          min="0"
          step={draft.unit === "g" ? 1 : weight ? 0.001 : 0.1}
          value={draft.amount ?? ""}
          onChange={(e) => change("amount", e.target.value === "" ? null : Number(e.target.value))}
        />
      </label>
      <label>
        {editorLabels.unit}
        <Dropdown
          label={editorLabels.unit}
          value={draft.unit}
          change={(v) => change("unit", v)}
          items={dropdownOptions(weight ? weightUnits : milkUnits)}
        />
      </label>
    </div>
  );
}

type EntryTime = "now" | { at: number; minutes?: number; custom?: string };

function wallTime(value: EntryTime, now: number, zone: string) {
  const { dateInput } = journalClock(zone);
  return value === "now" ? dateInput(now) : (value.custom ?? dateInput(value.at));
}

function resolveTime(value: EntryTime, now: number, zone: string) {
  if (value === "now") return now;
  if (value.custom === undefined || value.custom === journalClock(zone).dateInput(value.at))
    return value.at;
  return instant(value.custom, zone);
}

function showField(field: HTMLInputElement | null) {
  if (!field) return;
  try {
    if (field.showPicker) field.showPicker();
    else field.focus();
  } catch {
    field.focus();
  }
}

function TimePicker({
  label,
  name,
  value,
  change,
  now,
  zone,
}: {
  label: string;
  name: "start" | "end";
  value: EntryTime;
  change: (value: EntryTime) => void;
  now: number;
  zone: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const customButton = useRef<HTMLButtonElement>(null);
  const [mode, setMode] = useState<"presets" | "time" | "date">("presets");
  const wall = wallTime(value, now, zone);
  const [day, clock] = wall.split("T");
  const date = moment.utc(wall);
  const today = journalClock(zone).local(now);
  const dateLabel =
    day === today.format("YYYY-MM-DD")
      ? "Today"
      : date.format(date.year() === today.year() ? "MMM D" : "MMM D, YYYY");
  const timeLabel = date.format("h:mm A");
  const editingTime = mode === "time";
  function openField(next: "date" | "time") {
    flushSync(() => setMode(next));
    showField(input.current);
  }
  return (
    <div role="group" aria-label={label} className="grid gap-inline text-detail font-control">
      <div className="flex items-center justify-between gap-inline">
        <span>{label}</span>
        {mode === "presets" && (
          <span className="text-right font-body">
            {dateLabel}, {timeLabel}
          </span>
        )}
      </div>
      {mode === "presets" ? (
        <div className="choices grid-cols-5">
          {[0, 5, 10, 15].map((minutes) => (
            <Button
              key={minutes}
              type="button"
              className="px-0"
              aria-label={minutes ? `${minutes} minutes ago` : "Now"}
              aria-pressed={value === "now" ? minutes === 0 : value.minutes === minutes}
              onClick={() =>
                change(minutes ? { at: Date.now() - minutes * 60000, minutes } : "now")
              }
            >
              {minutes ? `-${minutes}m` : "Now"}
            </Button>
          ))}
          <Button
            ref={customButton}
            type="button"
            aria-label="Custom time"
            aria-pressed={value !== "now" && value.custom !== undefined}
            onClick={() => openField("time")}
          >
            <Clock3 className="mx-auto" size={18} />
          </Button>
        </div>
      ) : (
        <div className="flex items-center gap-inline">
          <Button
            type="button"
            aria-label="Back to presets"
            className="grid size-touch shrink-0 place-items-center rounded-control bg-accent-soft text-accent"
            onClick={() => {
              flushSync(() => setMode("presets"));
              customButton.current?.focus();
            }}
          >
            <ArrowLeft size={18} />
          </Button>
          <Input
            key={mode}
            ref={input}
            type={mode}
            aria-label={editingTime ? label : "Change date"}
            name={editingTime ? name : name + "-date"}
            className="h-11.5 flex-1 px-inline"
            required
            defaultValue={editingTime ? clock : day}
            onChange={(e) => {
              const next = e.target.value;
              if (next)
                change({
                  at: value === "now" ? now : value.at,
                  custom: editingTime ? day + "T" + next : next + "T" + clock,
                });
            }}
          />
          <Button
            type="button"
            className="flex min-h-touch items-center justify-center gap-1 rounded-control px-1 text-accent"
            aria-label={editingTime ? `Change date, ${dateLabel}` : `Change time, ${timeLabel}`}
            onClick={() => openField(editingTime ? "date" : "time")}
          >
            {editingTime ? <CalendarDays size={16} /> : <Clock3 size={16} />}
            {editingTime ? dateLabel : timeLabel}
          </Button>
        </div>
      )}
    </div>
  );
}
