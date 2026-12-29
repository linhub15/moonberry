import { diaperTypes, entryContent, feedTypes, kinds, type Kind } from "./labels";

export { kinds, type Kind };

export const entryLimits = { title: 120, notes: 5000, tags: 20, tag: 40, timezone: 80 } as const;
export const milkUnits = ["mL", "fl oz"] as const;
export const weightUnits = ["kg", "g"] as const;
export const nursingSides = ["Left", "Right", "Both"] as const;

export function isMilkFeed(foodType: string) {
  return foodType === "breast" || foodType === "formula" || foodType === "bottle";
}

function typeLabel(labels: Readonly<Record<string, string>>, key: string) {
  return Object.hasOwn(labels, key) ? (labels[key] ?? key) : key;
}

export function detail(e: CareEvent) {
  if (e.kind === "food") return typeLabel(feedTypes, e.foodType);
  if (e.kind === "diaper") return typeLabel(diaperTypes, e.diaperType);
  return "";
}
export function measuredMilk(e: CareEvent) {
  if (e.kind !== "food" || e.amount === null || !isMilkFeed(e.foodType)) return null;
  return e.amount * (e.unit === "fl oz" ? 29.5735295625 : 1);
}
export function weightGrams(e: CareEvent) {
  return Math.round((e.amount ?? 0) * (e.unit === "kg" ? 1000 : 1));
}
export interface CareEvent {
  source?: "mcp";
  id: string;
  kind: Kind;
  start: number;
  end: number | null;
  title: string;
  notes: string;
  tags: string[];
  author: string;
  userId: string;
  createdAt: number;
  updatedAt: number;
  editedBy: string;
  revision: number;
  deleted: boolean;
  mutationId: string;
  timezone: string;
  endTimezone?: string;
  foodType: string;
  amount: number | null;
  unit: string;
  side: string;
  diaperType: string;
  fedAsleep: boolean;
  feedLink?: { previousId: string; join: boolean };
  wasWakeEvidence: boolean;
  previousStarts?: number[];
  removedWakeEvidence?: { start: number; removedAt: number }[];
}
export function readStoredEvent(
  event: CareEvent | (Omit<CareEvent, "kind"> & { kind: "burp" }),
): CareEvent {
  if (event.kind !== "burp") return event;
  return { ...event, kind: "note", title: event.title || "Burp" };
}
export type EventDraft = Omit<
  CareEvent,
  | "userId"
  | "createdAt"
  | "updatedAt"
  | "revision"
  | "editedBy"
  | "wasWakeEvidence"
  | "removedWakeEvidence"
>;
export interface SleepView {
  event: CareEvent;
  end: number | null;
  estimated: boolean;
  source: CareEvent | null;
  incomplete: boolean;
}
function removedEvidenceFor(food: CareEvent) {
  if (food.removedWakeEvidence) return food.removedWakeEvidence;
  const starts = [...(food.previousStarts ?? [])];
  if (food.wasWakeEvidence && (food.deleted || food.fedAsleep)) starts.push(food.start);
  return starts.map((start) => ({ start, removedAt: food.updatedAt }));
}

export function updatedWakeEvidence(previous: CareEvent | null, draft: EventDraft, now: number) {
  if (previous?.kind !== "food") return [];
  const history = removedEvidenceFor(previous);
  if (
    previous.deleted ||
    previous.fedAsleep ||
    (!draft.deleted && !draft.fedAsleep && draft.start === previous.start)
  )
    return history;
  return [
    ...history.filter((item) => item.start !== previous.start),
    { start: previous.start, removedAt: now },
  ];
}

export function sleepViews(events: CareEvent[]): SleepView[] {
  const sleeps = events
    .filter((e) => !e.deleted && e.kind === "sleep")
    .sort((a, b) => a.start - b.start || a.id.localeCompare(b.id));
  const foods = events
    .filter((e) => e.kind === "food")
    .sort((a, b) => a.start - b.start || a.id.localeCompare(b.id));
  const previousEvidence = foods.flatMap(removedEvidenceFor).sort((a, b) => a.start - b.start);
  let evidenceIndex = 0;
  let foodIndex = 0;
  return sleeps.map((event, i) => {
    if (event.end !== null)
      return { event, end: event.end, estimated: false, source: null, incomplete: false };
    const boundary = sleeps[i + 1]?.start ?? Infinity;
    let source: CareEvent | null = null;
    let removedEvidence = false;
    while (evidenceIndex < previousEvidence.length) {
      const previous = previousEvidence[evidenceIndex];
      if (!previous || previous.start >= boundary) break;
      evidenceIndex++;
      if (previous.start >= event.start && !(previous.removedAt < event.createdAt))
        removedEvidence = true;
    }
    while (foodIndex < foods.length) {
      const food = foods[foodIndex];
      if (!food || food.start >= boundary) break;
      foodIndex++;
      if (food.start < event.start) continue;
      if (!source && !food.deleted && !food.fedAsleep) source = food;
    }
    if (source) return { event, end: source.start, estimated: true, source, incomplete: false };
    return {
      event,
      end: null,
      estimated: false,
      source: null,
      incomplete: boundary !== Infinity || removedEvidence,
    };
  });
}
export function overlappingSleep(event: CareEvent, events: CareEvent[]) {
  if (event.kind !== "sleep" || event.deleted) return null;
  const others = events.filter((e) => e.id !== event.id);
  const draftView = sleepViews([...others, event]).find((s) => s.event.id === event.id);
  const end = event.end ?? draftView?.end ?? Infinity;
  return (
    sleepViews(others).find(
      (s) =>
        event.start < (s.end ?? (s.incomplete ? s.event.start : Infinity)) && end > s.event.start,
    )?.event ?? null
  );
}
export function duration(ms: number) {
  const minutes = Math.max(0, Math.floor(ms / 60000));
  return minutes >= 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : `${minutes}m`;
}
export function matches(
  e: CareEvent,
  f: {
    query: string;
    kind: string;
    author: string;
    tags: string[];
    anyTag: boolean;
    from: number;
    to: number;
  },
) {
  if (
    e.deleted ||
    e.start < f.from ||
    e.start > f.to ||
    (f.kind && e.kind !== f.kind) ||
    (f.author && e.author !== f.author)
  )
    return false;
  const query = f.query.trim().toLowerCase();
  if (query) {
    const text = `${e.title} ${e.notes} ${e.tags.join(" ")} ${entryContent[e.kind].label} ${detail(e)} ${e.kind === "food" ? e.side : ""}`;
    if (!text.toLowerCase().includes(query)) return false;
  }
  return (
    !f.tags.length ||
    (f.anyTag ? f.tags.some((t) => e.tags.includes(t)) : f.tags.every((t) => e.tags.includes(t)))
  );
}

export function previousIntervals(events: CareEvent[]) {
  const intervals = new Map<string, number>();
  const latest = new Map<Kind, { start: number; previous?: number }>();
  for (const event of events.filter((e) => !e.deleted).sort((a, b) => a.start - b.start)) {
    const last = latest.get(event.kind);
    if (last?.start !== event.start) {
      latest.set(event.kind, { start: event.start, previous: last?.start });
    }
    const previous = latest.get(event.kind)?.previous;
    if (previous !== undefined) intervals.set(event.id, event.start - previous);
  }
  return intervals;
}

export function summarize(
  events: CareEvent[],
  from: number,
  to: number,
  include: (event: CareEvent) => boolean = () => true,
) {
  const visible = events.filter((e) => !e.deleted && e.start >= from && e.start < to && include(e));
  let sleep = 0,
    estimated = false,
    incomplete = 0;
  for (const s of sleepViews(events)) {
    if (!include(s.event)) continue;
    if (s.end === null) {
      if (s.event.start < to && (s.incomplete || s.event.start >= from)) incomplete++;
      continue;
    }
    const overlap = Math.max(0, Math.min(s.end, to) - Math.max(s.event.start, from));
    sleep += overlap;
    if (overlap && s.estimated) estimated = true;
  }
  const volume = (type: string) =>
    visible.reduce(
      (sum, e) => (e.kind === "food" && e.foodType === type ? sum + (measuredMilk(e) ?? 0) : sum),
      0,
    );
  const breast = volume("breast"),
    formula = volume("formula"),
    unspecified = volume("bottle");
  const diapers = visible.filter((e) => e.kind === "diaper");
  return {
    milk: Math.round(breast + formula + unspecified),
    breast: Math.round(breast),
    formula: Math.round(formula),
    unspecified: Math.round(unspecified),
    nursing: visible.filter((e) => e.kind === "food" && e.foodType === "nursing").length,
    pee: diapers.filter((e) => ["wet", "mixed"].includes(e.diaperType)).length,
    poo: diapers.filter((e) => ["dirty", "mixed"].includes(e.diaperType)).length,
    sleep,
    estimated,
    incomplete,
    feeds: visible.filter((e) => e.kind === "food").length,
    diapers: diapers.length,
  };
}
export function csv(events: CareEvent[], all: CareEvent[]) {
  const sleeps = new Map(sleepViews(all).map((s) => [s.event.id, s]));
  const intervals = previousIntervals(all);
  const rows: (string | number)[][] = [
    [
      "Type",
      "Happened at",
      "Ended at",
      "Duration minutes",
      "Sleep end source",
      "Title",
      "Notes",
      "Tags",
      "Logged by (self-reported)",
      "Logged at",
      "Edited by",
      "Edited at",
      "Food type",
      "Amount",
      "Unit",
      "Side",
      "Diaper type",
      "Time since previous same type (minutes)",
      "Start time zone",
      "End time zone",
    ],
  ];
  for (const e of events) {
    const s = sleeps.get(e.id);
    const end = s?.end ?? e.end;
    const interval = intervals.get(e.id) ?? null;
    rows.push([
      e.kind,
      new Date(e.start).toISOString(),
      end !== null ? new Date(end).toISOString() : "",
      end !== null ? (end - e.start) / 60000 : "",
      s?.estimated ? "Estimated from feeding" : s?.incomplete ? "Unknown" : s ? "Explicit" : "",
      e.title,
      e.notes,
      e.tags.join("; "),
      e.author,
      new Date(e.createdAt).toISOString(),
      e.editedBy,
      new Date(e.updatedAt).toISOString(),
      e.kind === "food" ? detail(e) : "",
      e.amount ?? "",
      e.amount !== null ? e.unit : "",
      e.kind === "food" ? e.side : "",
      e.kind === "diaper" ? detail(e) : "",
      interval === null ? "" : interval / 60000,
      e.timezone,
      end === null ? "" : (s?.source?.timezone ?? e.endTimezone ?? e.timezone),
    ]);
  }
  return rows
    .map((row) =>
      row
        .map((value) => {
          let s = String(value);
          if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
          return `"${s.replaceAll('"', '""')}"`;
        })
        .join(","),
    )
    .join("\r\n");
}
export function validateDraft(value: unknown): EventDraft {
  if (!value || typeof value !== "object") throw new Error("Invalid entry");
  const v = value as Record<string, unknown>;
  const str = (key: string, max = 1000) => {
    if (typeof v[key] !== "string" || v[key].length > max) throw new Error(`Invalid ${key}`);
    return v[key].trim();
  };
  const id = str("id", 36);
  if (!/^[a-f0-9-]{36}$/i.test(id)) throw new Error("Invalid entry ID");
  if (!kinds.includes(v.kind as Kind)) throw new Error("Invalid category");
  const start = Number(v.start);
  const end = v.end === null ? null : Number(v.end);
  if (
    !Number.isFinite(start) ||
    start < Date.UTC(2000, 0, 1) ||
    start > Date.now() + 60000 ||
    (end !== null && (!Number.isFinite(end) || end < start || end > Date.now() + 60000))
  )
    throw new Error("Check the date and end time");
  if (
    !Array.isArray(v.tags) ||
    v.tags.length > entryLimits.tags ||
    v.tags.some((t) => typeof t !== "string" || !t.trim() || t.length > entryLimits.tag)
  )
    throw new Error(
      `Use up to ${entryLimits.tags} tags, each at most ${entryLimits.tag} characters`,
    );
  const foodType = str("foodType", 40),
    diaperType = str("diaperType", 20),
    unit = str("unit", 20);
  const measured = v.kind === "food" && isMilkFeed(foodType);
  const amount =
    (!measured && v.kind !== "weight" && v.kind !== "height") || v.amount === null
      ? null
      : Number(v.amount);
  if (amount !== null && (!Number.isFinite(amount) || amount < 0 || amount > 100000))
    throw new Error("Invalid amount");
  if (v.kind === "height" && (unit !== "cm" || !amount || !Number.isInteger(amount * 10)))
    throw new Error("Enter a positive height in cm with up to one decimal place.");
  if (
    v.kind === "weight" &&
    (amount === null ||
      !weightUnits.some((u) => u === unit) ||
      amount <= 0 ||
      (unit === "kg" && amount > 100) ||
      Math.abs(
        amount * (unit === "kg" ? 1000 : 1) - Math.round(amount * (unit === "kg" ? 1000 : 1)),
      ) > 1e-7)
  )
    throw new Error("Enter a positive weight in whole grams or kg to three decimal places.");
  if (
    v.kind === "food" &&
    (!Object.hasOwn(feedTypes, foodType) || (measured && !milkUnits.some((u) => u === unit)))
  )
    throw new Error("Check the feeding type and unit.");
  if (measured && foodType !== "bottle" && !amount) throw new Error("Enter the amount of milk.");
  if (v.kind === "diaper" && !Object.hasOwn(diaperTypes, diaperType))
    throw new Error("Select a diaper type.");
  const link = v.feedLink;
  let feedLink: CareEvent["feedLink"];
  if (
    link !== undefined &&
    ((measured && amount !== null) || (v.kind === "food" && foodType === "nursing"))
  ) {
    if (
      !link ||
      typeof link !== "object" ||
      !("previousId" in link) ||
      typeof link.previousId !== "string" ||
      !/^[a-f0-9-]{36}$/i.test(link.previousId) ||
      link.previousId === id ||
      !("join" in link) ||
      typeof link.join !== "boolean"
    )
      throw new Error("Invalid feed link");
    feedLink = { previousId: link.previousId, join: link.join };
  }
  const author = str("author", 60);
  if (!author) throw new Error("Enter a caregiver name");
  const kind = v.kind as Kind;
  const title = str("title", entryLimits.title);
  const notes = str("notes", entryLimits.notes);
  if ((kind === "note" || kind === "activity") && !title && !notes)
    throw new Error("Add a description");
  return {
    id,
    kind,
    start,
    end,
    title,
    notes,
    author,
    tags: [...new Set((v.tags as string[]).map((t) => t.trim().toLowerCase()))],
    timezone: str("timezone", entryLimits.timezone),
    ...(end !== null && v.endTimezone !== undefined
      ? { endTimezone: str("endTimezone", entryLimits.timezone) }
      : {}),
    foodType,
    amount,
    unit,
    side: str("side", 20),
    diaperType,
    ...(feedLink ? { feedLink } : {}),
    fedAsleep: v.fedAsleep === true,
    deleted: v.deleted === true,
    mutationId: str("mutationId", 80),
  };
}
