import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";

const config = parseEnv(readFileSync(".env", "utf8"));
const origin = process.env.TEST_URL || "http://localhost:3000";
const login = await fetch(`${origin}/api/auth/sign-in/email`, {
  method: "POST",
  headers: { "Content-Type": "application/json", Origin: origin },
  body: JSON.stringify({
    email: config.PARENT_EMAIL,
    password: process.env.TEST_URL ? config.PARENT_PASSWORD : config.LOCAL_PARENT_PASSWORD,
  }),
});
if (!login.ok) {
  console.log(`Login failed: HTTP ${login.status}`);
  process.exit(1);
}
const legacy = await fetch(`${origin}/api/auth/sign-in/username`, {
  method: "POST",
  headers: { "Content-Type": "application/json", Origin: origin },
  body: JSON.stringify({
    username: "admin",
    password: config.ADMIN_PASSWORD || "retired-password",
  }),
});
assert([400, 401, 403].includes(legacy.status), "Legacy login must be disabled");
const cookie = login.headers
  .getSetCookie()
  .map((v) => v.split(";")[0])
  .join("; ");
assert(cookie, "Session cookie required");
const headers = { "Content-Type": "application/json", Origin: origin, Cookie: cookie };
const family = await fetch(`${origin}/api/family`, { headers });
assert.equal(family.status, 200);
const member = await family.json();
assert.equal(member.role, "owner");
headers["X-Moonberry-User"] = member.user_id;
headers["X-Moonberry-Child"] = member.children[0].id;
const journal = await fetch(`${origin}/api/events`, { headers });
assert.equal(journal.status, 200);
console.log("PASS: owner membership and journal access");
const unauthorized = await fetch(`${origin}/api/events`);
assert.equal(unauthorized.status, 401);
const signup = await fetch(`${origin}/api/auth/sign-up/email`, {
  method: "POST",
  headers,
  body: JSON.stringify({
    name: "Blocked",
    email: "blocked@example.com",
    password: "not-a-real-password",
  }),
});
assert(!signup.ok, "Registration must stay disabled");
console.log(
  "PASS: personal email login, signed session, unauthenticated API blocked, public signup disabled",
);
if (process.env.TEST_WRITE === "1") {
  const now = Date.now() - 3600000;
  const e = {
    id: crypto.randomUUID(),
    kind: "note",
    start: now,
    end: null,
    title: "Smoke test",
    notes: "Temporary automated verification",
    tags: ["verification"],
    author: "Test",
    timezone: "UTC",
    foodType: "",
    amount: null,
    unit: "",
    side: "",
    diaperType: "",
    fedAsleep: false,
    deleted: false,
    mutationId: crypto.randomUUID(),
  };
  const save = async (event, expectedRevision) => {
    const r = await fetch(`${origin}/api/events`, {
      method: "POST",
      headers,
      body: JSON.stringify({ event, expectedRevision, caregiver: event.editedBy ?? event.author }),
    });
    return { status: r.status, body: await r.json() };
  };
  const a = await save(e, 0);
  assert.equal(a.status, 200);
  assert.equal(a.body.event.userId, "admin");
  assert.equal(a.body.event.revision, 1);
  const retry = await save(e, 0);
  assert.equal(retry.status, 200);
  assert.equal(retry.body.event.revision, 1);
  const stale = await save({ ...e, mutationId: crypto.randomUUID() }, 0);
  assert.equal(stale.status, 409);
  const cross = await fetch(`${origin}/api/events`, {
    method: "POST",
    headers: { ...headers, Origin: "https://other.invalid" },
    body: JSON.stringify({ event: e, expectedRevision: 1 }),
  });
  assert.equal(cross.status, 403);
  const data = await fetch(`${origin}/api/events?cursor=0`, { headers });
  const history = await data.json();
  assert(history.events.some((v) => v.id === e.id));
  const edited = await save(
    {
      ...a.body.event,
      notes: "Updated by another caregiver",
      editedBy: "Sam",
      mutationId: crypto.randomUUID(),
    },
    1,
  );
  assert.equal(edited.status, 200);
  assert.equal(edited.body.event.author, a.body.event.author);
  assert.equal(edited.body.event.editedBy, a.body.event.author);
  const oldRetry = await save(e, 0);
  assert.equal(oldRetry.status, 200);
  assert.equal(oldRetry.body.event.revision, 2);
  const del = await save(
    { ...edited.body.event, deleted: true, mutationId: crypto.randomUUID() },
    2,
  );
  assert.equal(del.status, 200);
  assert.equal(del.body.event.deleted, true);
  const sleep = {
    ...e,
    id: crypto.randomUUID(),
    kind: "sleep",
    start: Date.now() - 180000,
    title: "Integration sleep",
    mutationId: crypto.randomUUID(),
  };
  const firstSleep = await save(sleep, 0);
  assert.equal(firstSleep.status, 200);
  const overlap = await save(
    {
      ...sleep,
      id: crypto.randomUUID(),
      start: sleep.start + 10000,
      mutationId: crypto.randomUUID(),
    },
    0,
  );
  assert.equal(overlap.status, 400);
  const feed = await save(
    {
      ...e,
      id: crypto.randomUUID(),
      kind: "food",
      foodType: "formula",
      unit: "mL",
      amount: 60,
      start: sleep.start + 60000,
      title: "Integration feed",
      mutationId: crypto.randomUUID(),
    },
    0,
  );
  assert.equal(feed.status, 200);
  const secondSleep = await save(
    {
      ...sleep,
      id: crypto.randomUUID(),
      start: sleep.start + 90000,
      mutationId: crypto.randomUUID(),
    },
    0,
  );
  assert.equal(secondSleep.status, 200);
  for (const item of [firstSleep, secondSleep, feed]) {
    const removed = await save(
      { ...item.body.event, deleted: true, mutationId: crypto.randomUUID() },
      1,
    );
    assert.equal(removed.status, 200);
  }
  console.log("PASS: overlapping sleep blocked, next sleep allowed after a feeding-based wake-up");
  console.log(
    "PASS: event write/read/delete, author attribution, retry deduplication, conflict detection, cross-origin writes blocked",
  );
}
const logout = await fetch(`${origin}/api/auth/sign-out`, { method: "POST", headers, body: "{}" });
assert(logout.ok);
const after = await fetch(`${origin}/api/events`, { headers });
assert.equal(after.status, 401);
console.log("PASS: sign-out revokes the session");
