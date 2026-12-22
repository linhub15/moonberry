import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync, type SQLInputValue } from "node:sqlite";

import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { Route as events } from "../routes/api/events";
import { Route as family } from "../routes/api/family";

let db: DatabaseSync;
let currentUser: string | null;
vi.mock("@tanstack/react-start/server-only", () => ({}));
vi.mock("./realtime", () => ({ notify: vi.fn() }));
vi.mock("./auth", () => ({
  auth: {
    api: {
      getSession: ({ headers }: { headers: Headers }) => {
        const id = headers.get("test-user") ?? currentUser;
        return id ? { user: { id }, session: { id: "fake" } } : null;
      },
    },
  },
}));
vi.mock("cloudflare:workers", () => ({
  env: {
    BETTER_AUTH_SECRET: "test",
    BETTER_AUTH_URL: "http://localhost",
    DB: {
      batch: (queries: { all: () => unknown }[]) => queries.map((q) => q.all()),
      prepare: (sql: string) => ({
        bind: (...values: SQLInputValue[]) => ({
          first: () => db.prepare(sql).get(...values),
          all: () =>
            sql.trimStart().startsWith("SELECT")
              ? { results: db.prepare(sql).all(...values) }
              : { meta: db.prepare(sql).run(...values) },
          run: () => ({ meta: db.prepare(sql).run(...values) }),
        }),
      }),
    },
  },
}));

beforeEach(() => {
  db = new DatabaseSync(":memory:");
  currentUser = "admin";
  for (const file of readdirSync("migrations")
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    db.exec(readFileSync("migrations/" + file, "utf8"));
    if (file.startsWith("0001"))
      db.exec(
        "INSERT INTO user(id,name,email,created_at,updated_at) VALUES('admin','Owner','owner@example.com',1,1)",
      );
  }
});
afterEach(() => db.close());
const entry = {
  kind: "note",
  title: "test",
  notes: "",
  tags: [],
  start: 1700000000000,
  end: null,
  author: "A",
  timezone: "UTC",
  foodType: "",
  diaperType: "",
  unit: "",
  side: "",
  revision: 1,
  deleted: false,
};
type Handler = (ctx: { request: Request }) => Promise<Response>;
function routeHandlers(route: typeof family | typeof events) {
  return (route.options as unknown as { server: { handlers: { GET: Handler; POST: Handler } } })
    .server.handlers;
}
const handlers = routeHandlers(events);

it("profiles authenticated route work against a synthetic 600-entry journal", async () => {
  const insert = db.prepare("INSERT INTO journal_events VALUES('original',?,?,1,0)");
  for (let i = 0; i < 600; i++) {
    const id = crypto.randomUUID();
    insert.run(id, JSON.stringify({ ...entry, id, kind: i % 3 ? "note" : "food" }));
  }
  const headers = {
    "X-Moonberry-Child": "original",
    "X-Moonberry-User": "admin",
    Origin: "http://localhost",
  };
  for (const path of ["family", "events?snapshot=1", "events?cursor=600", "events"]) {
    const method = path === "events" ? "POST" : "GET";
    const route = path === "family" ? family : events;

    const handler = routeHandlers(route)[method];
    const request = () =>
      new Request("http://localhost/api/" + path, {
        headers,
        method,
        body:
          method === "POST"
            ? JSON.stringify({
                event: { ...entry, id: crypto.randomUUID(), mutationId: crypto.randomUUID() },
                expectedRevision: 0,
              })
            : undefined,
      });
    const run = () => handler({ request: request() });
    for (let i = 0; i < 5; i++) expect((await run()).status).toBe(200);
    const samples = [];
    for (let i = 0; i < 7; i++) {
      const cpu = process.cpuUsage();
      for (let j = 0; j < 30; j++) await run();
      const { user, system } = process.cpuUsage(cpu);
      samples.push((user + system) / 30);
    }
    console.log(
      method,
      path,
      "median CPU us/request",
      Math.round(samples.sort((a, b) => a - b)[3]!),
    );
  }
});

it("accepts one of two competing revisions and rejects expired and unrelated sessions", async () => {
  db.exec(`
 INSERT INTO user(id,name,email,created_at,updated_at) VALUES ('partner','Jo','jo@example.com',1,1),('visitor','Lu','lu@example.com',1,1);
 INSERT INTO households(id) VALUES('elsewhere');
 INSERT INTO members(user_id,household_id,role,label) VALUES('partner','original','partner','Jo'),('visitor','elsewhere','owner','Lu');
 `);
  const id = crypto.randomUUID();
  function save(user: string, revision: number) {
    const request = new Request("http://localhost/api/events", {
      method: "POST",
      headers: {
        Origin: "http://localhost",
        "test-user": user,
        "X-Moonberry-User": user,
        "X-Moonberry-Child": "original",
      },
      body: JSON.stringify({
        event: { ...entry, id, title: user, mutationId: crypto.randomUUID() },
        expectedRevision: revision,
      }),
    });
    return handlers.POST({ request });
  }
  expect((await save("admin", 0)).status).toBe(200);
  const edits = await Promise.all([save("admin", 1), save("partner", 1)]);
  expect(edits.map((r) => r.status).sort((a, b) => a - b)).toEqual([200, 409]);
  expect((await save("visitor", 2)).status).toBe(401);
  currentUser = null;
  const request = new Request("http://localhost/api/events", {
    headers: { "X-Moonberry-User": "admin", "X-Moonberry-Child": "original" },
  });
  expect((await handlers.GET({ request })).status).toBe(401);
  expect(db.prepare("SELECT COUNT(*) AS count FROM journal_changes").get()?.count).toBe(2);
});

it("keeps storage failures separate from invalid input and omits sensitive details", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const send = (event: unknown) =>
    handlers.POST({
      request: new Request("http://localhost/api/events", {
        method: "POST",
        headers: {
          Origin: "http://localhost",
          "X-Moonberry-User": "admin",
          "X-Moonberry-Child": "original",
        },
        body: JSON.stringify({ event, expectedRevision: 0 }),
      }),
    });
  try {
    expect((await send({})).status).toBe(400);
    expect(warn).not.toHaveBeenCalled();
    db.exec(
      "CREATE TRIGGER fail BEFORE INSERT ON journal_events BEGIN SELECT RAISE(ABORT, 'sensitive detail'); END",
    );
    const response = await send({
      ...entry,
      id: crypto.randomUUID(),
      mutationId: crypto.randomUUID(),
    });
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: "Could not save entry. Please retry." });
    expect(warn.mock.calls).toEqual([["Journal save failed"]]);
  } finally {
    warn.mockRestore();
  }
});

it("limits membership to four and applies permission changes to signed-in caregivers", async () => {
  const post = (action: string, fields: Record<string, string> = {}, userId = "admin") =>
    routeHandlers(family).POST({
      request: new Request("http://localhost/api/family", {
        method: "POST",
        headers: { Origin: "http://localhost", "test-user": userId },
        body: JSON.stringify({ action, userId, ...fields }),
      }),
    });
  async function invitation(username: string, role: string) {
    db.exec("UPDATE households SET issued=NULL");
    const email = username + "@example.com";
    const invite = await post("invite", { role, email });
    expect(invite.status).toBe(200);
    const token = new URL((await invite.json()).link).hash.slice(1);
    const fields = { username, email, password: "test-password", token, role: "owner" };
    return fields;
  }
  async function join(username: string, role: string) {
    const fields = await invitation(username, role);
    expect((await post("accept", fields)).status).toBe(200);
    expect((await post("accept", fields)).status).toBe(400);
    return String(db.prepare("SELECT id FROM user WHERE username=?").get(username)?.id);
  }
  const target = await join("helper", "viewer");
  await join("second", "editor");
  await join("third", "viewer");
  db.exec("UPDATE households SET issued=NULL");
  expect((await post("invite", { email: "extra@example.com", role: "viewer" })).status).toBe(429);
  const headers = {
    Origin: "http://localhost",
    "test-user": target,
    "X-Moonberry-User": target,
    "X-Moonberry-Child": "original",
  };
  const save = () =>
    handlers.POST({
      request: new Request("http://localhost/api/events", {
        method: "POST",
        headers,
        body: JSON.stringify({
          event: { ...entry, id: crypto.randomUUID(), mutationId: crypto.randomUUID() },
          expectedRevision: 0,
        }),
      }),
    });
  const read = () =>
    handlers.GET({ request: new Request("http://localhost/api/events", { headers }) });
  expect((await read()).status).toBe(200);
  expect((await save()).status).toBe(403);
  expect((await post("access", { target, role: "editor" }, target)).status).toBe(403);
  expect((await post("access", { target, role: "owner" })).status).toBe(400);
  expect((await post("access", { target, role: "editor" })).status).toBe(200);
  expect((await save()).status).toBe(200);
  expect((await post("addChild", { child: "New" }, target)).status).toBe(403);
  expect((await post("remove", { target: "admin" })).status).toBe(409);
  expect((await post("remove", { target })).status).toBe(200);
  expect((await read()).status).toBe(401);
  const fields = await invitation("helper", "viewer");
  expect(await (await post("accept", fields)).json()).toEqual({ signIn: true });
  const rejoin = { ...fields, rejoin: "yes" };
  expect((await post("accept", rejoin)).status).toBe(400);
  expect((await post("accept", rejoin, target)).status).toBe(200);
  expect((await save()).status).toBe(403);
});
