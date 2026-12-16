---
name: moonberry-qa
description: Verify Moonberry journal changes locally, including mobile layout, PWA navigation, shared journal updates, entry editing, time zones, or Cloudflare build regressions.
---

Work from the Moonberry root. Choose checks for the changed behavior.

- Run `pnpm test` for the source suite. For a narrow rerun use `pnpm test src/lib/time_test.ts` or another source path. Nested checkouts under `.delta` can contain stale copies.
- Run `pnpm check` for type checking, lint, formatting, unit tests and the Cloudflare build.
- Run `pnpm test:mobile` for a fresh production build and touch Chromium checks. If the bundled Chromium binary is missing, install it with `pnpm exec playwright install chromium`. After a successful app build, `pnpm exec playwright test --project=phone-dark` reuses that build. Avoid concurrent builds against the same output.
- For tokens or shared CSS, also run `pnpm build-storybook`. Inspect Foundations / Design tokens with light and dark system preferences.

The mobile suite owns a loopback preview on port 4188. It intercepts the journal API and household socket with synthetic data and blocks service workers. Check failure screenshots and traces in `test-results/`. Open a trace locally with `pnpm exec playwright show-trace <trace.zip>`. Keep new cases isolated and wait for visible state or requests instead of sleeping.

Distinguish browser behavior from real backend verification. For actual authentication, D1 isolation or MCP, use the relevant local procedure in the README with disposable data. Report any unverified device or service behavior. A QA run does not publish the Worker.
