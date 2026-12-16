import { Button } from "@base-ui/react/button";
import { Input } from "@base-ui/react/input";
import { Search } from "lucide-react";
import { useMemo, useState } from "react";

import { emptyFilters, type TimelineFilters } from "#/hooks/use-timeline";
import type { CareEvent } from "#/lib/events";
import { timelineLabels, editorLabels } from "#/lib/labels";

import { Dropdown, Sheet, dropdownOptions } from "./controls";

export function FilterSheet({
  initial,
  authors,
  birthdate,
  includeSleep,
  matchingEntries,
  download,
  close,
  apply,
}: {
  initial: TimelineFilters;
  authors: string[];
  birthdate: string | null;
  includeSleep: boolean;
  matchingEntries: (filters: TimelineFilters) => CareEvent[];
  download: (filters: TimelineFilters, entries: CareEvent[]) => void;
  close: () => void;
  apply: (filters: TimelineFilters) => void;
}) {
  const [draft, setDraft] = useState(initial);
  const update = (change: Partial<TimelineFilters>) => setDraft((prev) => ({ ...prev, ...change }));
  const entries = useMemo(() => matchingEntries(draft), [matchingEntries, draft]);
  const count = entries.length;
  return (
    <Sheet
      title={timelineLabels.filters}
      close={close}
      dismissible
      footer={
        <div className="filter-footer">
          <Button className="text-button" onClick={() => setDraft(emptyFilters)}>
            {timelineLabels.reset}
          </Button>
          <Button className="primary" type="submit" form="timeline-filters">
            Show {count} {count === 1 ? "entry" : "entries"}
          </Button>
        </div>
      }
    >
      <form
        id="timeline-filters"
        onSubmit={(event) => {
          event.preventDefault();
          apply(draft);
        }}
      >
        <label className="search-label">
          <span>
            <Search size={19} />
          </span>
          <Input
            type="search"
            aria-label={timelineLabels.search}
            placeholder={timelineLabels.search + "…"}
            value={draft.query}
            onChange={(e) => update({ query: e.target.value })}
          />
        </label>
        <label>
          {timelineLabels.loggedBy}
          <Dropdown
            label={timelineLabels.loggedBy}
            value={draft.by}
            change={(by) => update({ by })}
            items={[{ value: "", label: timelineLabels.everyone }, ...dropdownOptions(authors)]}
          />
        </label>
        <div className="filter-grid">
          <label>
            {timelineLabels.from}
            <Input
              type="date"
              min={birthdate ?? undefined}
              max={draft.to || undefined}
              value={draft.from}
              onChange={(e) => update({ from: e.target.value })}
            />
          </label>
          <label>
            {timelineLabels.through}
            <Input
              type="date"
              min={draft.from || birthdate || undefined}
              value={draft.to}
              onChange={(e) => update({ to: e.target.value })}
            />
          </label>
        </div>
        <label>
          {editorLabels.tags}
          <Input
            placeholder="fussy, spit-up"
            value={draft.tag}
            onChange={(e) => update({ tag: e.target.value })}
            list="tag-list"
          />
        </label>
        <label className="checkbox">
          <Input
            type="checkbox"
            checked={draft.anyTag}
            onChange={(e) => update({ anyTag: e.target.checked })}
          />{" "}
          Match any selected tag
        </label>
        {includeSleep && (
          <label>
            {timelineLabels.sleepDetails}
            <Dropdown
              label={timelineLabels.sleepDetails}
              value={draft.sleepFilter}
              change={(sleepFilter) => update({ sleepFilter })}
              items={[
                { value: "", label: timelineLabels.allEntries },
                { value: "estimated", label: timelineLabels.estimated },
                { value: "incomplete", label: timelineLabels.incomplete },
              ]}
            />
          </label>
        )}
        <Button type="button" className="text-button" onClick={() => download(draft, entries)}>
          {timelineLabels.exportCsv} ↓
        </Button>
      </form>
    </Sheet>
  );
}
