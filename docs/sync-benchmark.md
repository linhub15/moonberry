# Moonberry sync benchmark

Measured locally on December 16, 2026. These counts cover individual operations. The first row counts refresh signals, since the journal may still be mounting when the first signal arrives.

| Scenario                                                            | Before | After |
| ------------------------------------------------------------------- | -----: | ----: |
| Family and journal refresh signals during a 400 ms socket handshake |      4 |     2 |
| Scheduled HTTP requests per visible connected tab in one hour       |     24 |     8 |
| Initial journal GETs for 600 entries                                |      4 |     4 |
| Journal GETs on reopening the same unchanged 600 entries            |      4 |     1 |
| Event records returned on that reopen                               |    600 |     0 |
| POSTs for ten successful saves                                      |     10 |    10 |
| Automatic follow-up GETs for those saves, without competing edits   |     10 |     0 |

The connection fallback now waits 750 ms instead of 150 ms. Slower connections still get a second check when the socket opens to catch changes during the gap. A missed push on an apparently healthy socket can take 15 minutes to reconcile. Disconnected polling remains every 30 seconds and hidden tabs stop polling.

The client keeps the last verified change cursor after a save, so the next pull includes that save and any intervening edits. A warm reopen with changes transfers the changes. No event records returned does not mean zero D1 reads. Session and membership checks still run.

## Local CPU

Median process CPU per handler call in microseconds, seven batches of 30 after five warmups. Node SQLite uses the project migrations with a synthetic journal. Authentication and notifications are stubbed. These timings include local request creation, SQL and serialization. They exclude browser crypto, Cloudflare routing, live auth, D1 network time and Durable Object execution.

| Handler              | Before | After |
| -------------------- | -----: | ----: |
| GET family           |     69 |   112 |
| GET first 250 events |    351 |   357 |
| GET unchanged cursor |     46 |    46 |
| POST new note        |     81 |    82 |

The added session key derivation increases family handler cost. At those rates the scheduled checks alone use about 1.38 ms of local CPU per connected tab-hour before and 0.63 ms after. Small timing differences vary between runs. The main savings come from skipping calls and snapshot pages. These figures cannot predict production CPU percentiles.

## Request projections

For the same traffic mix, subtract 16 scheduled requests per full visible connected tab-hour, one follow-up per uncontested successful save, and three requests per unchanged warm reopen of a 600-entry journal. Shorter sessions depend on how many polling intervals they actually cross. Do not apply these reductions to auth, MCP, other Workers or disconnected traffic.

| Example                                                | Before | After | Share of 100,000 daily requests after |
| ------------------------------------------------------ | -----: | ----: | ------------------------------------: |
| Two tabs visible all day, scheduled checks only        |  1,152 |   384 |                                0.384% |
| One tab for one hour, ten saves, warm 600-entry reopen |     50 |    21 |                                0.021% |

The second example includes one socket upgrade, one initial family GET, journal startup, scheduled checks and saves. It assumes a fast connection, no concurrent changes, no extra echo GETs and no auth or static asset requests. The earlier December 15 analytics showed 1,107 Moonberry requests out of 6,864 account requests. If that day included four full connected tab-hours and 20 uncontested saves, holding everything else constant, the estimate would be 1,023 Moonberry and 6,780 account requests. The aggregate analytics do not establish that activity mix.

## Reproduce

Run the two suites separately to limit interference with CPU timing.

```sh
pnpm test src/hooks/sync-benchmark_test.ts --silent=false --reporter=verbose
pnpm test src/lib/usage_test.ts --silent=false --reporter=verbose
```

The sync test uses a simulated clock, socket and paginated response. The mobile suite also checks encrypted reload in Chromium. Production confirmation requires comparable traffic after deployment.

## Connected app query checks

Run `pnpm test src/mcp/journal-read_test.ts` for the SQLite query plan and result checks. The fixture has 5,000 hourly entries, one deleted entry within the requested three hours and an unrelated child with a matching entry ID. The counts below measure documents loaded by the MCP tool before its handler runs. They exclude authorization, write validation and subsequent SQL.

| Tool with a known time zone                  | Previous documents | Current documents |
| -------------------------------------------- | -----------------: | ----------------: |
| Create an entry                              |              5,000 |                 0 |
| Edit an entry by ID                          |              5,000 |                 1 |
| List or feeding report for the test interval |              5,000 |                 2 |
| Sleep report                                 |              5,000 |             5,000 |

Migration 0007 indexes visible entries by child and start time. It adds index storage and maintenance on writes. A broad range can still return many documents. Full history is retained for time zone inference on older connections and for sleep calculations. These counts describe local results, not billed D1 rows.

## Diagnostics

Use Cloudflare's aggregate Worker CPU and error metrics with D1 read and write counts for production comparisons. The Worker emits a warning when a measured journal statement takes at least 100 ms. It contains only the operation category and rounded D1 duration. Unexpected save and tool errors use fixed messages. The browser debug console records sync failures and transitions from a live connection to polling. Persistent Worker logging stays disabled. The browser sends no analytics requests. The Worker records fixed outcome labels as described in [Production health](../README.md#production-health).
