// In display order for Add entry and Timeline. Keep search independent of React.
export const entryContent = {
  food: { label: "Milk & food", icon: "Milk" },
  diaper: { label: "Diaper", icon: "Baby" },
  weight: { label: "Weight", icon: "Scale" },
  sleep: { label: "Sleep", icon: "MoonStar" },
  note: { label: "Note", icon: "NotebookPen" },
  activity: { label: "Activity", icon: "ToyBrick" },
} as const;

export type Kind = keyof typeof entryContent;
export const kinds = Object.keys(entryContent) as Kind[];
