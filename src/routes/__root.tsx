import { Button } from "@base-ui/react/button";
import { HeadContent, Link, Scripts, createRootRoute } from "@tanstack/react-router";
import { useSyncExternalStore, type ReactNode } from "react";

import appCss from "../styles.css?url";
const lightMode = "(prefers-color-scheme: light)";
function subscribeTheme(notify: () => void) {
  const media = window.matchMedia(lightMode);
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
}
function AppTheme() {
  const light = useSyncExternalStore(
    subscribeTheme,
    () => window.matchMedia(lightMode).matches,
    () => false,
  );
  return (
    <>
      <meta name="theme-color" content={light ? "#f7f7fc" : "#171622"} />
      <meta
        name="apple-mobile-web-app-status-bar-style"
        content={light ? "default" : "black-translucent"}
      />
      <link rel="manifest" href={light ? "/manifest-light.json" : "/manifest.json"} />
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
      { name: "color-scheme", content: "dark light" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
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
        <style>{`html{background:#171622}@media(prefers-color-scheme:light){html{background:#f7f7fc}}`}</style>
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
