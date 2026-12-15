import { Button } from "@base-ui/react/button";
import { HeadContent, Link, Scripts, createRootRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";

import appCss from "../styles.css?url";
export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { title: "Moonberry | Everyday care" },
      {
        name: "description",
        content: "Food, sleep and the little moments. A shared family care journal.",
      },
      { name: "theme-color", content: "#f7f7fc" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "default" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "manifest", href: "/manifest.json" },
      { rel: "icon", type: "image/svg+xml", href: "/icon.svg" },
      { rel: "apple-touch-icon", href: "/icon-192.png" },
    ],
  }),
  shellComponent: ({ children }: { children: ReactNode }) => (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  ),
  errorComponent: ({ reset }) => (
    <main className="login-wrap">
      <h1>Let's try that again.</h1>
      <p>Check your connection. Your saved entries are safe.</p>
      <Button onClick={reset}>Try again</Button>
    </main>
  ),
  notFoundComponent: () => (
    <main className="login-wrap">
      <h1>Page not found</h1>
      <Link to="/">Back to Moonberry</Link>
    </main>
  ),
});
