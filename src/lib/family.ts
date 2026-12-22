import "@tanstack/react-start/server-only";
import { env } from "cloudflare:workers";

import { auth } from "./auth";
import type { Child } from "./child";

export async function parent(request: Request, includeCacheKey = false) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return null;
  const member = await memberFor(session.user.id);
  if (!member || !includeCacheKey) return member;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(env.BETTER_AUTH_SECRET),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const scope = JSON.stringify([
    "journal-cache-v1",
    session.session.id,
    member.user_id,
    member.household_id,
  ]);
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(scope));
  return { ...member, cacheKey: btoa(String.fromCharCode(...new Uint8Array(signature))) };
}

export async function memberFor(userId: string) {
  const member = await env.DB.prepare(`SELECT user_id,role,label,timezone,household_id,
 invite_role, CASE WHEN role='owner' AND expires>? THEN invite_email END AS invited
 FROM members JOIN households ON households.id=members.household_id
 WHERE user_id=?`)
    .bind(Date.now(), userId)
    .first<{
      user_id: string;
      role: string;
      label: string;
      timezone: string | null;
      household_id: string;
      invite_role: string;
      invited: string | null;
    }>();
  if (!member) return null;
  const { results: children } = await env.DB.prepare(
    "SELECT id,name,birthdate,gender FROM children WHERE household_id=? ORDER BY rowid",
  )
    .bind(member.household_id)
    .all<Child>();
  const { results: caregivers } = await env.DB.prepare(
    "SELECT user_id,label,role FROM members WHERE household_id=? ORDER BY role='owner' DESC,rowid",
  )
    .bind(member.household_id)
    .all<{ user_id: string; label: string; role: string }>();
  return { ...member, children, caregivers };
}
