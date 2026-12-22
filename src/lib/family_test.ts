import { DatabaseSync, type SQLInputValue } from "node:sqlite";

import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { Route } from "../routes/api/family";
import { memberFor } from "./family";

let db: DatabaseSync;
vi.mock("@tanstack/react-start/server-only", () => ({}));
vi.mock("./realtime", () => ({ notify: vi.fn() }));
vi.mock("./auth", () => ({ auth: { api: { getSession: () => ({ user: { id: "me" } }) } } }));
vi.mock("cloudflare:workers", () => ({
  env: {
    DB: {
      prepare: (sql: string) => ({
        bind: (...values: SQLInputValue[]) => ({
          first: () => db.prepare(sql).get(...values),
          all: () => ({ results: db.prepare(sql).all(...values) }),
          run: () => ({ meta: db.prepare(sql).run(...values) }),
        }),
      }),
    },
  },
}));

beforeEach(() => {
  db = new DatabaseSync(":memory:");
  db.exec(`
    CREATE TABLE members(user_id,household_id,role,label,timezone);
    CREATE TABLE households(id,expires,invite_email,invite_role);
    CREATE TABLE children(id,household_id,name,birthdate,gender);
    INSERT INTO households VALUES ('home',NULL,NULL,NULL),('other',NULL,NULL,NULL);
    INSERT INTO members(user_id,household_id,role,label) VALUES ('me','home','partner','Jo'),('owner','home','owner','Sam'),('else','other','owner','Lee');
    INSERT INTO children VALUES ('baby','home','Mia','2026-01-02','Girl'),('another','other','Eva',NULL,NULL);
  `);
});
afterEach(() => db.close());

function submit(fields: Record<string, string>) {
  const request = new Request("http://localhost/api/family", {
    method: "POST",
    headers: { Origin: "http://localhost" },
    body: JSON.stringify({ userId: "me", ...fields }),
  });
  const { POST } = (
    Route.options as unknown as {
      server: { handlers: { POST: (ctx: { request: Request }) => Promise<Response> } };
    }
  ).server.handlers;
  return POST({ request });
}
it("shows both household roles and saves the caregiver name independently", async () => {
  expect(
    (await submit({ action: "account", label: " Alex ", child: "Changed", childId: "baby" }))
      .status,
  ).toBe(200);
  expect(await memberFor("me")).toMatchObject({
    caregivers: [{ label: "Sam" }, { label: "Alex" }],
    label: "Alex",
    children: [{ name: "Mia" }],
  });
  expect((await submit({ action: "account", userId: "owner", label: "Alex" })).status).toBe(403);
  expect((await submit({ action: "account", label: " " })).status).toBe(400);
  expect((await submit({ action: "cancel" })).status).toBe(403);
});
it("edits only the chosen household child and leaves both caregiver names intact", async () => {
  expect(
    (await submit({ action: "editChild", childId: "baby", child: "May", label: "Changed" })).status,
  ).toBe(200);
  expect((await submit({ action: "editChild", childId: "another", child: "May" })).status).toBe(
    400,
  );
  expect(await memberFor("owner")).toMatchObject({
    caregivers: [{ label: "Sam" }, { label: "Jo" }],
    children: [{ name: "May", birthdate: "2026-01-02", gender: "Girl" }],
  });
  expect((await memberFor("else"))?.children[0]?.name).toBe("Eva");
});

it("keeps timezone preferences per caregiver and preserves them for older clients", async () => {
  const account = { action: "account", label: "Jo" };
  expect((await submit({ ...account, timezone: "America/Edmonton" })).status).toBe(200);
  expect((await memberFor("owner"))?.timezone).toBeNull();
  expect((await submit({ ...account, timezone: "Invalid/Zone" })).status).toBe(400);
  await submit(account);
  expect((await memberFor("me"))?.timezone).toBe("America/Edmonton");
  await submit({ ...account, timezone: "" });
  expect((await memberFor("me"))?.timezone).toBeNull();
});
