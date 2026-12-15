import { Button } from "@base-ui/react/button";
import { HeadContent, Link, Scripts, createRootRoute } from "@tanstack/react-router";
import { useSyncExternalStore, type ReactNode } from "react";

import appCss from "../styles.css?url";
const darkMode = "(prefers-color-scheme: dark)";
function subscribeTheme(notify: () => void) {
  const media = window.matchMedia(darkMode);
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
}
function AppTheme() {
  const dark = useSyncExternalStore(
    subscribeTheme,
    () => window.matchMedia(darkMode).matches,
    () => false,
  );
  return (
    <>
      <meta name="theme-color" content={dark ? "#171622" : "#f7f7fc"} />
      <link rel="manifest" href={dark ? "/manifest-dark.json" : "/manifest.json"} />
    </>
  );
}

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
      { name: "color-scheme", content: "light dark" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "default" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },

      { rel: "icon", type: "image/svg+xml", href: "/icon.svg" },
      { rel: "apple-touch-icon", href: "/icon-192.png" },
    ],
  }),
  shellComponent: ({ children }: { children: ReactNode }) => (
    <html lang="en">
      <head>
        <HeadContent />
        <AppTheme />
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
