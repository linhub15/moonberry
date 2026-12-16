import assert from "node:assert/strict";
import { randomBytes, createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const config = parseEnv(readFileSync(".env", "utf8"));
const origin = "http://localhost:3000";
const resource = origin + "/mcp";
const cookies = (r) =>
  r.headers
    .getSetCookie()
    .map((v) => v.split(";")[0])
    .join("; ");
async function check(path, opts = {}, status = 200) {
  const response = await fetch(origin + path, { redirect: "manual", ...opts });
  if (response.status !== status) {
    const text = await response.text();
    throw new Error(
      path.split("?")[0] +
        " HTTP " +
        response.status +
        " expected " +
        status +
        " " +
        (text.match(/const error = \{"message":"([^"]+)/)?.[1] ?? ""),
    );
  }
  return response;
}
const json = (data) => ({
  method: "POST",
  headers: { Origin: origin, "Content-Type": "application/json" },
  body: JSON.stringify(data),
});
const post = (data, cookie = "") => ({
  method: "POST",
  headers: { Origin: origin, Cookie: cookie },
  body: new URLSearchParams(data),
});
const challenge = await check("/mcp", {}, 401);
const requested = challenge.headers.get("www-authenticate")?.match(/\bscope="([^"]+)"/)?.[1];
assert.equal(requested, "journal:read journal:write");
const metadata = await (await check("/.well-known/oauth-protected-resource/mcp")).json();
assert.equal(metadata.resource, resource);
assert.deepEqual(metadata.scopes_supported, requested.split(" "));
const issuer = await (await check("/.well-known/oauth-authorization-server")).json();
assert.deepEqual(issuer.scopes_supported, metadata.scopes_supported);
const login = await check(
  "/api/auth/sign-in/email",
  json({ email: config.PARENT_EMAIL, password: config.LOCAL_PARENT_PASSWORD }),
);
const cookie = cookies(login);
const headers = { Cookie: cookie };
const member = await (await check("/api/family", { headers })).json();
const child = member.children[0].id;
const testName = "Moonberry smoke " + crypto.randomUUID();
const redirect_uri = "http://127.0.0.1:52341/callback";
const { client_id } = await (
  await check(
    "/register",
    json({
      client_name: testName,
      redirect_uris: [redirect_uri],
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
    }),
    201,
  )
).json();
for (const write of [false, true]) {
  const verifier = randomBytes(32).toString("base64url");
  const query = new URLSearchParams({
    client_id,
    redirect_uri,
    resource,
    response_type: "code",
    code_challenge_method: "S256",
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    state: "test",
    scope: requested,
  });
  await check("/authorize?" + query, {}, 303);
  const consent = await check("/authorize?" + query, { headers });
  assert.equal(consent.headers.get("referrer-policy"), "same-origin");
  const html = await consent.text();
  assert.match(html, /<input type="checkbox" name="write">/);
  const handle = html.match(/name="handle" value="([^"]+)/)?.[1];
  assert(handle);
  for (const invalidOrigin of ["null", "https://other.example"]) {
    const invalid = post({ handle, child, allow: "" }, cookie + "; " + cookies(consent));
    invalid.headers.Origin = invalidOrigin;
    await check("/authorize", invalid, 403);
  }
  await check(
    "/authorize",
    post({ handle, child: "invalid", allow: "" }, cookie + "; " + cookies(consent)),
    403,
  );
  const approval = await check(
    "/authorize",
    post(
      { handle, child, timezone: "America/Edmonton", allow: "", ...(write ? { write: "on" } : {}) },
      cookie + "; " + cookies(consent),
    ),
    303,
  );
  const code = new URL(approval.headers.get("location")).searchParams.get("code");
  assert(code);
  const token = await (
    await check(
      "/token",
      post({
        grant_type: "authorization_code",
        code,
        code_verifier: verifier,
        redirect_uri,
        resource,
        client_id,
      }),
    )
  ).json();
  assert.equal(token.scope.includes("journal:write"), write);
  assert(token.refresh_token);
  const refreshed = await (
    await check(
      "/token",
      post({
        grant_type: "refresh_token",
        refresh_token: token.refresh_token,
        resource,
        client_id,
      }),
    )
  ).json();
  assert.equal(refreshed.scope.includes("journal:write"), write);
  const auth = { Authorization: "Bearer " + refreshed.access_token };
  const client = new Client({ name: "moonberry-test", version: "1" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(resource), { requestInit: { headers: auth } }),
  );
  const { tools } = await client.listTools();
  assert.equal(tools.length, write ? 10 : 6);
  for (const name of ["log_event", "start_sleep", "end_sleep", "update_event"]) {
    assert.equal(
      tools.some((tool) => tool.name === name),
      write,
      name,
    );
  }
  const range = {
    from: new Date(Date.now() - 86400000).toISOString(),
    to: new Date().toISOString(),
  };
  for (const name of [
    "get_current_status",
    "list_events",
    "get_daily_summary",
    "get_sleep_report",
    "get_feeding_report",
  ]) {
    const result = await client.callTool({
      name,
      arguments: name === "get_current_status" ? {} : range,
    });
    assert(!result.isError, name);
    assert.equal(JSON.parse(result.content[0].text).timezone, "America/Edmonton");
  }
  const trends = await client.callTool({ name: "get_sleep_trends", arguments: {} });
  assert(!trends.isError);
  const report = JSON.parse(trends.content[0].text).result;
  assert(report.periods.length >= 1 && report.periods.length <= 7);
  assert(!("timeline" in report));
  const notes = "Temporary MCP test " + crypto.randomUUID();
  const create = { kind: "note", notes, requestId: crypto.randomUUID() };
  async function call(name, args) {
    const response = await client.callTool({ name, arguments: args });
    assert(!response.isError, name + " failed");
    const { result } = JSON.parse(response.content[0].text);
    assert.equal(result.status, "saved");
    assert(!result.reviewUrl);
    assert.equal(result.event.source, "mcp");
    return result.event;
  }
  async function rejected(name, args) {
    const result = await client.callTool({ name, arguments: args });
    assert(result.isError, name + " should be rejected");
  }
  async function cleanup(event) {
    assert.equal(event.notes, notes);
    const data = json({
      expectedRevision: event.revision,
      event: {
        ...event,
        start: Date.parse(event.start),
        end: event.end === null ? null : Date.parse(event.end),
        deleted: true,
        mutationId: crypto.randomUUID(),
        foodType: "",
        side: "",
        diaperType: "",
        unit: "",
        amount: null,
      },
    });
    await check("/api/events", {
      ...data,
      headers: {
        ...data.headers,
        ...headers,
        "X-Moonberry-User": member.user_id,
        "X-Moonberry-Child": child,
      },
    });
  }
  if (!write) await rejected("log_event", create);
  else {
    await rejected("end_sleep", { id: crypto.randomUUID(), revision: 1 });
    await rejected("log_event", { kind: "note", notes, start: "2099-12-15T13:30" });
    if (process.env.TEST_WRITE === "1") {
      let note = await call("log_event", create);
      try {
        assert.equal(note.id, create.requestId);
        const retry = await call("log_event", create);
        assert.deepEqual(retry, note);
        await rejected("log_event", { ...create, title: "Different entry" });
        const edit = { id: note.id, revision: note.revision, changes: { title: "Edited test" } };
        note = await call("update_event", edit);
        assert.equal(note.revision, 2);
        await rejected("update_event", edit);
        const list = await client.callTool({
          name: "list_events",
          arguments: {
            ...range,
            to: new Date(Date.now() + 1000).toISOString(),
            kind: "note",
            query: notes,
          },
        });
        const entries = JSON.parse(list.content[0].text).result.entries;
        assert.equal(entries.length, 1);
        assert.equal(entries[0].title, "Edited test");
      } finally {
        await cleanup(note);
      }
      let sleep = await call("start_sleep", {
        notes,
        start: "2026-12-15T11:51:45",
        timezone: "America/Resolute",
        requestId: crypto.randomUUID(),
      });
      try {
        const target = { id: sleep.id, revision: sleep.revision };
        await rejected("end_sleep", { ...target, end: "2026-12-15T11:00" });
        sleep = await call("end_sleep", {
          ...target,
          end: "2026-12-15T13:30",
          timezone: "America/Edmonton",
        });
        assert.equal(sleep.end, "2026-12-15T13:30:00.000-06:00");
        assert.equal(sleep.timezone, "America/Resolute");
        assert.equal(sleep.endTimezone, "America/Edmonton");
        await rejected("end_sleep", { ...target, revision: sleep.revision });
      } finally {
        await cleanup(sleep);
      }
      console.log("All four direct writes, retries, local wake time and conflicts passed");
    }
  }
  await client.close();
  const connections = await check("/connections", { headers });
  assert.equal(connections.headers.get("referrer-policy"), "same-origin");
  const page = await connections.text();
  const grant = page
    .split("<form")
    .find((x) => x.includes(testName))
    ?.match(/name="revoke" value="([^"]+)/)?.[1];
  assert(grant);
  await check("/connections", post({ revoke: grant }, cookie), 303);
  await check("/mcp", { headers: auth }, 401);

  console.log(
    write ? "Write permissions and revocation passed" : "Read-only scope and revocation passed",
  );
}
await check("/api/auth/sign-out", { ...json({}), headers: { ...json({}).headers, ...headers } });
