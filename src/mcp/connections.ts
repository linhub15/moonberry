import { AuthorizationError, type GrantSummary } from "@cloudflare/workers-oauth-provider";

import { formText } from "#/lib/form-text";

import { parent } from "../lib/family";
import { namedZone } from "../lib/time";
import type { Bindings } from "../worker";
import { activate, deactivate } from "./access";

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
  headers.set("Referrer-Policy", "same-origin");
  headers.set(
    "Content-Security-Policy",
    `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'`,
  );
  return new Response(
    `<!doctype html><html lang="en"><meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#f7f7fc" media="(prefers-color-scheme: light)">
  <meta name="theme-color" content="#171622">
  <title>${title} | Moonberry</title><style>
  html{color-scheme:dark light;background:light-dark(#f7f7fc,#171622);--accent:light-dark(#6051b3,#c4b9ff);--surface:light-dark(white,#242233)}
  body{color:light-dark(#26243f,#f4f0ff);font:17px/1.55 system-ui;margin:6vh auto;max-width:30rem;padding:1rem;overflow-wrap:anywhere}
  main{background:var(--surface);border-radius:24px;padding:1.5rem} h1{font-size:1.6rem}form,p{margin:1rem 0}
  button,select{font:inherit;border:1px solid #745591;border-radius:12px;padding:.55rem .85rem;margin:.35rem 0;background:var(--surface);color:var(--accent)}
  button.primary{background:#684787;color:white}a,b{color:var(--accent)}label{display:block;margin:.8rem 0}dt{font-size:.8rem;font-weight:600;color:var(--accent)}dd{white-space:pre-wrap;margin:0 0 .6rem}
  </style><main><b>☾ moonberry</b><h1>${title}</h1>${body}</main><script nonce="${nonce}">
    const zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
    const input=document.querySelector('input[name="timezone"]');
    if(input)input.value=zone;
    const label=document.querySelector('#zone');
    if(label)label.textContent=zone;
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
        ${who.role !== "viewer" && (!auth.scope.length || auth.scope.includes("journal:write")) ? '<label><input type="checkbox" name="write"> Allow direct writes. This app can add and edit entries immediately without asking again in Moonberry.</label>' : ""}
        <button name="deny">Cancel</button> <button class="primary" name="allow">Connect</button></form>`,
          headers,
        );
      }
      const handle = formText(form.get("handle"));
      if (!form.has("allow")) {
        const denied = await oauth.denyConsent(req, handle);
        return redirect(denied.redirectTo, denied.headers);
      }
      const selected = child(form.get("child"));
      if (!selected) return new Response(null, { status: 403 });
      const { request, headers } = await oauth.approveConsent(req, handle);
      const scope = ["journal:read"];
      if (
        who.role !== "viewer" &&
        form.has("write") &&
        (!request.scope.length || request.scope.includes("journal:write"))
      )
        scope.push("journal:write");
      const props = {
        childId: selected.id,
        connection: crypto.randomUUID(),
        timezone: namedZone(formText(form.get("timezone"))),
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
  if (url.searchParams.has("review"))
    return page(
      "Review link expired",
      "This link cannot save changes. Check the journal before retrying.",
      undefined,
      410,
    );
  return page(
    "Connected apps",
    `<p>Manage access for ${escapeHtml(who.label)}. To connect an app, use <code>${escapeHtml(url.origin)}/mcp</code>.</p>
    ${
      grants
        .map(
          (
            g,
          ) => `<form method="post"><strong>${escapeHtml(g.metadata.name)}</strong> · ${escapeHtml(child(g.metadata.childId)?.name ?? "Unavailable")}<br>
    ${who.role !== "viewer" && g.scope.includes("journal:write") ? "Read and write directly" : "Read only"}<br><button name="revoke" value="${escapeHtml(g.id)}">Disconnect</button></form>`,
        )
        .join("") || "<p>No connected apps.</p>"
    }
    <a href="/">Back to journal</a>`,
  );
}
