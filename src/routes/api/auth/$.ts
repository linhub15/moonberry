import { createFileRoute } from "@tanstack/react-router";

import { auth } from "#/lib/auth";
// Keep the public auth surface limited to the flows used by this private deployment.
async function handle(request: Request) {
  const path = new URL(request.url).pathname;
  if (
    ![
      "/api/auth/get-session",
      "/api/auth/sign-in/email",
      "/api/auth/request-password-reset",
      "/api/auth/reset-password",
      "/api/auth/sign-in/username",
      "/api/auth/change-password",
      "/api/auth/sign-out",
    ].includes(path)
  )
    return new Response(null, { status: 404 });
  return auth.handler(request);
}
export const Route = createFileRoute("/api/auth/$")({
  server: {
    handlers: {
      GET: ({ request }) => handle(request),
      POST: ({ request }) => handle(request),
    },
  },
});
