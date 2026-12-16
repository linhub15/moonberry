import { Baby, Milk, MoonStar, NotebookPen, Scale, Timeline, ToyBrick } from "lucide-react";

import { entryContent, kinds, type Kind, timelineLabels } from "#/lib/labels";

const icons = { Baby, Milk, MoonStar, NotebookPen, Scale, ToyBrick };

export function EntryIcon({ kind, size }: { kind: Kind; size?: number }) {
  const Icon = icons[entryContent[kind].icon];
  return <Icon aria-hidden="true" size={size} />;
}

export const categoryOptions = [
  {
    value: "",
    label: timelineLabels.allEntries,
    icon: (
      <span className="category-icon all-entries">
        <Timeline size={17} aria-hidden="true" />
      </span>
    ),
  },
  ...kinds.map((kind) => ({
    value: kind,
    label: entryContent[kind].label,
    icon: (
      <span className={`category-icon ${kind}`}>
        <EntryIcon kind={kind} size={17} />
      </span>
    ),
  })),
];
