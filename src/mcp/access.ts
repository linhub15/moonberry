import { env } from "cloudflare:workers";

import type { Access } from "../worker";

export const lifetime = 30 * 86400;
export async function activate(access: Access, userId: string, write: boolean) {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM mcp_connections WHERE expires<=?").bind(Date.now()),
    env.DB.prepare(
      "INSERT INTO mcp_connections(id,user_id,child_id,can_write,expires) VALUES(?,?,?,?,?)",
    ).bind(access.connection, userId, access.childId, Number(write), Date.now() + lifetime * 1000),
  ]);
}
export async function active(access: Access, userId: string, write: boolean) {
  return !!(await env.DB.prepare(
    "SELECT 1 FROM mcp_connections WHERE id=? AND user_id=? AND child_id=? AND expires>? AND can_write>=?",
  )
    .bind(access.connection, userId, access.childId, Date.now(), Number(write))
    .first());
}
export async function deactivate(connection: string, userId: string) {
  await env.DB.prepare("DELETE FROM mcp_connections WHERE id=? AND user_id=?")
    .bind(connection, userId)
    .run();
}
