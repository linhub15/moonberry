// Run against a disposable local database with two separately provisioned owners.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";

const origin = "http://localhost:" + Number(process.env.TEST_PORT || 3000);
const config = parseEnv(readFileSync(".env", "utf8"));
async function login(email, password) {
  const res = await fetch(origin + "/api/auth/sign-in/email", {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(res.status, 200);
  const cookie = res.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  const family = await fetch(origin + "/api/family", { headers: { cookie } });
  assert.equal(family.status, 200);
  const member = await family.json();
  return {
    member,
    headers: {
      cookie,
      Origin: origin,
      "Content-Type": "application/json",
      "X-Moonberry-User": member.user_id,
      "X-Moonberry-Child": member.children[0].id,
    },
  };
}
const a = await login(config.PARENT_EMAIL, config.LOCAL_PARENT_PASSWORD);
const b = await login(
  process.env.SECOND_EMAIL,
  readFileSync(process.env.SECOND_PASSWORD_FILE, "utf8").trim(),
);
assert.notEqual(a.member.household_id, b.member.household_id);
const event = {
  id: crypto.randomUUID(),
  mutationId: crypto.randomUUID(),
  start: Date.now(),
  end: null,
  kind: "note",
  title: "Isolation test",
  notes: "",
  tags: [],
  author: "Test",
  timezone: "UTC",
  foodType: "",
  amount: null,
  unit: "",
  side: "",
  diaperType: "",
};
function request(headers, body, path = "/api/events") {
  return fetch(origin + path, {
    headers,
    method: body ? "POST" : "GET",
    body: body ? JSON.stringify(body) : undefined,
  });
}
const write = { event, expectedRevision: 0 };
assert.equal((await request(a.headers, write)).status, 200);
for (const [owner, other] of [
  [a, b],
  [b, a],
]) {
  const childId = other.member.children[0].id;
  assert(!owner.member.children.some((c) => c.id === childId));
  const foreign = { ...owner.headers, "X-Moonberry-Child": childId };
  assert.equal((await request(foreign)).status, 401);
  assert.equal((await request(foreign, write)).status, 401);
  assert.equal(
    (
      await request(
        owner.headers,
        {
          action: "profile",
          userId: owner.member.user_id,
          childId,
          child: "Foreign",
          label: "Test",
        },
        "/api/family",
      )
    ).status,
    400,
  );
}
const history = await (await request(b.headers)).json();
assert(!history.events.some((e) => e.id === event.id));
const collision = await request(b.headers, {
  ...write,
  event: { ...event, title: "Different household" },
});
assert.equal(collision.status, 200);
assert.equal((await collision.json()).event.title, "Different household");
for (const owner of [a, b]) {
  const result = await request(owner.headers, {
    expectedRevision: 1,
    event: { ...event, mutationId: crypto.randomUUID(), deleted: true },
  });
  assert.equal(result.status, 200);
  await request(owner.headers, {}, "/api/auth/sign-out");
}
console.log(
  "PASS: separate families cannot read, write or rename each other's journals. Identical entry and mutation IDs remain independent.",
);
