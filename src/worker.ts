import {
  OAuthProvider,
  type OAuthHelpers,
  type OAuthResourceAuth,
} from "@cloudflare/workers-oauth-provider";
import type { KVNamespace, ExecutionContext } from "@cloudflare/workers-types";
import app from "@tanstack/react-start/server-entry";
import { env as bindings } from "cloudflare:workers";

import { auth as sessionAuth } from "./lib/auth";
import { monitorRequest } from "./lib/monitoring";
import { room } from "./lib/realtime";
export { LiveRoom } from "./live-room";
import { lifetime } from "./mcp/access";
import { connections } from "./mcp/connections";
import { serve } from "./mcp/server";

export interface Bindings {
  BETTER_AUTH_URL: string;
  OAUTH_KV: KVNamespace;
  OAUTH_PROVIDER: OAuthHelpers;
}
export interface Access {
  childId: string;
  connection: string;
  timezone?: string;
}

const handler = {
  async fetch(request: Request, env: Bindings, ctx: ExecutionContext) {
    const url = new URL(request.url);
    if (url.pathname === "/api/live") {
      if (
        request.method !== "GET" ||
        request.headers.get("Upgrade")?.toLowerCase() !== "websocket" ||
        request.headers.get("Origin") !== url.origin
      )
        return new Response(null, { status: 403 });
      const session = await sessionAuth.api.getSession({ headers: request.headers });
      if (!session) return new Response(null, { status: 401 });
      const member = await bindings.DB.prepare("SELECT household_id FROM members WHERE user_id=?")
        .bind(session.user.id)
        .first<{ household_id: string }>();
      if (!member) return new Response(null, { status: 401 });
      return room(member.household_id).fetch("https://room/subscribe", {
        headers: { Upgrade: "websocket", "X-Moonberry-Tab": url.searchParams.get("tab") ?? "" },
      });
    }
    if (
      !["/mcp", "/authorize", "/register", "/token", "/connections"].includes(url.pathname) &&
      !url.pathname.startsWith("/.well-known/oauth-")
    )
      return app.fetch(request);
    const origin = new URL(env.BETTER_AUTH_URL).origin;
    if (url.origin !== origin) return new Response(null, { status: 403 });
    if (
      url.pathname === "/mcp" &&
      request.headers.has("Origin") &&
      request.headers.get("Origin") !== origin
    )
      return new Response(null, { status: 403 });
    const scopes = ["journal:read", "journal:write"];
    const provider = new OAuthProvider<Bindings>({
      apiRoute: "/mcp",
      resourceMetadata: {
        resource: origin + "/mcp",
        resource_name: "Moonberry",
      },
      scopesSupported: scopes,
      requiredScopes: scopes,
      authorizeEndpoint: "/authorize",
      tokenEndpoint: "/token",
      clientRegistrationEndpoint: "/register",
      accessTokenTTL: 3600,
      refreshTokenTTL: lifetime,
      clientRegistrationTTL: 90 * 86400,
      allowTokenExchangeGrant: false,
      clientIdMetadataDocumentEnabled: false,
      apiHandler: {
        fetch(req: Request, _bindings: Bindings, context: unknown) {
          const { auth, props } = context as { auth: OAuthResourceAuth; props: Access };
          return serve(req, auth, props);
        },
      },
      defaultHandler: { fetch: connections },
    });
    return provider.fetch(request, env, ctx);
  },
};

export default {
  fetch(request: Request, env: Bindings, ctx: ExecutionContext) {
    return monitorRequest(request, () => handler.fetch(request, env, ctx));
  },
};
