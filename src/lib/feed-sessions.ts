import { measuredMilk, type CareEvent, type SleepView } from "./events";

type FeedSession = {
  first: CareEvent;
  portions: CareEvent[];
  milk?: number;
};

export function feedSessionLabel(session: FeedSession) {
  const nursing = session.portions.some((p) => p.foodType === "nursing");
  if (session.milk === undefined) return "Feed session · Nursing";
  return `Feed session · ${Math.round(session.milk)} mL${nursing ? " + nursing" : ""}`;
}

const minute = 60_000;

export function feedSessions(events: CareEvent[], sleeps: ReadonlyMap<string, SleepView>) {
  const sessions = new Map<string, FeedSession>();
  const previous = new Map<string, CareEvent>();
  let session: FeedSession | undefined;
  let asleepUntil = -Infinity;
  const ordered = events
    .filter(
      (e) =>
        !e.deleted &&
        (e.kind === "sleep" ||
          measuredMilk(e) !== null ||
          (e.kind === "food" && e.foodType === "nursing")),
    )
    .sort(
      (a, b) =>
        a.start - b.start ||
        (a.kind === b.kind ? a.id.localeCompare(b.id) : a.kind === "sleep" ? -1 : 1),
    );
  for (const event of ordered) {
    if (event.kind === "sleep") {
      const sleep = sleeps.get(event.id);
      asleepUntil = sleep?.end ?? event.end ?? (sleep?.incomplete ? event.start : Infinity);
      session = undefined;
      continue;
    }
    if (event.fedAsleep || event.start < asleepUntil) {
      session = undefined;
      continue;
    }
    const last = session?.portions.at(-1);
    if (last) previous.set(event.id, last);
    const automatic =
      session &&
      last &&
      event.start - last.start <= 30 * minute &&
      event.start - session.first.start <= 60 * minute;
    const join =
      event.feedLink && event.feedLink.previousId === last?.id ? event.feedLink.join : automatic;
    if (!session || !join) session = { first: event, portions: [] };
    session.portions.push(event);
    const milk = measuredMilk(event);
    if (milk !== null) session.milk = (session.milk ?? 0) + milk;
    sessions.set(event.id, session);
  }
  return { sessions, previous };
}
