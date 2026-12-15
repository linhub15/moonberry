import {
  OAuthProvider,
  type OAuthHelpers,
  type OAuthResourceAuth,
} from "@cloudflare/workers-oauth-provider";
import type { KVNamespace, ExecutionContext } from "@cloudflare/workers-types";
import app from "@tanstack/react-start/server-entry";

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

export default {
  async fetch(request: Request, env: Bindings, ctx: ExecutionContext) {
    const url = new URL(request.url);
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
      // The provider advertises these in discovery and the 401 challenge.
      // Consent can still narrow the grant to read-only. serve checks each token.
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
        fetch(req: Request, bindings: Bindings, context: unknown) {
          const { auth, props } = context as { auth: OAuthResourceAuth; props: Access };
          return serve(req, bindings, auth, props);
        },
      },
      defaultHandler: { fetch: connections },
    });
    return provider.fetch(request, env, ctx);
  },
};
