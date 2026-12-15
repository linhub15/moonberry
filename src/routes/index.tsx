import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";

import { FamilySettings, type Member } from "#/components/family";
import { useJournal } from "#/hooks/use-journal";
import { authClient } from "#/lib/auth_client";
import {
  csv,
  duration,
  detail,
  diaperTypes,
  feedTypes,
  weightGrams,
  kinds,
  labels,
  matches,
  previousInterval,
  sleepViews,
  summarize,
  validateDraft,
  overlappingSleep,
} from "#/lib/events";
import type { CareEvent, Kind } from "#/lib/events";
import { instant, localDate, localDay, namedZone } from "#/lib/time";
export const Route = createFileRoute("/")({ component: Journal });
const icons: Record<Kind, string> = {
  food: "◔",
  weight: "⚖",
  diaper: "♧",
  sleep: "☾",
  burp: "≋",
  activity: "☀",
  note: "✎",
};
const deviceZone = () => namedZone(Intl.DateTimeFormat().resolvedOptions().timeZone) ?? "UTC";
const local = (ms: number) => localDate(ms, deviceZone());
const time = (ms: number) => local(ms).format("h:mm A");
const dateInput = (ms: number) => local(ms).format("YYYY-MM-DDTHH:mm");
function fresh(kind: Kind, author: string): CareEvent {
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
    timezone: deviceZone(),
    foodType: "breast",
    amount: null,
    unit: kind === "weight" ? "kg" : "mL",
    side: "",
    diaperType: "wet",
    fedAsleep: false,
    wasWakeEvidence: false,
  };
}
interface InstallPrompt extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: string }>;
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
    void refresh();
    const timer = setInterval(() => {
      if (!document.hidden) void refresh();
    }, 30000);
    window.addEventListener("focus", refresh);
    return () => {
      alive = false;
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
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
        <Link className="primary" to="/login">
          Sign in to Moonberry <span>↗</span>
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
  const [adding, setAdding] = useState(false);
  const [tab, setTab] = useState("today");
  const author = member.label;
  const baby = child.name;
  const [editor, setEditor] = useState<CareEvent | null>(null);
  const [settings, setSettings] = useState(false);
  const [install, setInstall] = useState(false);
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("");
  const [by, setBy] = useState("");
  const [tag, setTag] = useState("");
  const [anyTag, setAnyTag] = useState(false);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [sleepFilter, setSleepFilter] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    if (notice !== "Entry saved." && notice !== "Entry updated.") return;
    const timeout = setTimeout(() => setNotice(""), 2500);
    return () => clearTimeout(timeout);
  }, [notice]);
  const [now, setNow] = useState(Date.now());
  const [online, setOnline] = useState(true);
  useEffect(() => {
    setOnline(navigator.onLine);
    if ("serviceWorker" in navigator)
      void navigator.serviceWorker.register("/sw.js").catch(() => {});
    const timer = setInterval(() => {
      setNow(Date.now());
      setOnline(navigator.onLine);
    }, 15000);
    const capture = (event: Event) => {
      event.preventDefault();
      setPrompt(event as InstallPrompt);
    };
    window.addEventListener("beforeinstallprompt", capture);
    return () => {
      clearInterval(timer);
      window.removeEventListener("beforeinstallprompt", capture);
    };
  }, []);
  const events = journal.events;
  const sleeps = useMemo(() => sleepViews(events), [events]);
  const sleepMap = new Map(sleeps.map((s) => [s.event.id, s]));
  const active = sleeps.find((s) => s.end === null && !s.incomplete);
  const latestSleep = sleeps.at(-1);
  const latestWake = latestSleep?.end ?? null;
  const live = events.filter((e) => !e.deleted).sort((a, b) => b.start - a.start);
  const lastWeight = live.find((e) => e.kind === "weight");
  const lastFood = live.find((e) => e.kind === "food");
  const lastDiaper = live.find((e) => e.kind === "diaper");
  const startDay = local(now).startOf("day");
  const endDay = startDay.clone().add(1, "day");
  const selectedTags = tag
    .split(",")
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
  const filters = {
    query,
    kind,
    author: by,
    tags: selectedTags,
    anyTag,
    from: from ? localDay(from, deviceZone()).valueOf() : -Infinity,
    to: to ? localDay(to, deviceZone()).endOf("day").valueOf() : Infinity,
  };
  const filtered = live
    .filter((e) => matches(e, filters))
    .filter(
      (e) =>
        !sleepFilter ||
        (sleepFilter === "estimated"
          ? sleepMap.get(e.id)?.estimated
          : sleepMap.get(e.id)?.incomplete),
    );
  const shown =
    tab === "today"
      ? live.filter((e) => e.start >= startDay.valueOf() && e.start < endDay.valueOf())
      : filtered;
  const totals = summarize(events, startDay.valueOf(), endDay.valueOf());
  const authors = [...new Set(live.map((e) => e.author))].sort();
  const tags = [...new Set(live.flatMap((e) => e.tags))].sort();
  function create(k: Kind) {
    if (!author.trim()) {
      setSettings(true);
      setNotice("Add your caregiver name first so we can credit your entries.");
      return;
    }
    setEditor(fresh(k, author));
  }
  async function save(event: CareEvent) {
    const normalized = validateDraft(event);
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
    setEditor(null);
    if (
      event.kind === "food" &&
      !event.fedAsleep &&
      before.some((s) => s.end === null && !s.incomplete && s.event.start <= event.start)
    )
      setNotice(
        `Sleep ended at ${time(event.start)}, estimated from this feeding. Tap the sleep entry to adjust it, or edit the feed and choose Fed while asleep.`,
      );
    else setNotice(previous ? "Entry updated." : "Entry saved.");
  }
  function download() {
    const content =
      `# Moonberry filters: search=${query}; category=${kind}; caregiver=${by}; tags=${tag}; from=${from}; to=${to}; sleep=${sleepFilter}\r\n` +
      csv(filtered, events);
    const url = URL.createObjectURL(new Blob([content], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `moonberry-${baby}-${local(Date.now()).format("YYYY-MM-DD")}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function logout() {
    if (journal.pending.length) {
      setNotice("Sync or resolve pending entries before signing out.");
      return;
    }
    const result = await authClient.signOut();
    if (result.error) {
      setNotice("Could not sign out. Try again.");
      return;
    }

    localStorage.removeItem("moonberry-signed-in");
    window.location.assign("/login");
  }
  return (
    <div className="app-shell">
      <header className="app-header">
        <a href="/" className="brand">
          <span className="brand-mark">☾</span>moonberry
        </a>
        <div className="header-actions">
          <button
            className="icon-button install-button"
            onClick={() => setInstall(true)}
            aria-label="Install app"
          >
            ↓<span> Install</span>
          </button>
          <button
            className="avatar"
            onClick={() => setSettings(true)}
            aria-label="Caregiver settings"
          >
            {author ? author[0].toUpperCase() : "?"}
          </button>
        </div>
      </header>
      <main className="journal-main">
        <div className="greeting">
          <div>
            <span className="eyebrow">{local(now).format("dddd, MMMM D").toUpperCase()}</span>
            <h1>{tab === "today" ? "Today" : tab === "history" ? "History" : "Reports"}</h1>
          </div>
          <button
            className={`sync-status ${!online ? "offline" : ""}`}
            onClick={() => void journal.sync()}
            disabled={journal.syncing}
          >
            {journal.syncing
              ? "↻ Syncing"
              : !online
                ? "◌ Offline"
                : journal.pending.length
                  ? `◌ ${journal.pending.length} pending`
                  : journal.error
                    ? "Retry sync"
                    : "● Synced"}
          </button>
        </div>
        <div className="child-bar">
          <select
            aria-label="Child's journal"
            value={child.id}
            onChange={(e) => select(e.target.value)}
          >
            {member.children.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <button
            className="text-button"
            onClick={() => {
              setAdding(true);
              setSettings(true);
            }}
          >
            + Add child
          </button>
          <p>One journal per child. Other households can’t see your entries.</p>
        </div>
        {journal.pending
          .filter((p) => p.conflict && p.event.deleted)
          .map((p) => (
            <div key={p.event.id} className="notice">
              {p.conflict}
              <button onClick={() => void journal.discard(p.event.id)}>Use shared entry</button>
            </div>
          ))}
        {(notice || journal.error) && (
          <div
            className={notice.startsWith("Entry ") && !journal.error ? "notice success" : "notice"}
            role="status"
          >
            <span>{journal.error || notice}</span>
            <button onClick={() => setNotice("")} aria-label="Dismiss message">
              ×
            </button>
          </div>
        )}
        {tab === "today" && (
          <>
            <div className="today-tools">
              <section className="sleep-banner">
                <div className="sleep-moon">
                  ☾<span>✧</span>
                </div>
                <div className="sleep-copy">
                  <span className="eyebrow">
                    {active
                      ? "SLEEPING"
                      : latestSleep?.incomplete
                        ? "A LITTLE DETAIL MISSING"
                        : "SLEEP"}
                  </span>
                  <h2>
                    {active
                      ? `Asleep for ${duration(now - active.event.start)}`
                      : latestSleep?.incomplete
                        ? "Wake-up time unknown"
                        : latestWake !== null
                          ? `Awake for ${duration(now - latestWake)}`
                          : "No sleep logged"}
                  </h2>
                  <p>
                    {active
                      ? `Since ${time(active.event.start)} · logged by ${active.event.author}`
                      : latestSleep?.incomplete
                        ? "Tap the sleep entry below to fill in the gap."
                        : latestWake !== null
                          ? `Woke at ${time(latestWake)}${latestSleep?.estimated ? " · estimated from feeding" : ""}`
                          : "Start a timer or log a past sleep."}
                  </p>
                </div>
                <button
                  className="sleep-action"
                  disabled={journal.syncing}
                  onClick={() => {
                    if (active)
                      setEditor({
                        ...active.event,
                        end: Date.now(),
                        endTimezone: deviceZone(),
                      });
                    else create("sleep");
                  }}
                >
                  {active ? "Woke up" : "Fell asleep"}
                  <span>↗</span>
                </button>
              </section>
              <section className="quick-section">
                <div className="section-heading">
                  <h2>Quick log</h2>
                  <button
                    className="text-button"
                    onClick={() => {
                      const past = fresh("sleep", author);
                      setEditor({ ...past, end: past.start });
                    }}
                  >
                    + Past sleep
                  </button>
                </div>
                <div className="quick-grid">
                  {kinds
                    .filter((k) => k !== "sleep")
                    .map((k) => (
                      <button key={k} className={`quick-card ${k}`} onClick={() => create(k)}>
                        <span className="quick-icon">{icons[k]}</span>
                        <strong>{labels[k]}</strong>
                        <span className="quick-meta">
                          {k === "food"
                            ? lastFood
                              ? `${duration(now - lastFood.start)} ago`
                              : "Log a feed"
                            : k === "diaper"
                              ? lastDiaper
                                ? `${duration(now - lastDiaper.start)} ago`
                                : "Pee or poo"
                              : k === "weight"
                                ? lastWeight
                                  ? `${lastWeight.amount} ${lastWeight.unit}`
                                  : "kg or g"
                                : ""}
                        </span>
                        <span className="quick-plus">+</span>
                      </button>
                    ))}
                </div>
              </section>
              <section className="daily-summary">
                <div className="summary-title">
                  <span className="eyebrow">TODAY, SO FAR</span>
                  <span className="small">Recorded totals</span>
                </div>
                <div className="stat-grid">
                  <div>
                    <strong>
                      {duration(totals.sleep)}
                      {totals.estimated ? "*" : ""}
                    </strong>
                    <span>sleep logged</span>
                  </div>
                  <div>
                    <strong>{totals.milk} mL</strong>
                    <span>milk measured</span>
                  </div>
                  <div>
                    <strong>{totals.feeds}</strong>
                    <span>feeds</span>
                  </div>
                  <div>
                    <strong>{totals.diapers}</strong>
                    <span>diapers</span>
                  </div>
                </div>
                <p className="breakdown">
                  Breast milk {totals.breast} mL · Formula {totals.formula} mL
                  {totals.unspecified > 0 && ` · Unspecified ${totals.unspecified} mL`} · Nursing{" "}
                  {totals.nursing}
                </p>
                <p className="breakdown">
                  Pee {totals.pee} · Poo {totals.poo} · Mixed diapers count in both
                </p>
                {(totals.estimated || totals.incomplete > 0) && (
                  <p className="small">
                    {totals.estimated ? "* Includes estimated sleep. " : ""}
                    {totals.incomplete > 0
                      ? `${totals.incomplete} open or incomplete session(s) excluded from sleep total.`
                      : ""}
                  </p>
                )}
              </section>
            </div>
          </>
        )}
        {tab !== "today" && (
          <details className="filter-panel">
            <summary>Search, filters & export · {filtered.length} entries</summary>
            <label className="search-label">
              <span>⌕</span>
              <input
                aria-label="Search entries"
                placeholder="Search notes, foods, activities…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <div className="filter-grid">
              <label>
                Category
                <select value={kind} onChange={(e) => setKind(e.target.value)}>
                  <option value="">All moments</option>
                  {kinds.map((k) => (
                    <option value={k} key={k}>
                      {labels[k]}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Logged by
                <select value={by} onChange={(e) => setBy(e.target.value)}>
                  <option value="">Everyone</option>
                  {authors.map((a) => (
                    <option key={a}>{a}</option>
                  ))}
                </select>
              </label>
              <label>
                From
                <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
              </label>
              <label>
                Through
                <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
              </label>
              <label>
                Tags
                <input
                  placeholder="fussy, spit-up"
                  value={tag}
                  onChange={(e) => setTag(e.target.value)}
                  list="tag-list"
                />
              </label>
              <label>
                Sleep details
                <select value={sleepFilter} onChange={(e) => setSleepFilter(e.target.value)}>
                  <option value="">All entries</option>
                  <option value="estimated">Estimated wake-ups</option>
                  <option value="incomplete">Unknown wake-ups</option>
                </select>
              </label>
            </div>
            <label className="checkbox">
              <input
                type="checkbox"
                checked={anyTag}
                onChange={(e) => setAnyTag(e.target.checked)}
              />
              Match any selected tag
            </label>
            <div className="filter-footer">
              <span>{filtered.length} matching entries</span>
              <button className="text-button" onClick={download}>
                Export CSV ↓
              </button>
            </div>
          </details>
        )}
        {tab === "reports" && (
          <section className="report-list">
            <WeightTrend
              edit={setEditor}
              entries={filtered.filter((e) => e.kind === "weight").reverse()}
            />
            <div className="section-heading">
              <h2>Last seven days</h2>
              <span>Current filters</span>
            </div>
            {Array.from({ length: 7 }, (_, i) => {
              const d = startDay.clone().subtract(i, "days");
              const end = d.clone().add(1, "day");
              const s = summarize(
                events,
                d.valueOf(),
                end.valueOf(),
                (e) =>
                  matches(e, filters) &&
                  (!sleepFilter ||
                    (sleepFilter === "estimated"
                      ? sleepMap.get(e.id)?.estimated === true
                      : sleepMap.get(e.id)?.incomplete === true)),
              );
              return (
                <div className="report-row" key={i}>
                  <strong>{d.format("ddd, MMM D")}</strong>
                  <span>
                    ☾ {duration(s.sleep)}
                    {s.estimated ? "*" : ""}
                  </span>
                  <span>
                    {s.feeds} feeds · {s.milk} mL
                  </span>
                  <span>
                    {s.diapers} diapers · {s.pee} pee · {s.poo} poo
                  </span>
                </div>
              );
            })}
            <p className="small">
              * Estimated sleep. Open sessions are excluded. Current filters apply to this overview,
              the detailed list and CSV.
            </p>
          </section>
        )}
        <section className="timeline">
          <div className="section-heading">
            <h2>
              {tab === "today" ? "Today's timeline" : "Your journal"}
              <span className="count">{shown.length}</span>
            </h2>
            {tab === "today" && (
              <button
                className="text-button"
                onClick={() => {
                  setTab("history");
                  window.scrollTo(0, 0);
                }}
              >
                View all ↗
              </button>
            )}
          </div>
          {!journal.loaded ? (
            <p className="empty">Loading your journal…</p>
          ) : shown.length === 0 ? (
            <div className="empty">
              <span>✧</span>
              <h3>
                {tab === "today" ? "A day waiting to be remembered." : "No moments match just yet."}
              </h3>
              <p>
                {tab === "today"
                  ? "Log a feed, a nap, or a little observation. It'll all be here."
                  : "Try a different search or clear a filter."}
              </p>
            </div>
          ) : (
            shown.map((e) => {
              const s = sleepMap.get(e.id);
              const interval = previousInterval(e, events);
              const pending = journal.pending.find((p) => p.event.id === e.id);
              return (
                <article className="event-row" key={e.id}>
                  <div className="event-time">
                    {time(e.start)}
                    {tab !== "today" && <small>{local(e.start).format("MMM D")}</small>}
                  </div>
                  <span className={`event-icon ${e.kind}`}>{icons[e.kind]}</span>
                  <div className="event-content">
                    <button className="event-open" onClick={() => setEditor({ ...e })}>
                      <strong>
                        {e.title || labels[e.kind]}
                        {detail(e) && ` · ${detail(e)}`}
                      </strong>
                      <span>
                        {e.author} ·{" "}
                        {e.kind === "sleep"
                          ? s?.end !== null && s?.end !== undefined
                            ? `${duration(s.end - e.start)}${s.estimated ? " · estimated" : ""}`
                            : s?.incomplete
                              ? "Wake-up unknown"
                              : "Sleeping"
                          : e.end !== null
                            ? duration(e.end - e.start)
                            : "Logged"}
                        {e.amount !== null &&
                        (e.kind === "weight" ||
                          (e.kind === "food" && !["nursing", "solids"].includes(e.foodType)))
                          ? ` · ${e.amount} ${e.unit}`
                          : ""}
                        {pending ? " · pending" : ""}
                      </span>
                    </button>
                    {e.notes && <p>{e.notes}</p>}
                    {s?.estimated && (
                      <p className="estimate">
                        Wake-up estimated at {time(s.end!)} from {s.source?.author}'s feeding. Tap
                        to adjust.
                      </p>
                    )}
                    {interval !== null && (e.kind === "food" || e.kind === "diaper") && (
                      <p className="interval">
                        {duration(interval)} since previous {labels[e.kind].toLowerCase()} entry
                      </p>
                    )}
                    <div className="tags">
                      {e.tags.map((t) => (
                        <button
                          key={t}
                          onClick={() => {
                            setTag(t);
                            setTab("history");
                          }}
                        >
                          #{t}
                        </button>
                      ))}
                    </div>
                    {pending?.conflict && (
                      <div className="error">
                        {pending.conflict}
                        <button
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
                        </button>
                      </div>
                    )}
                  </div>
                  <button
                    className="entry-more"
                    onClick={() => setEditor({ ...e })}
                    aria-label={`Edit ${labels[e.kind]} at ${time(e.start)}`}
                  >
                    ↗
                  </button>
                </article>
              );
            })
          )}
        </section>
        <footer className="journal-footer">
          Made for your family's everyday. <span>☾</span>
        </footer>
      </main>
      <nav className="bottom-nav" aria-label="Main navigation">
        {[
          ["today", "◷", "Today"],
          ["history", "☷", "History"],
          ["reports", "▥", "Reports"],
        ].map(([id, icon, label]) => (
          <button
            key={id}
            className={tab === id ? "active" : ""}
            onClick={() => {
              setTab(id);
              window.scrollTo(0, 0);
            }}
          >
            <span>{icon}</span>
            {label}
          </button>
        ))}
      </nav>
      <datalist id="tag-list">
        {tags.map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>
      {editor && (
        <EntryEditor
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
        <div className="modal-backdrop">
          <section
            className="sheet small-sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="settings-title"
          >
            <button
              className="close"
              onClick={() => {
                setSettings(false);
                setAdding(false);
              }}
              aria-label="Close settings"
            >
              ×
            </button>
            <span className="eyebrow">YOUR LITTLE CORNER</span>
            <h2 id="settings-title">{adding ? "Add a child" : "Household settings"}</h2>
            <FamilySettings
              {...{ member, child, adding, select, update }}
              close={() => {
                setSettings(false);
                setAdding(false);
              }}
            />
            {!adding && (
              <a className="text-button" href="/connections">
                Connected apps
              </a>
            )}
            <button className="text-button danger" onClick={() => void logout()}>
              Sign out of this device
            </button>
          </section>
        </div>
      )}
      {install && (
        <div className="modal-backdrop">
          <section
            className="sheet small-sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby="install-title"
          >
            <button
              className="close"
              onClick={() => setInstall(false)}
              aria-label="Close installation instructions"
            >
              ×
            </button>
            <span className="brand-mark">☾</span>
            <h2 id="install-title">A home for the little moments.</h2>
            <p>
              Add Moonberry to your home screen for quick access on your phone. Connect to the
              internet to save entries.
            </p>
            {prompt ? (
              <button
                className="primary"
                onClick={async () => {
                  await prompt.prompt();
                  await prompt.userChoice;
                  setPrompt(null);
                  setInstall(false);
                }}
              >
                Install Moonberry ↓
              </button>
            ) : (
              <>
                <h3>iPhone</h3>
                <p>Open in Safari, tap Share, then Add to Home Screen.</p>
                <h3>Android</h3>
                <p>Open the browser menu and choose Install app or Add to Home screen.</p>
              </>
            )}
            <p className="small">Already installed? You're ready to go.</p>
          </section>
        </div>
      )}
    </div>
  );
}
function WeightTrend({ entries, edit }: { entries: CareEvent[]; edit: (e: CareEvent) => void }) {
  const first = entries[0],
    last = entries.at(-1);
  const heading = (
    <div className="section-heading">
      <h2>Weight over time</h2>
      <span>Current filters</span>
    </div>
  );
  if (!last)
    return (
      <>
        {heading}
        <p>No weights in this view.</p>
      </>
    );
  const values = entries.map(weightGrams);
  const min = Math.min(...values),
    max = Math.max(...values);
  const change = weightGrams(last) - weightGrams(first);
  const points = entries.map((e, i) => ({
    x: 10 + (580 * (e.start - first.start)) / (last.start - first.start || 1),
    y: max === min ? 65 : 115 - (100 * (values[i] - min)) / (max - min),
  }));
  const date = (e: CareEvent) => local(e.start).format("MMM D, YYYY");
  return (
    <section className="trend">
      {heading}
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
          <details>
            <summary>View measurements</summary>
            {entries
              .slice()
              .reverse()
              .map((e) => (
                <button className="measurement-row" key={e.id} onClick={() => edit(e)}>
                  <span>
                    {date(e)} · {time(e.start)}
                  </span>
                  <span>
                    {e.amount} {e.unit} ↗
                  </span>
                </button>
              ))}
          </details>
        </>
      )}
    </section>
  );
}
function EntryEditor({
  baby,
  event,
  saving,
  inferredEnd,
  onClose,
  onSave,
}: {
  baby: string;
  event: CareEvent;
  saving: boolean;
  inferredEnd?: number | null;
  onClose: () => void;
  onSave: (e: CareEvent) => Promise<void>;
}) {
  const [draft, setDraft] = useState(event);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [ended, setEnded] = useState(event.end !== null);
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", key);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", key);
    };
  }, [onClose]);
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
      const zone = deviceZone();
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
        tags: draft.tags.map((t) => t.trim()).filter(Boolean),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save. Try again.");
    }
    setBusy(false);
  }
  return (
    <div className="modal-backdrop">
      <section className="sheet" role="dialog" aria-modal="true" aria-labelledby="entry-title">
        <div className="sheet-handle" />
        <button className="close" onClick={onClose} aria-label="Close entry">
          ×
        </button>
        <span className={`quick-icon ${event.kind}`}>{icons[event.kind]}</span>
        <h2 id="entry-title">
          {event.revision ? "Edit" : "Log"} {labels[event.kind].toLowerCase()}
        </h2>
        <p className="sheet-intro">
          For {baby} · Local time ({deviceZone()})
        </p>
        <form onSubmit={submit}>
          <label>
            {event.kind === "sleep" ? "Fell asleep at" : "Happened at"}
            <input
              type="datetime-local"
              name="start"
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
                    <button
                      type="button"
                      key={id}
                      aria-pressed={draft.foodType === id}
                      onClick={() => change("foodType", id)}
                    >
                      {name}
                    </button>
                  ))}
              </div>
              {["breast", "formula", "bottle"].includes(draft.foodType) && (
                <Measurement draft={draft} change={change} />
              )}
              {draft.foodType === "nursing" && (
                <label>
                  Side
                  <select value={draft.side} onChange={(e) => change("side", e.target.value)}>
                    <option value="">Not recorded</option>
                    <option>Left</option>
                    <option>Right</option>
                    <option>Both</option>
                  </select>
                </label>
              )}
              <label className="checkbox">
                <input
                  type="checkbox"
                  checked={draft.fedAsleep}
                  onChange={(e) => change("fedAsleep", e.target.checked)}
                />
                Fed while asleep (keep sleep running)
              </label>
            </>
          )}
          {event.kind === "weight" && <Measurement draft={draft} change={change} />}
          {event.kind === "diaper" && (
            <div className="choices" role="group" aria-label="Diaper type">
              {Object.entries(diaperTypes).map(([id, name]) => (
                <button
                  type="button"
                  key={id}
                  aria-pressed={draft.diaperType === id}
                  onClick={() => change("diaperType", id)}
                >
                  {name}
                </button>
              ))}
            </div>
          )}
          {(event.kind === "sleep" || event.kind === "food" || event.kind === "activity") && (
            <>
              <label className="checkbox">
                <input
                  type="checkbox"
                  checked={ended}
                  onChange={(e) => {
                    setEnded(e.target.checked);
                    if (e.target.checked && draft.end === null)
                      change("end", Math.max(draft.start, inferredEnd ?? Date.now()));
                  }}
                />
                {event.kind === "sleep" ? "Already awake? Add wake-up time" : "Record an end time"}
              </label>
              {ended && (
                <label>
                  {event.kind === "sleep" ? "Woke up at" : "Ended at"}
                  <input
                    type="datetime-local"
                    name="end"
                    required
                    defaultValue={dateInput(draft.end ?? draft.start)}
                  />
                </label>
              )}
              {inferredEnd && !ended && (
                <p className="estimate">
                  Wake-up currently estimated at {time(inferredEnd)} from feeding. Check the box
                  above to correct it.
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
              <input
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
              <input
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
            <p className="small">
              Originally logged by {event.author} at{" "}
              {local(event.createdAt).format("MMM D, YYYY h:mm A")}. Last edited by {event.editedBy}
              {event.source === "mcp" ? " via a connected app" : ""} at{" "}
              {local(event.updatedAt).format("MMM D, YYYY h:mm A")}.
            </p>
          )}
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <button className="primary" disabled={busy || saving}>
            {busy ? "Saving…" : saving ? "Syncing…" : "Save entry"}
            <span>✓</span>
          </button>
          {event.revision > 0 && (
            <button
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
            </button>
          )}
        </form>
      </section>
    </div>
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
        <input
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
        <select value={draft.unit} onChange={(e) => change("unit", e.target.value)}>
          {(weight ? ["kg", "g"] : ["mL", "fl oz"]).map((u) => (
            <option key={u}>{u}</option>
          ))}
        </select>
      </label>
    </div>
  );
}
