import { Button } from "@base-ui/react/button";
import { Baby, Milk, MoonStar, NotebookPen, Ruler, Scale, Timeline, ToyBrick } from "lucide-react";
import { useEffect, useRef } from "react";

import { entryContent, type Kind, timelineLabels } from "#/lib/labels";

const icons = { Baby, Milk, MoonStar, NotebookPen, Ruler, Scale, ToyBrick };

export function EntryIcon({ kind, size }: { kind: Kind; size?: number }) {
  const Icon = icons[entryContent[kind].icon];
  return <Icon aria-hidden="true" size={size} />;
}

const tabs = ["", "sleep", "food", "diaper", "weight", "height", "note", "activity"] as const;

export function CategoryTabs({ value, change }: { value: string; change: (next: string) => void }) {
  const selected = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    selected.current?.scrollIntoView({ inline: "nearest", block: "nearest" });
  }, [value]);
  return (
    <div className="timeline-tabs" role="group" aria-label={timelineLabels.category}>
      {tabs.map((kind) => (
        <Button
          key={kind}
          ref={kind === value ? selected : undefined}
          aria-pressed={kind === value}
          onClick={() => {
            if (kind !== value) change(kind);
          }}
        >
          {kind ? <EntryIcon kind={kind} size={16} /> : <Timeline size={16} aria-hidden="true" />}
          {kind ? entryContent[kind].label : "All"}
        </Button>
      ))}
    </div>
  );
}
