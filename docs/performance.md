# Performance baseline

Owner: **TBD** · Baseline recorded: 2026-12-12 · Script:
[`scripts/perf-check.ts`](../scripts/perf-check.ts)

This is a repeatable tripwire for the public request path. It is not a
production SLO: the numbers are wall-clock timings on whatever machine runs the
script. Compare a run with the baseline below only on the same host class.

## What it measures

`bun run perf:check` starts `bun ./server.ts` on a free port against a throwaway
PGlite directory, waits for `/api/health`, records **cold start** (spawn → first
healthy response), then sends 30 sequential requests per route. Three warm-up
requests per route are discarded so JIT compilation and PGlite's first
statement do not land in the percentiles.

| Route | What the request exercises | Typical body |
| --- | --- | --- |
| `GET /api/health` | liveness route, no database query | 297 B |
| `GET /api/assembly?id=upfr-aga-2026` | assembly + agenda + vote-count queries (the assembly page's data fetch) | 5.7 KB |
| `GET /api/report` | public turnout report: two aggregate queries over all assemblies and the funnel | 6.7 KB |
| `GET /api/earnings` (anonymous) | auth short-circuit; must answer 401 before any engine call | 61 B |
| `GET /members` | HTML shell for the member workspace (nested shell fetch + security headers) | 1.7 KB |

Not covered: authenticated writes, PDF generation, email/engine integrations,
the browser-side render and bundle download, TLS and the reverse proxy, and
concurrent load. This measures per-request latency for the public path, not
throughput.

The server runs with `NODE_ENV=production` and rate limits on, but every
external integration (`DATABASE_URL`, LLM, engine, YouTube, Sentry, e-mail) is
pinned empty so a developer's `.env` cannot change the result. The PGlite data
comes from the repository schema + seed, applied on every boot.

## Baseline

Reference host: Intel Core i7-10510U (4 cores / 8 threads), 31 GB RAM, Linux,
Bun 1.4.5, PGlite on the system temp directory. Two consecutive runs:

| Route | Status | p50 | p95 | Max | Budget (p95) | Verdict |
| --- | --- | --- | --- | --- | --- | --- |
| `/api/health` | 200 | 0.3–0.7 ms | 2.0–4.6 ms | 5.2 ms | < 100 ms | PASS |
| `/api/assembly?id=upfr-aga-2026` | 200 | 10.5–11.9 ms | 15.8–18.1 ms | 27.0 ms | < 300 ms | PASS |
| `/api/report` | 200 | 20.9–25.6 ms | 33.6–35.2 ms | 36.7 ms | < 500 ms | PASS |
| `/api/earnings` (anonymous) | 401 | 0.4–0.7 ms | 3.0–4.0 ms | 16.0 ms | < 100 ms | PASS |
| `/members` | 200 | 0.5–1.4 ms | 2.8–4.1 ms | 5.0 ms | < 300 ms | PASS |

Cold start: **5.7–8.0 s** (budget < 20 s). Most of it is PGlite start-up plus
applying the schema and the seed, which happens on every boot.

### Hardware caveat

A shared CI runner, a laptop on battery, or a machine with a busy neighbour can
be 2–4× slower than the reference. The budgets are deliberately 10–20× the
baseline so an order-of-magnitude regression still fails while ordinary runner
noise passes. If a specific environment is consistently slower, measure its own
baseline and compare against that — do not relax the shared budgets without
updating this document.

## Budgets

The budgets live next to the routes in `scripts/perf-check.ts`:

| Route | p95 budget | Why |
| --- | --- | --- |
| `/api/health` | 100 ms | Must stay a cheap liveness check. |
| `/api/assembly` | 300 ms | First data paint of an assembly page. |
| `/api/report` | 500 ms | Heaviest public query; computed on demand, never cached. |
| `/api/earnings` | 100 ms | Anonymous callers must be rejected before any engine lookup. |
| `/members` | 300 ms | Shell HTML should not wait on data. |
| Cold start | 20 s | Schema + seed + auth start-up; protects deploy health checks. |

The script exits **0** when every route is within budget and **1** on a missed
budget, an unexpected status, a missing expected body fragment, or an aborted
start-up. It stops the server and removes the throwaway directory in every
case.

## Running it

Locally (no database or network needed):

```bash
bun run perf:check
```

More samples for a noisier machine, or to compare two commits:

```bash
PERF_REQUESTS=100 bun run perf:check
```

Against an already running deployment (staging or production, read-only GETs
only):

```bash
PERF_BASE_URL=https://staging.example.org bun run perf:check
```

`PERF_BASE_URL` skips start-up and cold start, so only the route budgets apply.
Do not point it at a shared production deployment while measuring a release:
the samples are real requests and appear in access logs. Staging should have a
database with realistic content, otherwise the report and assembly numbers are
not comparable to the baseline.

In CI, run it after the typecheck and before deploy:

```bash
bun install --frozen-lockfile
bun run typecheck
bun run perf:check
```

`perf:check` refuses to run when `DATABASE_URL` is set and `PERF_BASE_URL` is
not: it is meant to measure its own isolated PGlite instance, and silently
falling back to a developer or production Postgres would make the result
irreproducible. Use `PERF_BASE_URL` to probe a Postgres-backed deployment.

## When it fails

1. Re-run once. A single outlier usually means a busy machine, not a regression.
2. Compare p50 as well as p95. A p50 move is a real change; a p95-only move with
   a flat p50 is noise or a cold path.
3. Look at the route that moved: `/api/report` and `/api/assembly` are the
   query-bound routes, `/members` and `/api/health` are mostly transport.
4. If a change is intentional, update the budget in `scripts/perf-check.ts`
   **and** the tables above in the same commit.

At the recorded baseline no route needed a query fix. `/api/report` runs two
aggregate queries and `/api/assembly` runs one assembly query, one agenda query
and (for signed-in members) the intention feedback queries; none showed
repeated or N+1 work at seed scale. That can change as the data grows —
re-measure before adding caches, and cache only the public report if a budget
is actually breached.
