import "@tanstack/react-start/server-only";
import { env } from "cloudflare:workers";

import { auth } from "./auth";
import type { Child } from "./child";

export function reply(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export async function parent(request: Request) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (!session) return null;
  return memberFor(session.user.id);
}

export async function memberFor(userId: string) {
  const member = await env.DB.prepare(`SELECT user_id,role,label,timezone,household_id,
 (SELECT label FROM members p WHERE p.household_id=members.household_id AND p.role='owner') AS owner,
 (SELECT label FROM members p WHERE p.household_id=members.household_id AND p.role='partner') AS partner,
 CASE WHEN expires>? THEN invite_email END AS invited
 FROM members JOIN households ON households.id=members.household_id
 WHERE user_id=?`)
    .bind(Date.now(), userId)
    .first<{
      user_id: string;
      role: string;
      label: string;
      timezone: string | null;
      household_id: string;
      owner: string;
      partner: string | null;
      invited: string | null;
    }>();
  if (!member) return null;
  const { results: children } = await env.DB.prepare(
    "SELECT id,name,birthdate,gender FROM children WHERE household_id=? ORDER BY rowid",
  )
    .bind(member.household_id)
    .all<Child>();
  return { ...member, children };
}
