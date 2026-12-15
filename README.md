# Moonberry

A mobile-first family care journal built with React, TanStack Start, Better Auth and Cloudflare D1. Tracks breast milk, formula, nursing, solids, diapers, sleep, weight, burps, activities and notes, with tags, search, caregiver labels, reports and CSV export.

## Local development

Use the pinned pnpm and Node versions in `package.json`.

1. `pnpm install --frozen-lockfile`
2. `pnpm setup:env`
3. `pnpm db:migrate:local`
4. `node scripts/provision-parent.mjs yourname@example.com --local`
5. `pnpm dev`

Open `http://localhost:3000`. Sign in with your email and `LOCAL_PARENT_PASSWORD` from the ignored .env. The provisioning script creates a personal account or converts the legacy login, retaining the old internal ID for journal history. It revokes shared sessions and cancels pending invitations on conversion. Rerunning it preserves existing personal credentials.

Each household has an owner, an optional invited parent and one or more child journals. Both parents can read and edit all of their household's journals. Use Add child to create a separate journal, the child selector to switch, and the avatar to rename the selected child or invite a parent. Invitations expire after 24 hours and work once. Replacing or cancelling an invitation invalidates it. Other households cannot access these journals. Treat exported CSV files and any app connections you authorize as separate disclosures.

For an unrelated family, provision a separate owner with `node scripts/provision-parent.mjs anothername@example.com --local --new-household` (or use `--remote` for production). Choose a unique username before the @. The temporary password is written to a private file at the printed path. Deliver it securely, then remove the file and have the owner change their password. Public registration remains closed.

Migration 0003 assigns all existing data, including historical revisions, to the original household and child. Verify that the old journal belongs to one family before migrating. Back up D1, pause writes, apply the migration and deploy the updated Worker together. Old clients must reload to send the selected child ID. The previous Worker cannot use the new tables.

Milk defaults to mL. Daily volume includes measured bottles, with old unspecified bottles kept separate from breast milk and formula. Nursing sessions are counted without assuming a volume. A combined diaper counts once and adds one pee and one poo. Reports plot the selected child's filtered weights in chronological order, converting kg and g to grams.

## Deployment

The Cloudflare account was verified on Workers Free on October 31, 2026. This application uses one Worker, one D1 database and one Workers KV namespace, with no R2, paid plan, AI, analytics or purchased domain. It uses the existing `workers.dev` address. Free-plan quotas are shared with the account's other projects. Requests can fail when quotas are reached; do not upgrade the account to avoid that without reviewing costs.

The tracked `wrangler.jsonc` binds `DB` to the Moonberry database. Authenticate with `pnpm wrangler login` if needed, then run:

1. `pnpm db:migrate:remote`
2. `node scripts/upload-secrets.mjs`
3. Set `RESEND_API_KEY` and `RESEND_FROM` (a verified sender) in the ignored `.env` and run `node scripts/upload-mail.mjs`. If delivery fails, the owner can open an email draft or copy the private link. Local development uses the draft by default.
4. `pnpm run deploy`
5. For initial setup, run `node scripts/provision-parent.mjs yourname@example.com --remote` with the same personal email as local setup. Use Set or reset password on the login page or sign in with the generated PARENT_PASSWORD. Reset links expire in 30 minutes and a successful reset signs out existing sessions.

The secrets helper streams `BETTER_AUTH_SECRET` and the production `BETTER_AUTH_URL` to `wrangler secret bulk` through stdin without printing them. It reads the generated local `.env`. It does not change billing or the local development URL. Review the production origin constant in the helper if deploying to another account/hostname.

Local and production databases are separate. Historical PostgreSQL starter migrations in `drizzle/` are retained and are not applied to D1. New D1 migrations live in `migrations/`; use Wrangler rather than applying the old PostgreSQL migrations.

## Connect ChatGPT or Codex

The Worker serves Streamable HTTP at `/mcp`. Each OAuth connection belongs to one parent and one selected child. Read access includes the full journal, including notes. Only authorize a client you trust with that data. Disconnect it under **Household settings > Connected apps**. Disconnecting blocks future requests. It cannot recall data the client has already received.

For local testing, run migrations through 0004 and start the app on `http://localhost:3000`. For remote use, follow the deployment steps above, including the 0003 migration precautions. Apply 0004 before deploying. Set `BETTER_AUTH_URL` to the exact public origin. The Worker needs a dedicated `OAUTH_KV` namespace for OAuth state. The production namespace ID is pinned in `wrangler.jsonc`. Local development uses emulated storage. For another deployment, create a separate namespace and update its ID before deploying.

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

### Permissions and direct writes

- Read access provides `get_current_status`, `list_events`, `get_daily_summary`, `get_sleep_report` and `get_feeding_report`. Reports use inclusive start and exclusive end timestamps. Supply both local midnights for a day. Milk is reported in mL and sleep duration in milliseconds.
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

## Verification

- `node scripts/mcp-smoke.mjs` exercises the local OAuth flow, token refresh, MCP tool discovery, reports, permission checks and revocation. With `TEST_WRITE=1` it also creates, updates and soft-deletes temporary local entries and checks retries and conflict handling.

- On a disposable local database, provision both owners, then run `SECOND_EMAIL=anothername@example.com SECOND_PASSWORD_FILE=/path/to/password node scripts/check-households.mjs` to verify cross-household isolation. This writes and soft-deletes sample notes.
- `pnpm check`: types, lint, formatting, tests and production build.
- `node scripts/smoke-test.mjs`: local login, authorization, signup blocking and logout checks.
- `TEST_WRITE=1 node scripts/smoke-test.mjs`: also creates and soft-deletes a temporary verification entry to test writes, deduplication and conflicts.
- `TEST_URL=https://moonberry.birdy.workers.dev node scripts/smoke-test.mjs`: authentication-only deployed smoke check. Passwords and cookies are not printed.
