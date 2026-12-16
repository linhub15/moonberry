import { Button } from "@base-ui/react/button";
import { Input } from "@base-ui/react/input";
import { Search } from "lucide-react";
import { useMemo, useState } from "react";

import { emptyFilters, type TimelineFilters } from "#/hooks/use-timeline";
import type { CareEvent } from "#/lib/events";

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
      title="Filters"
      close={close}
      dismissible
      footer={
        <div className="filter-footer">
          <Button className="text-button" onClick={() => setDraft(emptyFilters)}>
            Reset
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
            aria-label="Search entries"
            placeholder="Search entries…"
            value={draft.query}
            onChange={(e) => update({ query: e.target.value })}
          />
        </label>
        <label>
          Logged by
          <Dropdown
            label="Logged by"
            value={draft.by}
            change={(by) => update({ by })}
            items={[{ value: "", label: "Everyone" }, ...dropdownOptions(authors)]}
          />
        </label>
        <div className="filter-grid">
          <label>
            From
            <Input
              type="date"
              min={birthdate ?? undefined}
              max={draft.to || undefined}
              value={draft.from}
              onChange={(e) => update({ from: e.target.value })}
            />
          </label>
          <label>
            Through
            <Input
              type="date"
              min={draft.from || birthdate || undefined}
              value={draft.to}
              onChange={(e) => update({ to: e.target.value })}
            />
          </label>
        </div>
        <label>
          Tags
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
            Sleep details
            <Dropdown
              label="Sleep details"
              value={draft.sleepFilter}
              change={(sleepFilter) => update({ sleepFilter })}
              items={[
                { value: "", label: "All entries" },
                { value: "estimated", label: "Estimated wake-ups" },
                { value: "incomplete", label: "Unknown wake-ups" },
              ]}
            />
          </label>
        )}
        <Button type="button" className="text-button" onClick={() => download(draft, entries)}>
          Export CSV ↓
        </Button>
      </form>
    </Sheet>
  );
}
