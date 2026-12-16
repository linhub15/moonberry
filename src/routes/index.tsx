import { Button } from "@base-ui/react/button";
import { Input } from "@base-ui/react/input";
import { Menu } from "@base-ui/react/menu";
import { createFileRoute, Link, useLocation, useRouter } from "@tanstack/react-router";
import {
  House,
  ChevronDown,
  ChevronRight,
  Check,
  Download,
  Timeline,
  Plus,
  Search,
  Sun,
  SlidersHorizontal,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";

import { AgeGuide } from "#/components/age-guide";
import { Dropdown, Sheet } from "#/components/controls";
import { categoryOptions, EntryIcon } from "#/components/entry-icon";
import { FamilySettings, type Member, type SettingsPage } from "#/components/family";
import { PeriodTrend } from "#/components/period-trend";
import { useInstall } from "#/hooks/use-install";
import { useJournal } from "#/hooks/use-journal";
import { ageGuide, birthTag } from "#/lib/age-guide";
import { authClient } from "#/lib/auth_client";
import { babyAge } from "#/lib/child";
import { entryContent, kinds } from "#/lib/entry-content";
import {
  csv,
  duration,
  detail,
  diaperTypes,
  feedTypes,
  weightGrams,
  matches,
  previousInterval,
  sleepViews,
  validateDraft,
  overlappingSleep,
} from "#/lib/events";
import type { CareEvent, Kind } from "#/lib/events";
import { feedChanges, insights } from "#/lib/insights";
import { watchHousehold } from "#/lib/live-client";
import { instant, localDate, localDay, namedZone } from "#/lib/time";
declare module "@tanstack/react-router" {
  interface HistoryState {
    moonberryTimeline?: boolean;
  }
}

export const Route = createFileRoute("/")({ component: Journal });
const options = (values: string[]) => values.map((value) => ({ value, label: value }));
const deviceZone = () => namedZone(Intl.DateTimeFormat().resolvedOptions().timeZone) ?? "UTC";
function journalClock(zone: string) {
  const local = (ms: number) => localDate(ms, zone);
  return {
    local,
    time: (ms: number) => local(ms).format("h:mm A"),
    dateInput: (ms: number) => local(ms).format("YYYY-MM-DDTHH:mm"),
  };
}
function scrollToTop() {
  window.scrollTo({
    top: 0,
    behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
  });
}
function lastLogged(ms: number) {
  return ms < 60000 ? "Just now" : `${duration(ms)} ago`;
}

function confirmSave() {
  // Feedback is optional. A device policy must never turn a saved entry into a failed save.
  try {
    if (
      navigator.vibrate &&
      window.matchMedia("(pointer: coarse) and (prefers-reduced-motion: no-preference)").matches
    )
      navigator.vibrate(10);
  } catch {
    // Vibration can be blocked by the browser.
  }
}
function fresh(kind: Kind, author: string, zone: string): CareEvent {
  const now = Date.now();
  return {
    id: crypto.randomUUID(),
    kind,
    start: now,
    end: null,
    title: "",
    notes: "",
    tags: [],
    author,
    userId: "",
    createdAt: now,
    updatedAt: now,
    editedBy: author,
    revision: 0,
    deleted: false,
    mutationId: crypto.randomUUID(),
    timezone: zone,
    foodType: "breast",
    amount: null,
    unit: kind === "weight" ? "kg" : "mL",
    side: "",
    diaperType: "wet",
    fedAsleep: false,
    wasWakeEvidence: false,
  };
}
function Journal() {
  const { data: session, isPending } = authClient.useSession();
  const id = session?.user.id;
  const [member, setMember] = useState<Member | null>(null);
  // A slow background refresh must never revert a just-added child's selection.
  const version = useRef(0);
  function updateMember(next: Member) {
    version.current++;
    setMember(next);
  }
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!id) return;
    let alive = true;
    let connected = false;
    async function refresh() {
      const requestVersion = ++version.current;
      try {
        const response = await fetch("/api/family");
        if (!alive || requestVersion !== version.current) return;
        if (!response.ok) {
          setFailed(true);
          return;
        }
        const next = await response.json();
        if (alive && requestVersion === version.current) {
          connected = true;
          setMember(next);
          setFailed(false);
        }
      } catch {
        if (alive && requestVersion === version.current && !connected) setFailed(true);
      }
    }
    const stop = watchHousehold(refresh);
    return () => {
      alive = false;
      stop();
    };
  }, [id]);
  if (isPending || (session && !member && !failed))
    return (
      <main className="loading">
        <span className="brand-mark">☾</span>
        <p>Gathering the little moments…</p>
      </main>
    );
  if (!session || !member || member.user_id !== session.user.id || failed)
    return (
      <main className="login-wrap">
        <span className="brand-mark">☾</span>
        <h1>A little less to remember.</h1>
        <p>Keep a journal for each child. Other households can’t see your entries.</p>
        <Link className="primary" to="/login" replace>
          Sign in to Moonberry <ChevronRight size={18} />
        </Link>
      </main>
    );

  return <FamilyJournal key={member.user_id} member={member} update={updateMember} />;
}
function FamilyJournal({ member, update }: { member: Member; update: (member: Member) => void }) {
  const key = "moonberry-child-" + member.user_id;
  const [selected, setSelected] = useState(() => {
    try {
      return sessionStorage.getItem(key) ?? member.children[0].id;
    } catch {
      return member.children[0].id;
    }
  });
  function select(id: string) {
    setSelected(id);
    try {
      sessionStorage.setItem(key, id);
    } catch {
      // Browsers with storage disabled still support switching within this page.
    }
  }
  const child = member.children.find((c) => c.id === selected) ?? member.children[0];
  return <ChildJournal key={child.id} {...{ child, member, select, update }} />;
}
function ChildJournal({
  member,
  child,
  select,
  update,
}: {
  member: Member;
  child: Member["children"][number];
  select: (id: string) => void;
  update: (m: Member) => void;
}) {
  const journal = useJournal(member.user_id, child.id);
  const router = useRouter();
  const timeline = useLocation({ select: (location) => location.state.moonberryTimeline === true });
  const [menu, setMenu] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [limit, setLimit] = useState(30);
  const author = member.label;
  const baby = child.name;
  const [editor, setEditor] = useState<CareEvent | null>(null);
  const [settings, setSettings] = useState<SettingsPage | null>(null);
  const {
    available: canInstall,
    open: install,
    setOpen: setInstall,
    prompt,
    setPrompt,
  } = useInstall();
  const [kind, setKind] = useState("");
  const [filters, setFilters] = useState(emptyFilters);
  const [notice, setNotice] = useState("");
  const [confirmation, setConfirmation] = useState("");
  useEffect(() => {
    if (!confirmation) return;
    const timeout = setTimeout(() => setConfirmation(""), 1800);
    return () => clearTimeout(timeout);
  }, [confirmation]);
  const [tick, setNow] = useState(Date.now());
  const now = Math.max(tick, journal.receivedAt);
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const updateConnection = () => setOnline(navigator.onLine);
    updateConnection();
    window.addEventListener("online", updateConnection);
    window.addEventListener("offline", updateConnection);
    if ("serviceWorker" in navigator)
      void navigator.serviceWorker.register("/sw.js").catch(() => {});
    const timer = setInterval(() => setNow(Date.now()), 15000);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", updateConnection);
      window.removeEventListener("offline", updateConnection);
    };
  }, []);
  const zone = namedZone(member.timezone ?? undefined) ?? deviceZone();
  const { local, time } = journalClock(zone);
  const birth = child.birthdate ? localDay(child.birthdate, zone).valueOf() : -Infinity;
  const events = useMemo(
    () => journal.events.filter((e) => e.start >= birth),
    [journal.events, birth],
  );
  const changes = useMemo(() => (timeline ? feedChanges(events) : null), [events, timeline]);
  const stats = useMemo(() => insights(events, now, birth), [events, now, birth]);
  const { last12, last24 } = stats;
  const sleeps = useMemo(() => sleepViews(events), [events]);
  const sleepMap = new Map(sleeps.map((s) => [s.event.id, s]));
  const active = sleeps.find((s) => s.end === null && !s.incomplete);
  const latestSleep = sleeps.at(-1);
  const latestWake = latestSleep?.end ?? null;
  const live = useMemo(
    () => events.filter((e) => !e.deleted).sort((a, b) => b.start - a.start),
    [events],
  );
  const weights = live.filter((e) => e.kind === "weight");
  const [lastWeight, priorWeight] = weights;
  const gain = priorWeight ? weightGrams(lastWeight) - weightGrams(priorWeight) : null;
  const lastFood = live.find((e) => e.kind === "food");
  const lastDiaper = live.find((e) => e.kind === "diaper");
  const startDay = local(now).startOf("day");
  const age = babyAge(child.birthdate, startDay.format("YYYY-MM-DD"));
  const topics = useMemo(
    () => ageGuide(child.birthdate, zone, events, last24),
    [child.birthdate, zone, events, last24],
  );
  const guide = (
    <AgeGuide
      age={age}
      edit={() => setSettings({ childId: child.id })}
      partial={last24.partial}
      topics={timeline ? topics.filter((t) => t.kind === kind) : topics}
    />
  );
  const extraFilters = !!(
    filters.query ||
    filters.by ||
    filters.tag ||
    filters.from ||
    filters.to ||
    filters.sleepFilter
  );
  function resetFilters() {
    setFilters(emptyFilters);
    setLimit(30);
  }
  function openHome() {
    // Only consume the history entry we created. At Home the OS owns Back.
    if (timeline) router.history.back();
    else scrollToTop();
  }
  function openTimeline(category: string = "") {
    resetFilters();
    setShowFilters(false);
    setKind(category);
    if (!timeline) void router.navigate({ to: "/", state: { moonberryTimeline: true } });
    window.scrollTo(0, 0);
  }
  function matchingEntries({ query, by, tag, anyTag, from, to, sleepFilter }: TimelineFilters) {
    const selectedTags = tag
      .split(",")
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);
    const criteria = {
      query,
      kind,
      author: by,
      tags: selectedTags,
      anyTag,
      from: from ? localDay(from, zone).valueOf() : -Infinity,
      to: to ? localDay(to, zone).endOf("day").valueOf() : Infinity,
    };
    return live
      .filter((e) => matches(e, criteria))
      .filter(
        (e) =>
          !sleepFilter ||
          (sleepFilter === "estimated"
            ? sleepMap.get(e.id)?.estimated
            : sleepMap.get(e.id)?.incomplete),
      );
  }
  const filtered = timeline ? matchingEntries(filters) : [];
  const authors = useMemo(
    () => (showFilters ? [...new Set(live.map((e) => e.author))].sort() : []),
    [showFilters, live],
  );
  const tags = useMemo(() => [...new Set(live.flatMap((e) => e.tags))].sort(), [live]);
  function create(k: Kind) {
    if (!author.trim()) {
      setSettings("account");
      setNotice("Add your caregiver name first so we can credit your entries.");
      return;
    }
    setEditor(fresh(k, author, zone));
  }
  async function save(event: CareEvent) {
    const normalized = validateDraft(event);
    if (event.start < birth) throw new Error("Choose a date on or after the birthdate.");
    if (overlappingSleep(event, events))
      throw new Error(
        "This sleep overlaps another session. Record its wake-up first or correct the times.",
      );
    const before = sleepViews(events);
    const previous = events.find((e) => e.id === event.id);
    await journal.save({
      ...event,
      ...normalized,
      author: author.trim(),
      updatedAt: Date.now(),
      editedBy: author.trim(),
    });
    if (!event.deleted) confirmSave();
    setNotice("");
    setConfirmation(event.deleted ? "Deleted" : previous ? "Updated" : "Saved");
    setNow(Date.now());
    if (timeline && !previous && (extraFilters || (kind && kind !== event.kind)))
      openTimeline(event.kind);
    setEditor(null);
    if (
      !event.deleted &&
      event.kind === "food" &&
      !event.fedAsleep &&
      before.some((s) => s.end === null && !s.incomplete && s.event.start <= event.start)
    )
      setNotice(
        `Sleep ended at ${time(event.start)}, estimated from this feeding. Tap the sleep entry to adjust it, or edit the feed and choose Fed while asleep.`,
      );
  }
  function download(
    { query, by, tag, from, to, sleepFilter }: TimelineFilters,
    entries: CareEvent[],
  ) {
    const content =
      `# Moonberry filters: search=${query}; category=${kind}; caregiver=${by}; tags=${tag}; from=${from}; to=${to}; sleep=${sleepFilter}\r\n` +
      csv(entries, events);
    const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `moonberry-${baby}-${local(Date.now()).format("YYYY-MM-DD")}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function logout() {
    if (journal.pending.length) {
      throw new Error("Sync or resolve pending entries before signing out.");
    }
    const result = await authClient.signOut();
    if (result.error) {
      throw new Error("Could not sign out. Try again.");
    }

    localStorage.removeItem("moonberry-signed-in");
    window.location.replace("/login");
  }
  const warning =
    journal.error === "storage"
      ? "Enable browser storage to use the journal."
      : !online
        ? "Offline. Reconnect to save and receive updates."
        : journal.error === "sync"
          ? "Couldn’t sync the journal."
          : null;
  return (
    <div className="app-shell">
      <header className="app-header">
        <Menu.Root>
          <Menu.Trigger className="identity">
            <span className="brand-mark" aria-hidden="true" />
            <span className="child-info">
              <span className="child-name">{child.name}</span>
              {age && <span className="age">{age} old</span>}
            </span>
            <ChevronDown size={18} />
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner className="options child-menu" align="start" sideOffset={6}>
              <Menu.Popup aria-label="Choose a child">
                <Menu.RadioGroup value={child.id} onValueChange={select}>
                  {member.children.map((c) => (
                    <Menu.RadioItem key={c.id} value={c.id}>
                      {c.name}
                      <Menu.RadioItemIndicator>
                        <Check size={17} />
                      </Menu.RadioItemIndicator>
                    </Menu.RadioItem>
                  ))}
                </Menu.RadioGroup>
                <Menu.Separator />
                <Menu.Item onClick={() => setSettings("add")}>
                  <Plus size={18} />
                  Add a child
                </Menu.Item>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
        <div className="header-actions">
          {canInstall && (
            <Button
              className="icon-button install-button"
              onClick={() => setInstall(true)}
              aria-label="Install app"
            >
              <Download size={18} />
              <span>Install</span>
            </Button>
          )}
          <Button className="avatar" onClick={() => setSettings("menu")} aria-label="Settings">
            {author ? author[0].toUpperCase() : "?"}
          </Button>
        </div>
      </header>
      <main className="journal-main">
        <h1 className={timeline ? "timeline-heading" : "sr-only"}>
          {timeline ? "Timeline" : child.name + "’s journal"}
        </h1>
        <div className="sr-only" role="status">
          {confirmation}
        </div>
        {journal.pending
          .filter((p) => p.conflict && p.event.deleted)
          .map((p) => (
            <div key={p.event.id} className="notice">
              {p.conflict}
              <Button onClick={() => void journal.discard(p.event.id)}>Use shared entry</Button>
            </div>
          ))}
        {warning ? (
          <div className="notice sync-warning" role="status">
            <span>{warning}</span>
            {online && journal.error === "sync" && (
              <Button
                className="text-button"
                disabled={journal.syncing}
                onClick={() => void journal.sync()}
              >
                {journal.syncing ? "Retrying…" : "Retry"}
              </Button>
            )}
          </div>
        ) : (
          notice && (
            <div className="notice" role="status">
              <span>{notice}</span>
              <Button onClick={() => setNotice("")} aria-label="Dismiss message">
                ×
              </Button>
            </div>
          )
        )}
        {!journal.loaded ? (
          warning ? null : (
            <p className="empty" role="status">
              Loading your journal…
            </p>
          )
        ) : !timeline ? (
          <div className="today-tools">
            <section className="sleep-banner">
              <div className="sleep-copy">
                <h2>
                  {active
                    ? now - active.event.start < 60000
                      ? "Just fell asleep"
                      : `Asleep for ${duration(now - active.event.start)}`
                    : latestSleep?.incomplete
                      ? "Wake-up time unknown"
                      : latestWake !== null
                        ? now - latestWake < 60000
                          ? "Just woke up"
                          : `Awake for ${duration(now - latestWake)}`
                        : "No sleep logged"}
                </h2>
                <p>
                  {active
                    ? `Since ${time(active.event.start)}`
                    : latestSleep?.incomplete
                      ? "Open sleep history to add a wake-up time."
                      : latestWake !== null
                        ? `Woke at ${time(latestWake)}${latestSleep?.estimated ? " · estimated from feeding" : ""}`
                        : "Start a timer for the next nap."}
                </p>
              </div>
              <Button
                className="sleep-action"
                disabled={journal.syncing}
                onClick={() => {
                  if (active)
                    setEditor({
                      ...active.event,
                      end: Date.now(),
                      endTimezone: zone,
                    });
                  else create("sleep");
                }}
              >
                {active ? "Woke up" : "Fell asleep"}
                {active ? <Sun size={17} /> : <EntryIcon kind="sleep" size={17} />}
              </Button>
            </section>
            <div className="snapshots">
              <Button className="snapshot sleep" onClick={() => openTimeline("sleep")}>
                <span className="quick-icon">
                  <EntryIcon kind="sleep" />
                </span>
                <span>
                  <strong>{entryContent.sleep.label}</strong>
                  <span>
                    {last24.wakes} {last24.wakes === 1 ? "wake-up" : "wake-ups"}
                  </span>
                </span>
                <span className="metric">
                  <span>
                    <span className="window-label">24h</span> {duration(last24.sleep)}
                  </span>
                  {last24.longest > 0 && <small>Longest {duration(last24.longest)}</small>}
                </span>
              </Button>
              <Button className="snapshot food" onClick={() => openTimeline("food")}>
                <span className="quick-icon">
                  <EntryIcon kind="food" />
                </span>
                <span>
                  <strong>{entryContent.food.label}</strong>
                  <span>{lastFood ? lastLogged(now - lastFood.start) : "None logged"}</span>
                </span>
                <span className="metric">
                  <span>
                    <span className="window-label">24h</span>{" "}
                    {last24.milkPerHour === null ? "No volume" : last24.milk + " mL"}
                  </span>
                  <small>
                    {last24.feeds} {last24.feeds === 1 ? "feed" : "feeds"}
                    {last24.milkPerHour !== null && " · " + last24.milkPerHour.toFixed(1) + " mL/h"}
                  </small>
                </span>
              </Button>
              <Button className="snapshot diaper" onClick={() => openTimeline("diaper")}>
                <span className="quick-icon">
                  <EntryIcon kind="diaper" />
                </span>
                <span>
                  <strong>{entryContent.diaper.label}</strong>
                  <span>{lastDiaper ? lastLogged(now - lastDiaper.start) : "None logged"}</span>
                </span>
                <span className="metric">
                  <span>
                    <span className="window-label">24h</span> {last24.pee} pee · {last24.poo} poo
                  </span>
                  <small>
                    <span className="window-label">12h</span> {last12.pee} pee · {last12.poo} poo
                  </small>
                </span>
              </Button>
              <Button className="snapshot weight" onClick={() => openTimeline("weight")}>
                <span className="quick-icon">
                  <EntryIcon kind="weight" />
                </span>
                <span>
                  <strong>{entryContent.weight.label}</strong>
                  <span>
                    {lastWeight ? local(lastWeight.start).format("MMM D") : "No measurements"}
                  </span>
                </span>
                {lastWeight ? (
                  <span className="metric">
                    {weightGrams(lastWeight) / 1000} kg
                    {gain !== null && (
                      <small>
                        {gain > 0 ? "+" : ""}
                        {gain} g since {local(priorWeight.start).format("MMM D")}
                      </small>
                    )}
                  </span>
                ) : (
                  <span />
                )}
              </Button>
            </div>
            {guide}
          </div>
        ) : (
          <div className="timeline-view">
            <div className="timeline-controls">
              <Dropdown
                label="Category"
                value={kind}
                change={(v) => {
                  setLimit(30);
                  setKind(v);
                  setFilters({ ...filters, sleepFilter: "" });
                }}
                items={categoryOptions}
              />
              <Button
                className="text-button"
                aria-expanded={showFilters}
                aria-haspopup="dialog"
                onClick={() => setShowFilters(true)}
                aria-label="Search, filters and export"
              >
                <SlidersHorizontal size={17} />
                {extraFilters ? "Filtered" : "Filters"}
              </Button>
              {extraFilters && (
                <Button className="text-button" onClick={resetFilters}>
                  Clear
                </Button>
              )}
            </div>
            {showFilters && (
              <FilterSheet
                initial={filters}
                authors={authors}
                birthdate={child.birthdate}
                includeSleep={!kind || kind === "sleep"}
                matchingEntries={matchingEntries}
                download={download}
                close={() => setShowFilters(false)}
                apply={(next) => {
                  setFilters(next);
                  setLimit(30);
                  setShowFilters(false);
                }}
              />
            )}
            {kind === "weight" && filtered.length > 0 && (
              <WeightTrend zone={zone} entries={filtered.slice().reverse()} />
            )}
            {!extraFilters && (kind === "food" || kind === "diaper" || kind === "sleep") && (
              <PeriodTrend key={kind} kind={kind} stats={stats} sleeps={sleeps} zone={zone} />
            )}
            {!extraFilters && ["weight", "food", "diaper", "sleep"].includes(kind) && guide}
            <section className="timeline">
              <h2 className="entries-heading">
                Entries <span className="count">{filtered.length}</span>
              </h2>
              {filtered.length === 0 ? (
                <div className="empty">
                  <h3>No entries here yet</h3>
                  <p>
                    {extraFilters
                      ? "Try a different search or clear a filter."
                      : "Use the + button to add an entry."}
                  </p>
                </div>
              ) : (
                filtered.slice(0, limit).map((e) => {
                  const s = sleepMap.get(e.id);
                  const interval =
                    e.kind === "food" || e.kind === "diaper" ? previousInterval(e, events) : null;
                  const delta = changes?.get(e.id);
                  const pending = journal.pending.find((p) => p.event.id === e.id);
                  const summary = [
                    e.kind === "sleep"
                      ? s?.end != null
                        ? `${duration(s.end - e.start)} · Woke ${time(s.end)}${s.estimated ? " · estimated" : ""}`
                        : s?.incomplete
                          ? "Wake-up unknown"
                          : "Sleeping"
                      : e.end !== null
                        ? duration(e.end - e.start)
                        : null,
                    e.amount !== null &&
                    (e.kind === "weight" ||
                      (e.kind === "food" && !["nursing", "solids"].includes(e.foodType)))
                      ? `${e.amount} ${e.unit}`
                      : null,
                    pending && "Pending",
                  ]
                    .filter(Boolean)
                    .join(" · ");
                  return (
                    <article className="event-row" key={e.id}>
                      <div className="event-time">
                        {time(e.start)}
                        <small>{local(e.start).format("MMM D")}</small>
                      </div>
                      <span className={`event-icon ${e.kind}`}>
                        <EntryIcon kind={e.kind} />
                      </span>
                      <div className="event-content">
                        <Button className="event-open" onClick={() => setEditor({ ...e })}>
                          <strong>
                            <span className="sr-only">Edit </span>
                            {e.title || entryContent[e.kind].label}
                            {detail(e) && ` · ${detail(e)}`}
                          </strong>
                          {summary && <span>{summary}</span>}
                          <span className="sr-only">
                            {" "}
                            at {time(e.start)}, {local(e.start).format("MMM D")}
                          </span>
                        </Button>
                        {e.notes && <p>{e.notes}</p>}
                        {s?.estimated && (
                          <p className="estimate">Wake-up estimated from feeding. Tap to adjust.</p>
                        )}
                        {interval !== null && (e.kind === "food" || e.kind === "diaper") && (
                          <p className="interval">
                            {duration(interval)} since last {e.kind === "food" ? "feed" : "diaper"}
                            {delta !== undefined &&
                              ` · ${delta > 0 ? "+" : ""}${delta} mL vs last measured feed`}
                          </p>
                        )}
                        <div className="tags">
                          {e.tags.map((t) => (
                            <Button
                              key={t}
                              onClick={() => {
                                setFilters({ ...filters, tag: t });
                                setLimit(30);
                                window.scrollTo(0, 0);
                              }}
                            >
                              #{t}
                            </Button>
                          ))}
                        </div>
                        {pending?.conflict && (
                          <div className="error">
                            {pending.conflict}
                            <Button
                              className="text-button"
                              onClick={() => {
                                if (
                                  window.confirm(
                                    "Discard this phone's pending change and use the latest shared entry?",
                                  )
                                )
                                  void journal.discard(e.id);
                              }}
                            >
                              Use latest shared entry
                            </Button>
                          </div>
                        )}
                      </div>
                      <ChevronRight className="entry-more" aria-hidden="true" size={18} />
                    </article>
                  );
                })
              )}
              {limit < filtered.length && (
                <Button className="text-button" onClick={() => setLimit(limit + 30)}>
                  Show more entries
                </Button>
              )}
            </section>
          </div>
        )}
      </main>
      <nav className="bottom-nav" aria-label="Main navigation">
        <Button
          aria-label="Home"
          title="Home"
          aria-current={!timeline ? "page" : undefined}
          onClick={openHome}
        >
          <House />
        </Button>
        <Button
          aria-label="Timeline"
          title="Timeline"
          aria-current={timeline ? "page" : undefined}
          onClick={() => (timeline ? scrollToTop() : openTimeline())}
        >
          <Timeline />
        </Button>
        <Button
          className="add-trigger"
          aria-label="Add entry"
          aria-haspopup="dialog"
          aria-expanded={menu}
          title="Add entry"
          onClick={() => setMenu(true)}
        >
          <Plus />
        </Button>
      </nav>
      {menu && (
        <Sheet title="Add entry" close={() => setMenu(false)} dismissible>
          <div className="add-list">
            {kinds.map((k) => (
              <Button
                key={k}
                className={k}
                onClick={() => {
                  setMenu(false);
                  create(k);
                }}
              >
                <span className="quick-icon">
                  <EntryIcon kind={k} />
                </span>
                {entryContent[k].label}
                <ChevronRight size={17} />
              </Button>
            ))}
          </div>
        </Sheet>
      )}
      <datalist id="tag-list">
        {tags.map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>
      {editor && (
        <EntryEditor
          zone={zone}
          birthdate={child.birthdate}
          baby={baby}
          event={editor}
          saving={journal.syncing}
          inferredEnd={
            sleepMap.get(editor.id)?.estimated ? sleepMap.get(editor.id)?.end : undefined
          }
          onClose={() => setEditor(null)}
          onSave={save}
        />
      )}
      {settings && (
        <FamilySettings
          zone={zone}
          {...{ member, select, update, logout }}
          currentId={child.id}
          page={settings}
          navigate={setSettings}
          close={() => setSettings(null)}
        />
      )}
      {install && (
        <Sheet
          title="Install Moonberry"
          close={() => setInstall(false)}
          footer={
            prompt && (
              <Button
                className="primary"
                onClick={async () => {
                  await prompt.prompt();
                  await prompt.userChoice;
                  setPrompt(null);
                  setInstall(false);
                }}
              >
                Install Moonberry ↓
              </Button>
            )
          }
        >
          <p>
            Add Moonberry to your home screen for quick access on your phone. Connect to the
            internet to save entries.
          </p>
          {!prompt && (
            <>
              <h3>iPhone</h3>
              <p>Open in Safari, tap Share, then Add to Home Screen.</p>
              <h3>Android</h3>
              <p>Open the browser menu and choose Install app or Add to Home screen.</p>
            </>
          )}
        </Sheet>
      )}
    </div>
  );
}
const emptyFilters = {
  query: "",
  by: "",
  tag: "",
  anyTag: false,
  from: "",
  to: "",
  sleepFilter: "",
};
type TimelineFilters = typeof emptyFilters;

function FilterSheet({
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
  const entries = matchingEntries(draft);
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
            items={[{ value: "", label: "Everyone" }, ...options(authors)]}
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

function WeightTrend({ entries, zone }: { entries: CareEvent[]; zone: string }) {
  const first = entries[0],
    last = entries[entries.length - 1];
  const values = entries.map(weightGrams);
  const min = Math.min(...values),
    max = Math.max(...values);
  const change = weightGrams(last) - weightGrams(first);
  const points = entries.map((e, i) => ({
    x: 10 + (580 * (e.start - first.start)) / (last.start - first.start || 1),
    y: max === min ? 65 : 115 - (100 * (values[i] - min)) / (max - min),
  }));
  const date = (e: CareEvent) => localDate(e.start, zone).format("MMM D, YYYY");
  return (
    <section className="trend">
      <h2>Weight over time</h2>
      <strong>{weightGrams(last) / 1000} kg</strong> · {date(last)}
      {entries.length === 1 ? (
        <p>Add another weight to see the change.</p>
      ) : (
        <>
          <p>
            {change > 0 ? "+" : ""}
            {change} g since {date(first)} · {entries.length} entries
          </p>
          <svg
            role="img"
            aria-label={`Weight from ${values[0]} to ${values.at(-1)} grams, range ${min} to ${max} grams`}
            viewBox="0 0 600 130"
          >
            <polyline
              points={points.map((p) => p.x + "," + p.y).join(" ")}
              fill="none"
              stroke="currentColor"
              strokeWidth="3"
            />
            {points.map((p, i) => (
              <circle key={entries[i].id} cx={p.x} cy={p.y} r="5" fill="currentColor">
                <title>
                  {date(entries[i])} · {values[i]} g
                </title>
              </circle>
            ))}
          </svg>
          <div className="summary-title">
            <span>
              {date(first)} · {values[0]} g
            </span>
            <span>
              {date(last)} · {values.at(-1)} g
            </span>
          </div>
        </>
      )}
    </section>
  );
}
function EntryEditor({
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
  const [entryDay, setEntryDay] = useState(dateInput(event.start).slice(0, 10));
  const [ended, setEnded] = useState(event.end !== null);
  const change = <K extends keyof CareEvent>(key: K, value: CareEvent[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const fields = new FormData(e.currentTarget as HTMLFormElement);
      const enteredStart = String(fields.get("start"));
      const enteredEnd = String(fields.get("end"));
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
            {busy ? "Saving…" : saving ? "Syncing…" : "Save entry"}
          </Button>
        </>
      }
      title={
        <>
          <span className={`quick-icon ${event.kind}`}>
            <EntryIcon kind={event.kind} />
          </span>
          {event.revision ? "Edit" : "Log"} {entryContent[event.kind].label.toLowerCase()}
        </>
      }
    >
      <p className="sheet-intro">
        {baby} · {zone}
      </p>
      <form id="journal-entry" className="entry-form" onSubmit={submit}>
        <label>
          {event.kind === "sleep" ? "Fell asleep at" : "Happened at"}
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
            <div className="choices" role="group" aria-label="Feeding type">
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
            {["breast", "formula", "bottle"].includes(draft.foodType) && (
              <Measurement draft={draft} change={change} />
            )}
            {draft.foodType === "nursing" && (
              <label>
                Side
                <Dropdown
                  label="Side"
                  value={draft.side}
                  change={(v) => change("side", v)}
                  items={[
                    { value: "", label: "Not recorded" },
                    ...options(["Left", "Right", "Both"]),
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
              Fed while asleep
            </label>
          </>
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
                Use as birth weight
              </label>
            )}
          </>
        )}
        {event.kind === "diaper" && (
          <div className="choices" role="group" aria-label="Diaper type">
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
              {event.kind === "sleep" ? "Include wake-up time" : "Record an end time"}
            </label>
            {ended && (
              <label>
                {event.kind === "sleep" ? "Woke up at" : "Ended at"}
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
          <summary>Notes, title & tags</summary>
          <label>
            {event.kind === "food" && draft.foodType === "solids"
              ? "Food or meal"
              : "Title / activity"}
            <Input
              maxLength={120}
              value={draft.title}
              placeholder={
                event.kind === "note" ? "What did you notice?" : "Optional short description"
              }
              onChange={(e) => change("title", e.target.value)}
            />
          </label>
          <label>
            Notes
            <textarea
              rows={3}
              maxLength={5000}
              value={draft.notes}
              placeholder="Anything you'd like to remember…"
              onChange={(e) => change("notes", e.target.value)}
            />
          </label>
          <label>
            Tags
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
            <summary>Entry history</summary>
            <p className="small">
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
            onClick={async () => {
              if (
                !window.confirm(
                  "Delete this entry? Related estimated wake-ups will be recalculated.",
                )
              )
                return;
              setBusy(true);
              try {
                await onSave({ ...draft, deleted: true });
              } catch (err) {
                setError(err instanceof Error ? err.message : "Could not delete");
              }
              setBusy(false);
            }}
          >
            Delete entry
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
    <div className="form-grid">
      <label>
        {weight ? "Weight" : "Milk amount"}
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
        Unit
        <Dropdown
          label="Unit"
          value={draft.unit}
          change={(v) => change("unit", v)}
          items={options(weight ? ["kg", "g"] : ["mL", "fl oz"])}
        />
      </label>
    </div>
  );
}
