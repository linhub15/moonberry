import { Button } from "@base-ui/react/button";
import { Input } from "@base-ui/react/input";
import { useState, type SubmitEvent } from "react";

import { birthTag } from "#/lib/age-guide";
import {
  type CareEvent,
  entryLimits,
  isMilkFeed,
  milkUnits,
  weightUnits,
  nursingSides,
} from "#/lib/events";
import { formText } from "#/lib/form-text";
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
  onClose,
  onSave,
}: {
  zone: string;
  birthdate: string | null;
  baby: string;
  event: CareEvent;
  saving: boolean;
  inferredEnd?: number | null;
  onClose: () => void;
  onSave: (e: CareEvent) => Promise<void>;
}) {
  const [zone] = useState(initialZone);
  const { local, time, dateInput } = journalClock(zone);
  const [draft, setDraft] = useState(event);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [entryDay, setEntryDay] = useState(() => dateInput(event.start).slice(0, 10));
  const [ended, setEnded] = useState(event.end !== null);
  const change = <K extends keyof CareEvent>(key: K, value: CareEvent[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));
  async function submit(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const fields = new FormData(e.currentTarget);
      const enteredStart = formText(fields.get("start"));
      const enteredEnd = formText(fields.get("end"));
      const start =
        enteredStart === dateInput(draft.start) ? draft.start : instant(enteredStart, zone);
      const end = ended
        ? draft.end !== null && enteredEnd === dateInput(draft.end)
          ? draft.end
          : instant(enteredEnd, zone)
        : null;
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
                enteredStart.slice(0, 10) === birthdate),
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
        <label>
          {event.kind === "sleep" ? editorLabels.startSleep : editorLabels.start}
          <Input
            type="datetime-local"
            name="start"
            onChange={(e) => setEntryDay(e.target.value.slice(0, 10))}
            required
            defaultValue={dateInput(draft.start)}
          />
        </label>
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
              <Input
                type="checkbox"
                checked={ended}
                onChange={(e) => {
                  setEnded(e.target.checked);
                  if (e.target.checked && draft.end === null)
                    change("end", Math.max(draft.start, inferredEnd ?? Date.now()));
                }}
              />
              {event.kind === "sleep" ? editorLabels.includeWake : editorLabels.includeEnd}
            </label>
            {ended && (
              <label>
                {event.kind === "sleep" ? editorLabels.endSleep : editorLabels.end}
                <Input
                  type="datetime-local"
                  name="end"
                  required
                  defaultValue={dateInput(draft.end ?? draft.start)}
                />
              </label>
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
