# CLAUDE.md

Website for a yearly gym bouldering competition (first edition spring 2027): sign-up, live
leaderboards, climber and boulder pages, staff result entry. Start with
[docs/decisions.md](docs/decisions.md) - it is the source of truth and wins over the other docs.
Architecture: [docs/04-architecture.md](docs/04-architecture.md).

## Environment

| | |
|---|---|
| OS | Windows 11, PowerShell + Git Bash |
| Node | v26, npm 11 |
| Stack | **Next.js 16** (App Router, Cache Components on) + **Hono 5** API + **Drizzle** + **zod 4** + **next-intl 4** + Tailwind 4; Vitest |
| Database | Local **Postgres** (`DATABASE_URL` in `.env.local`, see `.env.example`). No Supabase. |
| Hosting | Local only for now; cloud deployment is in [docs/later.md](docs/later.md) |

These are newer than most training data. **Read the bundled docs before using an API you are not
sure of**: Next.js in `node_modules/next/dist/docs/` (see [AGENTS.md](AGENTS.md)); for Hono 5,
the type definitions in `node_modules/hono/dist/types/`. In Next.js 16, `middleware.ts` is now
`proxy.ts`.

## Commands

| | |
|---|---|
| `npm run dev` | App at http://localhost:3000, API at http://localhost:3000/api/v1 |
| `npm test` | Vitest (API, scoring, translation-key parity) |
| `npm run lint` | ESLint, including the api/UI import boundary |
| `npm run typecheck` | Generates Next.js route types, then `tsc` |
| `npm run build` | Production build |
| `npm run db:generate` / `db:migrate` | Drizzle migrations from `api/db/schema.ts` into `drizzle/` |
| `npm run db:seed` (`-- --reset`) | Sample 2027 edition in the local database; `--reset` empties it first |

## Layout

- `api/` - the Hono API (`api/app.ts`), scoring, database, auth. **No Next.js or React imports.**
- `app/[locale]/...` - pages. `app/api/v1/[[...route]]/route.ts` is the only bridge into `api/`.
- `components/`, `lib/`, `i18n/`, `messages/` - UI side.

## Conventions

- **The owner is new to TypeScript.** Write plain, explicit code with comments explaining *why*.
  No clever type gymnastics; prefer a few extra lines over a dense one-liner.
- **All logic lives in the API.** Scoring, rankings, permissions, validation. The UI calls the API
  over HTTP and never computes points or touches the database. ESLint enforces the import boundary
  in both directions.
- **Store facts, compute scores.** The database holds what happened on the wall (`ascent` rows).
  While a round runs, points and ranks are never stored - `api/scoring` computes them per request.
  **When an admin finalizes a round**, its ranking is saved once in `round_result` and read from
  there; finalizing the edition saves `final_result`. Finalized results cannot change.
- **`api/scoring` is pure functions with Vitest tests.** No database or HTTP code in it.
- **Every ranking is per category** (Women, Men), and **everything is per edition** (year).
- **Personal data** (`person`, and city / experience / grade on `competitor`) is returned
  only by staff endpoints. Public endpoints use separate response types without those fields:
  every public response is passed through its zod schema in `api/routes/public-schemas.ts`
  (`sendJson`), which drops unlisted fields. New public endpoints must do the same, and be added
  to `api/openapi.ts`. (`/health` and `/openapi.json` are the exceptions: they return no data
  from the database.)
- **The pages keep a copy of the API's response shapes** in `lib/api-types.ts` (the import
  boundary keeps them out of `api/`). When a schema in `api/routes/public-schemas.ts` changes,
  update that file too.
- **Request flow:** `api/routes/` (HTTP) → `api/results/` (database; computed vs saved results)
  → `api/scoring/` (pure). Handlers get the database from `c.var.getDb()`, never `getDb()`
  directly, so tests can pass a rolled-back transaction (`createApi({ getDatabase })`).
- **Call the federation World Climbing**, its current name, in code and docs (`WorldClimbing` in
  type names, `worldClimbing` in variables, `world-climbing` in file names). Never use its old
  abbreviation anywhere in the repository.
- **API errors are codes** (`{ error: { code, message } }`, e.g. `BIB_TAKEN`), translated by the UI.
- **All UI text goes through next-intl** (`messages/en.json`, `messages/tr.json`). Add every key to
  both; a test fails if they differ.
- Schema changes are Drizzle migrations, never manual edits in the database. Rules that need
  another table are triggers in hand-written migrations (`drizzle-kit generate --custom`); they
  raise the API error code as their message (e.g. `ROUND_FINALIZED`).
- **Audit:** triggers write `audit_log`. A staff request must run in a transaction that first calls
  `set_config('app.staff_user_id', <id>, true)`, or the log will not say who made the change.
  `staffTransaction(c, ...)` in `api/auth/session.ts` does this; staff endpoints sit behind
  `requireStaff` and answer through their schemas in `api/routes/staff-schemas.ts`.
- `npm test` includes `api/db/database.test.ts` and the API tests, which need the local database
  migrated. They roll back everything they write (`withTestApi` in `api/test-support.ts`, which
  also collects the emails the API "sends").

## Open-round encoding

The open round records only flash / top / no top. In `ascent`: flash = `top_attempt = 1`,
non-flash top = `top_attempt = 2`, no top = no row, and `attempts` is null. Never display
`top_attempt = 2` as "2 attempts" for open-round boulders.
