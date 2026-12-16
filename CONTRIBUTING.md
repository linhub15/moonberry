# Working on Moonberry

Start with [local development](README.md#local-development). Use disposable data for writes, invitations and account tests. Keep personal journal data, secrets, session cookies and private links out of fixtures, logs and screenshots.

## Where to make a change

| Change                       | Start here                                                                                | Check                                                                                  |
| ---------------------------- | ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Home summaries               | `src/components/dashboard.tsx`, `src/hooks/use-journal-history.ts`, `src/lib/insights.ts` | Compare the same period in Home and Timeline. Keep the independent 12-hour comparison. |
| Settings and child selection | `src/components/journal-header.tsx`, `family.tsx`, `timezone-field.tsx`                   | Switch children and change a time zone without moving a saved instant.                 |
| Entry validation or saving   | `src/lib/events.ts`, `src/lib/journal.ts`                                                 | Check retries, simultaneous edits and the connected app path.                          |
| Connected apps               | `src/mcp/server.ts`, `src/mcp/journal-read.ts`                                            | Check scopes, child boundaries, time zones and query plans.                            |
| Live updates                 | `src/hooks/use-journal.ts`, `src/lib/live-client.ts`, `src/live-room.ts`                  | Check a second tab, reconnect and a remote edit during a save.                         |

The route owns navigation and state that must survive a switch between Home and Timeline. Keep calculations shared by the UI and connected apps in plain functions. Keep a component local to its feature until another caller needs it.

## Tailwind

Use the semantic theme in `src/tokens.css` for color, type, spacing and touch targets. Write complete utility names in routes and components. Tailwind scans those two trees explicitly. Add an `@source` if moving markup elsewhere.

Use `@theme inline` for fixed scales such as spacing and type. Keep colors and other runtime theme values in `@theme`. The shared `card` class uses `--shadow-card` directly. When adding an effect or a set of responsive overrides, compare the production CSS and gzip sizes in `pnpm build` before and after. A shorter class list alone does not predict bundle size.

Use `phone:` for widths through 600 px and `narrow:` through 359 px. The `short:` and `compact:` variants also require a phone width and apply through 740 px and 650 px high respectively. Use `standalone:` for installed app behavior. Use the component's real state, such as `aria-pressed` or `data-selected`, to drive selected styles.

Keep shared browser defaults, safe area handling, illustration layers and multi-element interactions in `src/styles.css` when that reads more clearly. Check both mobile themes and keyboard focus when changing a shared rule. Prefer role and accessible name in browser tests so a style change does not break a behavior check.

## Journal data and access

A member belongs to a household. A household owns children. Each journal entry uses the composite key `(child_id, id)`. The HTTP API checks the session and child membership. MCP checks the connection, scope and authorized child before reading data. Client identifiers and socket tags are never authorization.

The current document lives in `journal_events`. A successful write checks the expected revision and triggers a new row in `journal_changes`. Reuse a mutation ID only when retrying the same write. Tombstones and prior feed times can affect estimated wake-ups. Restrict reads to a date range only when the calculation is independent of earlier and later entries.

Use additive SQL files under `migrations/`. Test an upgrade and a fresh database. To exercise the Cloudflare emulator without touching the normal local state, run the following from the project root.

```sh
MOONBERRY_LOCAL_STATE="$(mktemp -d)" pnpm run db:migrate:local
```

## Before a pull request

Install Chromium once with `pnpm exec playwright install chromium`. Run `pnpm run verify` locally to reproduce the release checks. Playwright owns port 4188 and uses synthetic responses. For authentication, OAuth and live database checks use the [local smoke tests](README.md#verification).

Review the [performance measurements](docs/sync-benchmark.md) when changing request frequency or database access. Assert deterministic counts and query plans in tests. Compare CPU timing separately on the same machine.
