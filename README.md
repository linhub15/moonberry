# Moonberry

A mobile-first family care journal built with React, TanStack Start, Better Auth and Cloudflare D1. Tracks breast milk, formula, nursing, solids, diapers, sleep, weight, activities and notes, with tags, search, caregiver labels, reports and CSV export.

See the [contributor guide](CONTRIBUTING.md) for the code map, data model and test workflow.

## Local development

Use the pinned pnpm and Node versions in `package.json`.

1. `pnpm install --frozen-lockfile`
2. `pnpm setup:env`
3. `pnpm db:migrate:local`
4. `node scripts/provision-parent.mjs yourname@example.com --local`
5. `pnpm dev`

The project uses its pinned Cloudflare CLI (`cf`) and Vite plugin 2. Local D1 data is stored in `.cloudflare/state`. Existing `.wrangler/state` files are left alone. If upgrading a local checkout, run steps 3 and 4 for the new local database. These steps leave production unchanged.

Open `http://localhost:3000`. Sign in with your email and `LOCAL_PARENT_PASSWORD` from the ignored .env. The provisioning script creates a personal account or converts the legacy login, retaining the old internal ID for journal history. It revokes shared sessions and cancels pending invitations on conversion. Rerunning it preserves existing personal credentials.

Each household supports up to four people including the owner. In Settings > Household the owner can invite one caregiver at a time, change access or remove someone. Viewers can read every journal, including future journals. Editors can also add, edit and delete entries. Owners and existing parents can manage child profiles. Changing a parent to Viewer or Editor removes profile access. Invitations expire after 24 hours and work once. Replacing or cancelling an invitation invalidates it. Returning caregivers should use their existing username and password. Removing a caregiver disconnects their apps and keeps their entries. Other households cannot access these journals. Treat exported CSV files and any app connections you authorize as separate disclosures.

For an unrelated family, provision a separate owner with `node scripts/provision-parent.mjs anothername@example.com --local --new-household` (or use `--remote` for production). Choose a unique username before the @. The temporary password is written to a private file at the printed path. Deliver it securely, then remove the file and have the owner change their password. Public registration remains closed.

Migration 0003 assigns all existing data, including historical revisions, to the original household and child. Verify that the old journal belongs to one family before migrating. Back up D1, pause writes, apply the migration and deploy the updated Worker together. Old clients must reload to send the selected child ID. The previous Worker cannot use the new tables.

Milk defaults to mL. Daily volume includes measured bottles, with old unspecified bottles kept separate from breast milk and formula. Nursing sessions are counted without assuming a volume. A combined diaper counts once and adds one pee and one poo. Reports plot the selected child's filtered weights in chronological order, converting kg and g to grams.

## Live updates

D1 holds the journal and its revision history. A visible page opens a same-origin WebSocket through the Worker. The Worker checks the session and chooses the household's SQLite-backed Durable Object. The object uses WebSocket hibernation, stores no journal rows and only broadcasts `journal` or `family` after a write. The saving tab uses the confirmed entry from its POST response. Other tabs read changes through the authenticated API. A failed save or a notification during a save still triggers reconciliation. Connected app writes use the same notification path.

[PartySocket](https://github.com/cloudflare/partykit/blob/main/packages/partysocket/README.md) reconnects the socket. The browser checks for missed changes on connection and every 15 minutes while connected, falling back to 30 seconds when disconnected. Hidden pages close their sockets and stop polling. A dropped notification can wait until the next check. Saves still require a network connection.

The initial snapshot reads current entries in indexed ID order, including deleted entries needed to reconstruct sleep. Its first page records a change cursor in the same D1 transaction. After a multi-page load the browser replays edits since that cursor. Older clients can still read the change feed from zero. A browser keeps one AES-GCM encrypted snapshot of up to 2 MB in local storage. The authenticated family response supplies a key scoped to the session, user and household. The child ID is authenticated with the ciphertext. The app checks for changes online before displaying the snapshot and clears the cache on sign-out. Missing storage, a new session, a different child or an invalid snapshot triggers a fresh load. Legacy pending writes remain separate. Sleep overlap validation also reads that journal on sleep saves.

For two continuously visible, connected tabs, scheduled checks total 384 Worker requests per day (two endpoints every 15 minutes per tab), down from 1,152. This excludes startup, writes, event-driven refreshes, reconnects, authentication and other traffic. See [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/), [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) and [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/). The `LiveRoom` export in `cloudflare.config.ts` declares the Durable Object lifecycle. The Worker uses the same-script export to address each household.

See the [sync benchmark](docs/sync-benchmark.md) for request counts, CPU measurements and usage projections.

## Deployment

Run `pnpm run deploy` to release Moonberry. Authenticate with `pnpm exec cf auth login` if needed.

1. Run `pnpm run verify` to check formatting, lint, types, dependencies, source tests, the production build and both mobile profiles. Install Chromium once with `pnpm exec playwright install chromium`.
2. Run `cf deploy --prebuilt --dry-run --no-provision` and check the required secret names with `cf workers secrets list`.
3. Apply pending remote D1 migrations using the `DB` binding.
4. Publish the same checked build with `cf deploy --prebuilt --no-provision`. This includes static assets and the Durable Object lifecycle declaration.

Use `pnpm run deploy --dry-run` for steps 1 and 2 plus a read-only list of pending production migrations. It needs Cloudflare access to check secret names and migration history. It does not check secret values, apply migrations or publish a Worker. A failed step stops the release. D1 and Worker deployments are separate operations, so keep migrations compatible with the running Worker if publishing fails.

For automation, use the pinned CLI through `pnpm exec cf`. Run `pnpm exec cf cli search "list worker secrets"` for command discovery and `pnpm exec cf schema workers secrets list` to inspect the API request. Use generic descriptions in searches. The local setup uses `cf d1 raw --local` for SQL. The CLI targets the remote API when `--local` is omitted, so use the package scripts for migrations.

The tracked `cloudflare.config.ts` defines the Worker, D1 database, OAuth KV namespace, live Durable Object and required secret names. Keep secret values out of Git. Free-plan quotas are shared with other projects on the account.

### Production health

After deployment, run `pnpm health` with Cloudflare Analytics Engine read access to see estimated counts for the last 24 hours. The `moonberry_health` dataset starts with the first recorded point. A missing dataset or empty result cannot establish that the app is healthy.

Each Worker request contributes one point with a fixed area and outcome. Cloudflare timestamps the points. The report weights sampled points by their sampling interval. The app sends no URL, query, header, identifier, request or response content, exception text or stack. Persistent Worker logging stays off.

- Check `5xx` responses and uncaught `exception` counts first. Divide their sum by all outcomes for the same request area to estimate its failure rate.
- `4xx` includes validation, sign-in and edit conflicts. `ok` covers responses below 400, including redirects and WebSocket upgrades.
- `tool` and `notification` count separate internal failures that may occur alongside a successful HTTP response. Exclude these rows from request totals. Expected MCP input errors are excluded from tool failures.

Metrics are best effort. Check Cloudflare Worker metrics for platform failures that prevent the handler from running or finishing. The report is on demand and does not send alerts.

### First-time setup and secret rotation

- Run `node scripts/upload-secrets.mjs` to upload `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL` from the setup helper. Check the production origin in the helper before targeting a different hostname. Routine releases preserve existing secrets.
- For email delivery, set `RESEND_API_KEY` and `RESEND_FROM` in the ignored `.env` and run `node scripts/upload-mail.mjs`. Without delivery, invitations support a private link and email draft. Password reset emails require delivery.
- After the first release, run `node scripts/provision-parent.mjs yourname@example.com --remote` with the same personal email as local setup. Use Set or reset password on the login page or sign in with the generated PARENT_PASSWORD.

Local and production databases are separate. Historical PostgreSQL starter migrations in `drizzle/` are retained and are not applied to D1. New D1 migrations live in `migrations/`; run the D1 migration scripts with an explicit local or remote target.

## Connect ChatGPT or Codex

The Worker serves Streamable HTTP at `/mcp`. Each OAuth connection belongs to one parent and one selected child. Read access includes the full journal, including notes. Only authorize a client you trust with that data. Disconnect it under **Settings > My account > Connected apps**. Disconnecting blocks future requests. It cannot recall data the client has already received.

For local testing, run `pnpm db:migrate:local` and start the app on `http://localhost:3000`. For remote use, follow the deployment steps above, including the 0003 migration precautions. Apply pending migrations before deploying. Migration 0007 adds an index for date ranges. Set `BETTER_AUTH_URL` to the exact public origin. The Worker needs a dedicated `OAUTH_KV` namespace for OAuth state. The production namespace ID is pinned in `cloudflare.config.ts`. Local development uses emulated storage. For another deployment, create a separate namespace and update its ID before deploying.

### Codex

Add this to your [Codex configuration](https://developers.openai.com/codex/mcp/) and run `codex mcp login moonberry`. For local use, change the URL to `http://localhost:3000/mcp`.

```toml
[mcp_servers.moonberry]
url = "https://moonberry.birdy.workers.dev/mcp"
scopes = ["journal:read", "journal:write"]
```

### ChatGPT

Once deployed, add a [custom MCP plugin](https://developers.openai.com/api/docs/guides/developer-mode/) with the same HTTPS URL and OAuth. Use dynamic client registration. Availability depends on the workspace. Start the connection from the client, sign in to Moonberry, check the callback address, choose a child and approve. The app name is supplied by the client.

### Journal times

Moonberry stores instants as UTC epoch milliseconds alongside the start and end time zones. The journal displays device-local time. CSV exports retain UTC instants and zone names.

For MCP, use local ISO date and time with a named zone such as `{"end":"2026-12-15T13:30","timezone":"America/Edmonton"}`. This resolves to `2026-12-15T19:30:00Z`. Explicit offsets and Z identify exact instants. If a clock change repeats an hour, supply the offset to distinguish the two occurrences.

New connections use the time zone of the browser that authorized them. Existing connections use the parent's latest available journal zone. Check `get_current_status` for the default zone and current local time. Pass `timezone` to override it when travelling. For an existing sleep, the start zone is a fallback if no other zone is available.

### Sleep trends over MCP

Call `get_sleep_trends` with `{}` for the latest seven rolling 24-hour periods, newest first. Set `days` to 1 through 30. The first window matches Last 24h in the sleep chart and includes ongoing sleep. The chart also shows local calendar days for comparison. If the connection has no known time zone, supply `timezone`.

Each period includes chronological age in days and completed months at its local end date, logged sleep and longest stretch in milliseconds, wakes, feeds, measured milk and nursing counts. The [WHO guidelines for children under five](https://www.who.int/news/item/24-04-2019-to-grow-up-healthy-children-need-to-sit-less-and-play-more) give the daily range including naps. The comparison describes logged duration only. Check estimated wakes, ongoing sessions and logging gaps before interpreting it. Age is not adjusted for prematurity. Missing birthdates, ages outside the guidance, birth-clipped days, unknown wakes and absent sleep totals yield a null comparison.

For timing patterns, pass `{"days":14,"includeTimeline":true,"timezone":"America/Edmonton"}`. The optional timeline returns chronological sleep sessions and feeds with local offsets, wake status, food type, measured milk and whether the baby fed asleep. It preserves the original start of a sleep crossing the reporting boundary. A null milk volume means unmeasured. A feed can supply an estimated wake, so avoid treating those pairs as independent evidence. This report provides observations for analysis without predicting future sleep.

### Permissions and direct writes

- Read access provides `get_current_status`, `list_events`, `get_daily_summary`, `get_sleep_report`, `get_feeding_report` and `get_sleep_trends`. Explicit date ranges use inclusive start and exclusive end timestamps. Supply both local midnights for a day. Milk is reported in mL and sleep duration in milliseconds.
- Clients requesting only `journal:read` get read access. For direct writes request both scopes and check **Allow direct writes** during consent. Reconnect if you need to change permissions or select a different child.
- All connections with `journal:write` can immediately add and edit entries in the selected journal. This includes existing write grants. `log_event`, `start_sleep`, `end_sleep` and `update_event` return the saved entry and revision. There is no Moonberry approval link or delete tool. The client may have its own confirmation settings.
- For new entries pass a unique UUID in `requestId` and reuse it when retrying the same request. For edits use the current entry ID and revision. If a time is ambiguous or a revision is stale, check the journal before retrying.
- Tokens last one hour. Refresh and connection access end within 30 days. OAuth uses authorization codes with S256 PKCE. D1 checks the live connection and household membership on every call. [KV propagation](https://developers.cloudflare.com/kv/concepts/how-kv-works/) may delay newly issued credentials across regions.

## Phone installation

- iPhone: open the deployed HTTPS URL in Safari, choose Share, then Add to Home Screen.
- Android: open the URL in Chrome and choose Install app or Add to Home screen.

The app includes an install guide, manifest, icons and a service worker. New entries require a connection and save directly to D1. The first parent session checks for pending changes from older installations, retries them and clears the old journal cache once resolved. Open each existing installation online as the first parent before switching accounts.

## Sleep and corrections

Logging a feed during unfinished sleep infers a wake-up at the feed's event time. The estimate is labeled and can be replaced with an explicit wake-up. `Fed while asleep` excludes a feeding from that inference. Edits and deletions recalculate derived wake-ups. Removing the only evidence marks the historical wake-up unknown instead of restarting a timer. Explicit ends take precedence. Open or incomplete sessions are excluded from completed sleep totals.

Reports use full child history for time-between-event calculations before filtering displayed rows. CSV exports contain active filters, attribution, event times, recording times, details and estimated sleep status. The change stream retains revisions and deletion records for synchronization; deletion removes an entry from normal views, not from its audit history.

## App labels

Edit shared interface wording in [src/lib/labels.ts](src/lib/labels.ts). For a category rename, change the `label` in `entryContent`. Keep keys such as `food` and `diaper` stable because saved entries use them. The same applies to feed and diaper type keys and option values. Screen-specific groups cover navigation, filters, settings, forms and trends. Keep longer explanations and validation messages near the code that displays them.

## React and Tailwind

The Vite React plugin runs the experimental Rust React Compiler from `oxc-transform-react` for client code. The target is React 19. Compiler errors fail the build. When upgrading the Vite React plugin, check its supported `oxc-transform-react` peer range and run the mobile suite against the compiled app.

Keep journal history calculations independent of clock ticks. Timeline filters and previews use the same matching function. Intervals use the full history before filtering, including when exporting CSV.

Use the semantic tokens in `src/tokens.css` for both themes. Keep complete utility names in JSX or static variant maps so Tailwind can discover them. The app stylesheet scans routes and components recursively. Use the base and components layers for shared rules so utilities can override them. `pnpm fmt` sorts classes using the app stylesheet.

## Verification

Vite+ runs the quality checks using the project's pinned dependencies. Configure lint and formatting in `vite.config.ts`. Keep the Vite alias in `package.json` and the override in `pnpm-workspace.yaml` aligned with the core version required by Vite+ when upgrading.

- `pnpm typecheck` runs the Vite+ Rust type checker (`tsrs`) alone. The TypeScript package supplies tooling peers. No project script invokes a separate `tsc` pass.
- `pnpm knip` reports unused files, exports and packages. Register standalone commands and other entry points that lack an import in `knip.json`. Verify framework and Worker entry points before deleting reported files.
- `pnpm lint` runs type-aware checks, including React hooks, accessible labels, duplicate imports, import cycles, unhandled promises and focused or skipped tests. Warnings fail the command. Tailwind checks cover ordering, duplicates, conflicts, unknown and deprecated classes, and partially constructed class names.
- Keep app code in `src/` and `public/` comment-free. `pnpm lint` and `pnpm check` reject comments in JavaScript, TypeScript, JSX, TSX and CSS. The generated route tree is excluded. Keep explanations in documentation.
- `pnpm lint:fix` applies automatic lint fixes. Use `pnpm fmt` (`vp fmt`) to format and sort imports and Tailwind classes or `pnpm fmt:check` to inspect without writing.
- `pnpm check` runs Vite+ formatting, lint and type checks, then Knip, the unit suite and the Cloudflare build. The release script runs `pnpm run verify`, which adds Playwright checks against that same build.

Run `pnpm test` for the source tests under `src/`. To check mobile flows, install Chromium once with `pnpm exec playwright install chromium`, then run `pnpm test:mobile`. It builds the app and starts its own preview on `127.0.0.1:4188`. The tests simulate touch in light and dark themes with synthetic journal data. They intercept API calls and WebSocket messages and block service workers. No parent account is needed.

Home screenshots and failure traces go to `test-results/`. After a build, use `pnpm exec playwright test --project=phone-dark` to rerun one profile. For a local review in Codex, use `$moonberry-qa`. The separate smoke checks below exercise the backend.

- `node scripts/mcp-smoke.mjs` exercises the local OAuth flow, token refresh, MCP tool discovery, reports, permission checks and revocation. With `TEST_WRITE=1` it also creates, updates and soft-deletes temporary local entries and checks retries and conflict handling.

- On a disposable local database, provision both owners, then run `SECOND_EMAIL=anothername@example.com SECOND_PASSWORD_FILE=/path/to/password node scripts/check-households.mjs` to verify cross-household isolation. This writes and soft-deletes sample notes.
- `node scripts/smoke-test.mjs`: local login, authorization, signup blocking and logout checks.
- `TEST_WRITE=1 node scripts/smoke-test.mjs`: also creates and soft-deletes a temporary verification entry to test writes, deduplication and conflicts.
- `TEST_URL=https://moonberry.birdy.workers.dev node scripts/smoke-test.mjs`: authentication-only deployed smoke check. Passwords and cookies are not printed.
