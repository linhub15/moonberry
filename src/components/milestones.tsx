import { Button } from "@base-ui/react/button";
import { Input } from "@base-ui/react/input";
import { useState } from "react";

import type { CareEvent } from "#/lib/events";
import { milestones, milestoneStage } from "#/lib/milestones";

export function Milestones({
  months,
  events,
  create,
  save,
}: {
  months: number;
  events: CareEvent[];
  create: () => CareEvent;
  save?: (event: CareEvent) => Promise<void>;
}) {
  const suggested = milestoneStage(months);
  const [selected, setSelected] = useState(suggested);
  const [pending, setPending] = useState<{ id: string; checked: boolean } | null>(null);
  const [error, setError] = useState<{ id: string; message: string } | null>(null);
  const notes = new Map(events.filter((e) => e.kind === "note").map((e) => [e.id, e]));
  const items = selected.items.map((item) => {
    const note = notes.get(item.id);
    return { ...item, note, checked: !!note && !note.deleted };
  });
  async function toggle({ id, title, note, checked }: (typeof items)[number]) {
    if (!save || pending) return;
    if (
      checked &&
      note &&
      (note.notes || note.title !== title || note.tags.length > 1) &&
      !window.confirm("Remove this edited milestone note from the shared journal?")
    )
      return;
    setPending({ id, checked: !checked });
    setError(null);
    try {
      const event = note ?? { ...create(), id, title, tags: ["milestone"] };
      await save({ ...event, deleted: checked, start: checked ? event.start : Date.now() });
    } catch (reason) {
      setError({
        id,
        message: reason instanceof Error ? reason.message : "Could not save. Please try again.",
      });
    }
    setPending(null);
  }
  return (
    <>
      <p>
        Most babies show these skills by the age shown. If a skill is missing by then, your baby
        loses a skill or you have concerns, talk to your care team promptly. Ask about adjusted age
        if born early.
      </p>
      <div className="choices grid-cols-5" role="group" aria-label="Age in months">
        {milestones.map((stage) => (
          <Button
            key={stage.months}
            aria-label={stage.months + " months"}
            aria-pressed={stage === selected}
            onClick={() => setSelected(stage)}
          >
            {stage.months}m
          </Button>
        ))}
      </div>
      <section className="my-stack rounded-panel border border-line bg-surface px-gutter py-stack">
        <div className="flex items-center justify-between gap-inline">
          <h3 className="font-control">By {selected.months} months</h3>
          <span role="status" className="text-detail font-control text-accent">
            {items.filter((item) => item.checked).length} of {items.length} seen
          </span>
        </div>
        <p className="mt-compact mb-stack text-detail text-muted">
          {save
            ? "Check a skill to add a shared journal note. Uncheck to remove it."
            : "Read-only access to shared observations."}
        </p>
        {items.map((item) => (
          <div key={item.id}>
            <label className="checkbox min-h-touch gap-inline border-t border-line py-inline text-label/normal">
              <Input
                className="shrink-0"
                type="checkbox"
                disabled={!save || !!pending}
                checked={pending?.id === item.id ? pending.checked : item.checked}
                onChange={() => void toggle(item)}
              />
              {item.title}
            </label>
            {error?.id === item.id && (
              <p role="alert" className="pb-inline text-detail text-warning">
                {error.message}
              </p>
            )}
          </div>
        ))}
      </section>
      <div className="grid text-detail text-accent underline underline-offset-3">
        <a className="py-inline" href={selected.source} target="_blank" rel="noreferrer">
          CDC milestones by {selected.months} months
        </a>
        <a
          className="py-inline"
          href="https://brightestbeginning.com/12monthmilestones"
          target="_blank"
          rel="noreferrer"
        >
          Brightest Beginning first-year guide (email signup)
        </a>
      </div>
    </>
  );
}
