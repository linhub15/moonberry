import { Button } from "@base-ui/react/button";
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
  Sun,
  SlidersHorizontal,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { AgeGuide } from "#/components/age-guide";
import { Dropdown, Sheet } from "#/components/controls";
import { EntryEditor } from "#/components/entry-editor";
import { categoryOptions, EntryIcon } from "#/components/entry-icon";
import { FamilySettings, type Member, type SettingsPage } from "#/components/family";
import { FilterSheet } from "#/components/filter-sheet";
import { PeriodTrend } from "#/components/period-trend";
import { TimelineEntries } from "#/components/timeline-entries";
import { WeightTrend } from "#/components/weight-trend";
import { useInstall } from "#/hooks/use-install";
import { useJournal } from "#/hooks/use-journal";
import { useJournalHistory, useJournalSummary } from "#/hooks/use-journal-history";
import { useOnline } from "#/hooks/use-online";
import { useTimeline, emptyFilters, type TimelineFilters } from "#/hooks/use-timeline";
import { authClient } from "#/lib/auth_client";
import {
  type CareEvent,
  type Kind,
  csv,
  duration,
  weightGrams,
  validateDraft,
  overlappingSleep,
} from "#/lib/events";
import {
  entryContent,
  kinds,
  navigation,
  diaperCounts,
  loginLabels,
  settingsTitles,
  timelineLabels,
  snapshotWindows,
  homeLabels,
} from "#/lib/labels";
import { watchHousehold } from "#/lib/live-client";
import { journalClock, localDay, namedZone } from "#/lib/time";
declare module "@tanstack/react-router" {
  interface HistoryState {
    moonberryTimeline?: boolean;
  }
}

export const Route = createFileRoute("/")({ component: Journal });
const deviceZone = () => namedZone(Intl.DateTimeFormat().resolvedOptions().timeZone) ?? "UTC";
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
  try {
    if (
      navigator.vibrate &&
      window.matchMedia("(pointer: coarse) and (prefers-reduced-motion: no-preference)").matches
    )
      navigator.vibrate(10);
  } catch {}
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
  useEffect(() => {
    if (id && "serviceWorker" in navigator)
      void navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, [id]);
  const [member, setMember] = useState<Member | null>(null);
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
    const stop = watchHousehold(() => void refresh());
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
          {loginLabels.signIn} to Moonberry <ChevronRight size={18} />
        </Link>
      </main>
    );

  return <FamilyJournal key={member.user_id} member={member} update={updateMember} />;
}
function FamilyJournal({ member, update }: { member: Member; update: (member: Member) => void }) {
  const key = "moonberry-child-" + member.user_id;
  const [selected, setSelected] = useState(() => {
    try {
      return sessionStorage.getItem(key);
    } catch {
      return null;
    }
  });
  function select(id: string) {
    setSelected(id);
    try {
      sessionStorage.setItem(key, id);
    } catch {}
  }
  const child = member.children.find((c) => c.id === selected) ?? member.children[0];
  if (!child)
    return (
      <main className="login-wrap" role="alert">
        No child journal is available.
      </main>
    );
  return <ChildJournal key={child.id} {...{ child, member, select, update }} />;
}
function birthTime(birthdate: string | null, zone: string) {
  return birthdate ? localDay(birthdate, zone).valueOf() : -Infinity;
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
  const [tick, setNow] = useState(Date.now);
  const now = Math.max(tick, journal.receivedAt);
  const online = useOnline();
  useEffect(() => {
    const tick = () => setNow(Date.now());
    let timer: number | undefined;
    function schedule() {
      window.clearInterval(timer);
      if (document.visibilityState === "visible") {
        tick();
        timer = window.setInterval(tick, 15000);
      }
    }
    schedule();
    document.addEventListener("visibilitychange", schedule);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", schedule);
    };
  }, []);
  const zone = namedZone(member.timezone ?? undefined) ?? deviceZone();
  const { local, time } = journalClock(zone);
  const birth = birthTime(child.birthdate, zone);
  const {
    events,
    sleeps,
    sleepMap,
    active,
    latestSleep,
    live,
    lastWeight,
    priorWeight,
    lastFood,
    lastDiaper,
    tags,
  } = useJournalHistory(journal.events, birth);
  const latestWake = latestSleep?.end ?? null;
  const gain =
    lastWeight && priorWeight ? weightGrams(lastWeight) - weightGrams(priorWeight) : null;
  const [timeframe, setTimeframe] = useState<(typeof snapshotWindows)[number]>(snapshotWindows[0]);
  const { stats, topics, age } = useJournalSummary(
    events,
    now,
    birth,
    child.birthdate,
    zone,
    timeframe.days,
  );
  const { last12, last24, snapshot } = stats;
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
  const selectTag = useCallback((tag: string) => {
    setFilters((current) => ({ ...current, tag }));
    setLimit(30);
    window.scrollTo(0, 0);
  }, []);
  function resetFilters() {
    setFilters(emptyFilters);
    setLimit(30);
  }
  function openHome() {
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
  const { matchingEntries, filtered, authors } = useTimeline({
    live,
    sleepMap,
    zone,
    kind,
    filters,
    timeline,
    showFilters,
  });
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
      sleeps.some((s) => s.end === null && !s.incomplete && s.event.start <= event.start)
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
            <span className="grid min-w-0 gap-px leading-heading">
              <span className="child-name truncate">{child.name}</span>
              {age && <span className="text-meta font-body text-muted">{age} old</span>}
            </span>
            <ChevronDown size={18} />
          </Menu.Trigger>
          <Menu.Portal>
            <Menu.Positioner className="options child-menu" align="start" sideOffset={6}>
              <Menu.Popup aria-label={navigation.chooseChild}>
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
                  {settingsTitles.add}
                </Menu.Item>
              </Menu.Popup>
            </Menu.Positioner>
          </Menu.Portal>
        </Menu.Root>
        <div className="header-actions">
          {canInstall && (
            <Button
              className="install-button"
              onClick={() => setInstall(true)}
              aria-label={navigation.installApp}
            >
              <Download size={18} />
              <span>{navigation.install}</span>
            </Button>
          )}
          <Button
            className="avatar"
            onClick={() => setSettings("menu")}
            aria-label={settingsTitles.menu}
          >
            {author ? author.charAt(0).toUpperCase() : "?"}
          </Button>
        </div>
      </header>
      <main>
        <h1 className="sr-only">{timeline ? navigation.timeline : child.name + "’s journal"}</h1>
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
              <Button onClick={() => setNotice("")} aria-label={navigation.dismiss}>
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
                {active ? homeLabels.wokeUp : homeLabels.fellAsleep}
                {active ? <Sun size={17} /> : <EntryIcon kind="sleep" size={17} />}
              </Button>
            </section>
            <div className="snapshot-window">
              <h2 className="text-meta font-control">
                {snapshot.partial ? homeLabels.sinceBirth : timeframe.description}
              </h2>
              <div className="grid grid-cols-3" role="group" aria-label={homeLabels.timeframe}>
                {snapshotWindows.map((option) => (
                  <Button
                    key={option.days}
                    aria-pressed={timeframe.days === option.days}
                    title={option.description}
                    onClick={() => setTimeframe(option)}
                  >
                    <span>{option.label}</span>
                  </Button>
                ))}
              </div>
            </div>
            <div className="snapshots">
              <Button className="snapshot sleep" onClick={() => openTimeline("sleep")}>
                <span className="quick-icon">
                  <EntryIcon kind="sleep" />
                </span>
                <span>
                  <strong>{entryContent.sleep.label}</strong>
                  <span>
                    {snapshot.wakes} {snapshot.wakes === 1 ? "wake-up" : "wake-ups"}
                  </span>
                </span>
                <span className="metric">
                  <span>{duration(snapshot.sleep)}</span>
                  {snapshot.longest > 0 && <small>Longest {duration(snapshot.longest)}</small>}
                </span>
              </Button>
              <Button className="snapshot food" onClick={() => openTimeline("food")}>
                <span className="quick-icon">
                  <EntryIcon kind="food" />
                </span>
                <span>
                  <strong>{entryContent.food.label}</strong>
                  <span>{lastFood ? lastLogged(now - lastFood.start) : homeLabels.noneLogged}</span>
                </span>
                <span className="metric">
                  <span>
                    {snapshot.milkPerHour === null ? homeLabels.noVolume : snapshot.milk + " mL"}
                  </span>
                  <small>
                    {snapshot.feeds} {snapshot.feeds === 1 ? "feed" : "feeds"}
                    {!snapshot.partial &&
                      snapshot.milkPerHour !== null &&
                      " · " + snapshot.milkPerHour.toFixed(1) + " mL/h"}
                  </small>
                </span>
              </Button>
              <Button className="snapshot diaper" onClick={() => openTimeline("diaper")}>
                <span className="quick-icon">
                  <EntryIcon kind="diaper" />
                </span>
                <span>
                  <strong>{entryContent.diaper.label}</strong>
                  <span>
                    {lastDiaper ? lastLogged(now - lastDiaper.start) : homeLabels.noneLogged}
                  </span>
                </span>
                <span className="metric">
                  <span>{diaperCounts(snapshot)}</span>
                  <small>12h · {diaperCounts(last12)}</small>
                </span>
              </Button>
            </div>
            <h2 className="measurement-label">{homeLabels.measurement}</h2>
            <Button className="snapshot weight" onClick={() => openTimeline("weight")}>
              <span className="quick-icon">
                <EntryIcon kind="weight" />
              </span>
              <span>
                <strong>{entryContent.weight.label}</strong>
                <span>
                  {lastWeight ? local(lastWeight.start).format("MMM D") : homeLabels.noMeasurements}
                </span>
              </span>
              {lastWeight ? (
                <span className="metric">
                  {weightGrams(lastWeight) / 1000} kg
                  {gain !== null && priorWeight && (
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
            {guide}
          </div>
        ) : (
          <div className="timeline-view">
            <div className="timeline-controls flex items-center gap-stack">
              <Dropdown
                label={timelineLabels.category}
                value={kind}
                change={(v) => {
                  setLimit(30);
                  setKind(v);
                  setFilters((current) => ({ ...current, sleepFilter: "" }));
                }}
                items={categoryOptions}
              />
              <Button
                className="text-button"
                aria-expanded={showFilters}
                aria-haspopup="dialog"
                onClick={() => setShowFilters(true)}
                aria-label={timelineLabels.filterMenu}
              >
                <SlidersHorizontal size={17} />
                {extraFilters ? timelineLabels.filtered : timelineLabels.filters}
              </Button>
              {extraFilters && (
                <Button className="text-button" onClick={resetFilters}>
                  {timelineLabels.clear}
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
            <section className="timeline min-w-0 self-start">
              {filtered.length === 0 ? (
                <div className="empty">
                  <h2>{timelineLabels.empty}</h2>
                  <p>
                    {extraFilters
                      ? "Try a different search or clear a filter."
                      : "Use the + button to add an entry."}
                  </p>
                </div>
              ) : (
                <TimelineEntries
                  today={local(now).format("YYYY-MM-DD")}
                  entries={filtered}
                  limit={limit}
                  history={events}
                  sleepMap={sleepMap}
                  pending={journal.pending}
                  zone={zone}
                  onEdit={setEditor}
                  onTag={selectTag}
                  onDiscard={journal.discard}
                />
              )}
              {limit < filtered.length && (
                <Button className="text-button" onClick={() => setLimit((current) => current + 30)}>
                  {timelineLabels.more}
                </Button>
              )}
            </section>
          </div>
        )}
      </main>
      <nav className="bottom-nav" aria-label={navigation.main}>
        <Button
          aria-label={navigation.home}
          title={navigation.home}
          aria-current={!timeline ? "page" : undefined}
          onClick={openHome}
        >
          <House />
        </Button>
        <Button
          aria-label={navigation.timeline}
          title={navigation.timeline}
          aria-current={timeline ? "page" : undefined}
          onClick={() => (timeline ? scrollToTop() : openTimeline())}
        >
          <Timeline />
        </Button>
        <Button
          className="add-trigger"
          aria-label={navigation.addEntry}
          aria-haspopup="dialog"
          aria-expanded={menu}
          title={navigation.addEntry}
          onClick={() => setMenu(true)}
        >
          <Plus />
        </Button>
      </nav>
      {menu && (
        <Sheet title={navigation.addEntry} close={() => setMenu(false)} dismissible>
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
          <option key={t} value={t}>
            {t}
          </option>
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
          title={navigation.installTitle}
          close={() => setInstall(false)}
          footer={
            prompt && (
              <Button
                className="primary"
                onClick={() => {
                  void prompt
                    .prompt()
                    .then(() => prompt.userChoice)
                    .then(() => {
                      setPrompt(null);
                      setInstall(false);
                    })
                    .catch(() => setPrompt(null));
                }}
              >
                {navigation.installTitle} ↓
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
