import { createFileRoute } from "@tanstack/react-router";
import { env } from "cloudflare:workers";

import { auth } from "#/lib/auth";
import { babyAge, genders } from "#/lib/child";
import { parent } from "#/lib/family";
import { sendMail } from "#/lib/mail";
import { hashPassword } from "#/lib/password";
import { notify } from "#/lib/realtime";
import { reply } from "#/lib/reply";
import { localDate, namedZone } from "#/lib/time";

const clean = (value: unknown) => (typeof value === "string" ? value.trim() : "");
async function digest(token: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return btoa(String.fromCharCode(...new Uint8Array(bytes)));
}
async function accept(request: Request, body: Record<string, unknown>) {
  const username = clean(body.username).toLowerCase();
  const password = body.password;
  const token = clean(body.token);
  const email = clean(body.email).toLowerCase();
  if (!/^[a-z0-9_.]{3,30}$/.test(username) || username === "admin")
    return reply(
      { error: "Choose another username with 3-30 letters, numbers, dots or underscores." },
      400,
    );
  if (typeof password !== "string" || password.length < 12 || password.length > 128)
    return reply({ error: "Use a password with 12 to 128 characters." }, 400);
  const hash = await digest(token);
  const invalid = () =>
    reply({ error: "Check the invited email or request a fresh invitation." }, 400);
  const match = env.DB.prepare(
    "SELECT id FROM households WHERE invite_hash=? AND invite_email=? AND expires>?",
  );
  const invited = await match.bind(hash, email, Date.now()).first<{ id: string }>();
  if (!invited) return invalid();
  const returning = await env.DB.prepare(
    "SELECT id FROM user WHERE email=? AND NOT EXISTS(SELECT 1 FROM members WHERE user_id=user.id)",
  )
    .bind(email)
    .first<{ id: string }>();
  if (returning) {
    if (!body.rejoin) return reply({ signIn: true });
    const session = await auth.api.getSession({ headers: request.headers });
    if (session?.user.id !== returning.id) return invalid();
    const [joined] = await env.DB.batch([
      env.DB.prepare(`INSERT INTO members(user_id,household_id,role,label)
 SELECT ?,id,invite_role,? FROM households WHERE invite_hash=? AND invite_email=? AND expires>?
 AND (SELECT count(*) FROM members WHERE household_id=households.id)<4
 AND NOT EXISTS(SELECT 1 FROM members WHERE user_id=?)`).bind(
        returning.id,
        username,
        hash,
        email,
        Date.now(),
        returning.id,
      ),
      env.DB.prepare(
        "UPDATE households SET invite_hash=NULL,invite_email=NULL,expires=NULL WHERE invite_hash=? AND EXISTS(SELECT 1 FROM members WHERE household_id=households.id AND user_id=?)",
      ).bind(hash, returning.id),
    ]);
    if (!joined?.meta.changes) return invalid();
    notify(invited.id, "family");
    return reply({ ok: true });
  }
  if (body.rejoin) return invalid();
  const credential = await hashPassword(password);
  const id = crypto.randomUUID();
  const now = Date.now();
  const [created] = await env.DB.batch([
    env.DB.prepare(`INSERT OR IGNORE INTO user(id,name,email,email_verified,username,display_username,created_at,updated_at)
 SELECT ?,?,?,0,?,?,?,? FROM households WHERE invite_hash=? AND invite_email=? AND expires>?
 AND (SELECT count(*) FROM members WHERE household_id=households.id)<4`).bind(
      id,
      username,
      email,
      username,
      username,
      now,
      now,
      hash,
      email,
      now,
    ),
    env.DB.prepare(
      "INSERT INTO account(id,account_id,provider_id,user_id,password,created_at,updated_at) SELECT ?,id,'credential',id,?,?,? FROM user WHERE id=?",
    ).bind(crypto.randomUUID(), credential, now, now, id),
    env.DB.prepare(
      "INSERT INTO members(user_id,household_id,role,label) SELECT user.id,households.id,invite_role,user.name FROM user,households WHERE user.id=? AND invite_hash=?",
    ).bind(id, hash),
    env.DB.prepare(
      "UPDATE households SET invite_hash=NULL,invite_email=NULL,expires=NULL WHERE id=(SELECT household_id FROM members WHERE user_id=?) AND EXISTS(SELECT 1 FROM members WHERE user_id=?)",
    ).bind(id, id),
  ]);
  if (!created) throw new Error("Missing household update result");
  if (created.meta.changes) notify(invited.id, "family");
  return created.meta.changes ? reply({ ok: true }) : invalid();
}
function helperRole(role: unknown) {
  return role === "editor" || role === "viewer";
}
async function invite(email: string, householdId: string, role: unknown) {
  if (!helperRole(role)) return reply({ error: "Choose Viewer or Editor." }, 400);
  if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email) || email.length > 254)
    return reply({ error: "Enter one email address." }, 400);
  if (
    await env.DB.prepare("SELECT 1 FROM user JOIN members ON user.id=members.user_id WHERE email=?")
      .bind(email)
      .first()
  )
    return reply({ error: "That email already belongs to a household." }, 409);
  const token = crypto.randomUUID() + crypto.randomUUID();
  const now = Date.now();
  const result =
    await env.DB.prepare(`UPDATE households SET invite_hash=?,invite_email=?,expires=?,issued=?,invite_role=?
 WHERE id=? AND (issued IS NULL OR issued<=?) AND (SELECT count(*) FROM members WHERE household_id=households.id)<4`)
      .bind(await digest(token), email, now + 86400000, now, role, householdId, now - 60000)
      .run();
  if (!result.meta.changes)
    return reply(
      { error: "Check household membership or wait one minute before sending another invite." },
      429,
    );
  notify(householdId, "family");
  const link = new URL("/login", env.BETTER_AUTH_URL);
  link.hash = token;
  const message =
    "Join my private Moonberry family journal. Use this email address to join within 24 hours. Keep this link private.\n\n" +
    link.href;
  const subject = "Join my Moonberry household";
  if (await sendMail(email, subject, message)) return reply({ sent: true });
  return reply({
    draft:
      "mailto:" +
      encodeURIComponent(email) +
      "?subject=" +
      encodeURIComponent(subject) +
      "&body=" +
      encodeURIComponent(message),
    link: link.href,
  });
}
export const Route = createFileRoute("/api/family")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const member = await parent(request, true);
        return member ? reply(member) : reply({ error: "Sign in as a household member." }, 401);
      },
      POST: async ({ request }) => {
        if (request.headers.get("Origin") !== new URL(request.url).origin) return reply({}, 403);
        const raw = await request.text();
        if (raw.length > 2000) return reply({}, 413);
        let body;
        try {
          body = JSON.parse(raw);
        } catch {
          return reply({}, 400);
        }
        if (!body || typeof body !== "object") return reply({}, 400);
        if (body.action === "accept") return accept(request, body);
        const member = await parent(request);
        if (!member || member.user_id !== body.userId)
          return reply({ error: "Sign in again." }, 403);
        if (body.action === "account") {
          const label = clean(body.label);
          if (!label || label.length > 60) return reply({ error: "Enter your name." }, 400);
          const { timezone: preference = member.timezone } = body;
          const timezone = preference === "" ? null : preference;
          if (timezone !== null && (typeof timezone !== "string" || !namedZone(timezone)))
            return reply({ error: "Choose a valid time zone." }, 400);
          await env.DB.prepare("UPDATE members SET label=?,timezone=? WHERE user_id=?")
            .bind(label, timezone, member.user_id)
            .run();
          notify(member.household_id, "family");
          return reply({ label, timezone });
        }
        if (member.role !== "owner" && member.role !== "partner")
          return reply({ error: "Only parents can manage child profiles." }, 403);
        const combined = body.action === "profile";
        if (combined || body.action === "editChild" || body.action === "addChild") {
          const name = clean(body.child);
          const label = clean(body.label);
          if (!name || name.length > 60) return reply({ error: "Enter a child's name." }, 400);
          const adding = body.action === "addChild";
          const id = adding ? crypto.randomUUID() : clean(body.childId);
          if (combined && (!label || label.length > 60))
            return reply({ error: "Check both names and the selected child." }, 400);
          const current = member.children.find((c) => c.id === id);
          if (!adding && !current)
            return reply({ error: "Choose a child in your household." }, 400);
          const {
            birthdate: rawDate = current?.birthdate ?? null,
            gender: rawGender = current?.gender ?? null,
          } = body;
          const birthdate = rawDate === "" ? null : rawDate;
          const gender = rawGender === "" ? null : rawGender;
          const today = localDate(Date.now(), namedZone(clean(body.timezone)) ?? "UTC").format(
            "YYYY-MM-DD",
          );
          if (birthdate !== null && (typeof birthdate !== "string" || !babyAge(birthdate, today)))
            return reply({ error: "Enter a valid birthdate on or before today." }, 400);
          if (gender !== null && !genders.includes(gender))
            return reply({ error: "Choose a listed gender or leave it blank." }, 400);
          const result = adding
            ? await env.DB.prepare(
                "INSERT OR IGNORE INTO children(id,household_id,name,birthdate,gender) VALUES(?,?,?,?,?)",
              )
                .bind(id, member.household_id, name, birthdate, gender)
                .run()
            : await env.DB.prepare(
                "UPDATE OR IGNORE children SET name=?,birthdate=?,gender=? WHERE id=? AND household_id=?",
              )
                .bind(name, birthdate, gender, id, member.household_id)
                .run();
          if (!result.meta.changes)
            return reply({ error: "Choose a distinct name for each child." }, 409);
          if (combined)
            await env.DB.prepare("UPDATE members SET label=? WHERE user_id=?")
              .bind(label, member.user_id)
              .run();
          notify(member.household_id, "family");
          return reply({ child: { id, name, birthdate, gender } });
        }
        if (member.role !== "owner") return reply({}, 403);
        if (body.action === "access" || body.action === "remove") {
          const target = clean(body.target);
          const where = " WHERE household_id=? AND user_id=? AND role!='owner'";
          const removing = body.action === "remove";
          if (!removing && !helperRole(body.role))
            return reply({ error: "Choose Viewer or Editor." }, 400);
          const result = removing
            ? await env.DB.prepare("DELETE FROM members" + where)
                .bind(member.household_id, target)
                .run()
            : await env.DB.prepare("UPDATE members SET role=?" + where)
                .bind(body.role, member.household_id, target)
                .run();
          if (!result.meta.changes) return reply({ error: "Caregiver unavailable." }, 409);
          notify(member.household_id, "family");
          return reply({ ok: true });
        }
        if (body.action === "cancel") {
          await env.DB.prepare(
            "UPDATE households SET invite_hash=NULL,invite_email=NULL,expires=NULL WHERE id=?",
          )
            .bind(member.household_id)
            .run();
          notify(member.household_id, "family");
          return reply({ ok: true });
        }
        if (body.action === "invite")
          return invite(clean(body.email).toLowerCase(), member.household_id, body.role);
        return reply({}, 400);
      },
    },
  },
});
