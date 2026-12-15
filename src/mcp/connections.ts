import { AuthorizationError, type GrantSummary } from "@cloudflare/workers-oauth-provider";

import { labels, feedTypes, diaperTypes, type EventDraft } from "../lib/events";
import { parent } from "../lib/family";
import { saveEvent } from "../lib/journal";
import { localDate, namedZone } from "../lib/time";
import type { Access, Bindings } from "../worker";
import { activate, active, deactivate } from "./access";

export type Proposal = Access & {
  userId: string;
  event: EventDraft;
  expectedRevision: number;
  expires: number;
};
function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
function page(title: string, body: string, headers = new Headers(), status = 200) {
  const nonce = crypto.randomUUID();
  headers.set("Content-Type", "text/html; charset=utf-8");
  headers.set("Cache-Control", "no-store");
  // "no-referrer" also turns the Origin of browser form POSTs into "null".
  headers.set("Referrer-Policy", "same-origin");
  headers.set(
    "Content-Security-Policy",
    `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'`,
  );
  return new Response(
    `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title} | Moonberry</title><style>
  body{background:#f7f4fb;color:#332843;font:17px/1.55 system-ui;margin:6vh auto;max-width:30rem;padding:1rem;overflow-wrap:anywhere}
  main{background:white;border-radius:24px;padding:1.5rem} h1{font-size:1.6rem}form,p{margin:1rem 0}
  button,select{font:inherit;border:1px solid #745591;border-radius:12px;padding:.55rem .85rem;margin:.35rem 0;background:white;color:#624580}
  button.primary{background:#684787;color:white}a,b{color:#684787}label{display:block;margin:.8rem 0}dt{font-size:.8rem;font-weight:600;color:#684787}dd{white-space:pre-wrap;margin:0 0 .6rem}
  </style><main><b>☾ moonberry</b><h1>${title}</h1>${body}</main><script nonce="${nonce}">
    const zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
    const input=document.querySelector('input[name="timezone"]');
    if(input)input.value=zone;
    const label=document.querySelector('#zone');
    if(label)label.textContent=zone;
    const review=document.querySelector('#review-zone');
    if(review && zone && zone!==review.textContent){
      const target=new URL(location.href);
      if(target.searchParams.get('tz')!==zone){
        target.searchParams.set('tz',zone);
        location.replace(target.href);
      }
    }
  </script></html>`,
    { headers, status },
  );
}
function redirect(location: string, headers = new Headers()) {
  headers.set("Location", location);
  headers.set("Cache-Control", "no-store");
  return new Response(null, { headers, status: 303 });
}
export async function connections(req: Request, env: Bindings) {
  const url = new URL(req.url);
  if (!["/authorize", "/connections"].includes(url.pathname))
    return new Response(null, { status: 404 });
  if (!["GET", "POST"].includes(req.method)) return new Response(null, { status: 405 });
  if (req.method === "POST" && req.headers.get("Origin") !== url.origin)
    return new Response(null, { status: 403 });
  const who = await parent(req);
  if (!who) return redirect("/login?next=" + encodeURIComponent(url.pathname + url.search));
  const oauth = env.OAUTH_PROVIDER;
  if (Number(req.headers.get("content-length")) > 8192) return new Response(null, { status: 413 });
  const form = req.method === "POST" ? await req.clone().formData() : null;
  const child = (id: unknown) => who.children.find((c) => c.id === id);
  if (url.pathname === "/authorize") {
    try {
      if (!form) {
        const auth = await oauth.parseAuthRequest(req);
        if (auth.codeChallengeMethod !== "S256" || !auth.codeChallenge)
          return new Response("S256 PKCE required", { status: 400 });
        const info = await oauth.describeConsent(auth);
        const { handle, headers } = await oauth.beginConsent(auth);
        return page(
          "Connect an app",
          `<p>Signed in as ${escapeHtml(who.label)}. <strong>${escapeHtml(info.clientName)}</strong> wants to read the selected child's entire journal, including private notes, for up to 30 days.</p>
        <p>Only continue if you started this connection and trust this callback address. App names are self-reported.</p><code>${escapeHtml(info.redirectUri)}</code>
        <form method="post" action="/authorize"><input type="hidden" name="handle" value="${escapeHtml(handle)}">
        <input type="hidden" name="timezone"><small>Local time zone · <span id="zone">Use journal history</span></small>
        <label>Journal <select name="child">${who.children.map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`).join("")}</select></label>
        ${!auth.scope.length || auth.scope.includes("journal:write") ? '<label><input type="checkbox" name="write"> Allow proposed changes. Each change needs your approval in Moonberry.</label>' : ""}
        <button name="deny">Cancel</button> <button class="primary" name="allow">Connect</button></form>`,
          headers,
        );
      }
      const handle = String(form.get("handle"));
      if (!form.has("allow")) {
        const denied = await oauth.denyConsent(req, handle);
        return redirect(denied.redirectTo, denied.headers);
      }
      const selected = child(form.get("child"));
      if (!selected) return new Response(null, { status: 403 });
      const { request, headers } = await oauth.approveConsent(req, handle);
      const scope = ["journal:read"];
      if (form.has("write") && (!request.scope.length || request.scope.includes("journal:write")))
        scope.push("journal:write");
      const props = {
        childId: selected.id,
        connection: crypto.randomUUID(),
        timezone: namedZone(String(form.get("timezone") ?? "")),
      };
      const { redirectTo } = await oauth.completeAuthorization({
        request,
        userId: who.user_id,
        scope,
        props,
        metadata: { ...props, name: (await oauth.describeConsent(request)).clientName },
        revokeExistingGrants: false,
      });
      await activate(props, who.user_id, scope.includes("journal:write"));
      return redirect(redirectTo, headers);
    } catch (error) {
      if (error instanceof AuthorizationError)
        return page("Connection declined", escapeHtml(error.description), undefined, 400);
      throw error;
    }
  }
  const grants: GrantSummary[] = [];
  let cursor: string | undefined;
  do {
    const result = await oauth.listUserGrants(who.user_id, { cursor });
    grants.push(...result.items);
    cursor = result.cursor;
  } while (cursor);
  if (form?.has("revoke")) {
    const grant = grants.find((g) => g.id === form.get("revoke"));
    if (!grant) return new Response(null, { status: 404 });
    await deactivate(grant.metadata.connection, who.user_id);
    await oauth.revokeGrant(grant.id, who.user_id);
    return redirect("/connections");
  }
  const review = url.searchParams.get("review");
  if (review) {
    if (!/^[a-f0-9-]{36}$/.test(review)) return new Response(null, { status: 404 });
    const key = "proposal:" + review;
    const proposal = await env.OAUTH_KV.get<Proposal>(key, "json");
    const selected = child(proposal?.childId);
    if (
      !proposal ||
      !selected ||
      proposal.userId !== who.user_id ||
      proposal.expires <= Date.now() ||
      !(await active(proposal, who.user_id, true)) ||
      !grants.some(
        (g) =>
          g.metadata.connection === proposal.connection &&
          g.scope.includes("journal:write") &&
          (!g.expiresAt || g.expiresAt > Date.now() / 1000),
      )
    )
      return page(
        "Change unavailable",
        "This link is invalid, expired or disconnected.",
        undefined,
        404,
      );
    const e = proposal.event;
    if (!form) {
      const zone =
        namedZone(url.searchParams.get("tz") ?? "") ??
        namedZone(proposal.timezone) ??
        namedZone(e.endTimezone) ??
        namedZone(e.timezone) ??
        "UTC";
      const formatTime = (ms: number) => {
        const utc = new Date(ms).toISOString();
        return `<time datetime="${utc}">${localDate(ms, zone).format("MMM D, YYYY, h:mm A [UTC]Z")}</time>`;
      };
      const details = [
        ["Category", labels[e.kind]],
        ["Feeding", e.kind === "food" ? feedTypes[e.foodType] : null],
        ["Fed asleep", e.kind === "food" ? (e.fedAsleep ? "Yes" : "No") : null],
        ["Side", e.kind === "food" && e.foodType === "nursing" ? e.side : null],
        ["Diaper", e.kind === "diaper" ? diaperTypes[e.diaperType] : null],
        ["Amount", e.amount !== null ? e.amount + " " + e.unit : null],
        ["Title", e.title],
        ["Notes", e.notes],
        ["Tags", e.tags.join(", ")],
      ] as const;
      const rows = details
        .filter(([, value]) => value !== null)
        .map(([label, value]) => `<dt>${label}</dt><dd>${escapeHtml(value || "None")}</dd>`)
        .join("");
      return page(
        proposal.expectedRevision ? "Review edit" : "Review new entry",
        `<p>${escapeHtml(selected.name)} · ${escapeHtml(who.label)} · <span id="review-zone">${escapeHtml(zone)}</span></p><dl>
      <dt>Started</dt><dd>${formatTime(e.start)}</dd>
      <dt>${e.kind === "sleep" ? "Woke up" : "Ended"}</dt><dd>${e.end === null ? "No explicit end" : formatTime(e.end)}</dd>${rows}</dl>
      <form method="post"><button name="cancel">Discard</button> <button class="primary" name="save">Save entry</button></form>`,
      );
    }
    if (form.has("save")) {
      const result = await saveEvent({ ...who, childId: selected.id }, proposal, true);
      if (!result.ok)
        return page(
          "Could not save",
          escapeHtml(((await result.json()) as { error: string }).error),
          undefined,
          result.status,
        );
    }
    await env.OAUTH_KV.delete(key);
    return page(
      form.has("save") ? "Entry saved" : "Change discarded",
      '<a href="/">Back to journal</a>',
    );
  }
  return page(
    "Connected apps",
    `<p>Manage access for ${escapeHtml(who.label)}. To connect an app, use <code>${escapeHtml(url.origin)}/mcp</code>.</p>
    ${
      grants
        .map(
          (
            g,
          ) => `<form method="post"><strong>${escapeHtml(g.metadata.name)}</strong> · ${escapeHtml(child(g.metadata.childId)?.name ?? "Unavailable")}<br>
    ${g.scope.includes("journal:write") ? "Read and propose changes" : "Read only"}<br><button name="revoke" value="${escapeHtml(g.id)}">Disconnect</button></form>`,
        )
        .join("") || "<p>No connected apps.</p>"
    }
    <a href="/">Back to journal</a>`,
  );
}
