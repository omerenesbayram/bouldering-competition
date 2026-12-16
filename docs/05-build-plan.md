# Build plan

Target: **site complete within about a week of work**, well ahead of the spring 2027 edition.
Built and run **locally**; cloud deployment comes later ([later.md](later.md)).

## Day 1 - Foundations
- [x] Next.js 16 + TypeScript + Tailwind + next-intl; EN / TR switch working.
- [x] Hono API mounted at `/api/v1` (health endpoint, error shape); lint rule keeping UI and API
  apart.
- [x] Vitest: API test, translation-key parity test.
- [x] Drizzle configured.
- [x] **Postgres installed locally** (PostgreSQL 19; `bouldering` user and database, password in
  `.env.local`).
- [x] Drizzle schema for every table in [02-data-model.md](02-data-model.md)
  (`api/db/schema.ts`); migrations `drizzle/0000_initial_schema.sql` and the hand-written
  `drizzle/0001_triggers.sql` (route category, ascent shape and finalized round, audit log).
  Tested in `api/db/database.test.ts` against the local database.
- [x] Seed script (`npm run db:seed`, `scripts/seed.ts`): a 2027 edition with 150 sign-ups in two
  categories (133 confirmed), 35 open boulders with random results, a semi and a final with
  separate boulders per category, `admin` and `referee` logins. Same data on every run. The semi
  and final have no climbers yet: they come from finalizing the open round (day 2 and day 6).

## Day 2 - Scoring and public API
- [x] `api/scoring`: shared pot (pot and flash multiplier taken from the round), World Climbing points,
  countback, overall ranking - with tests from the worked examples in
  [03-scoring.md](03-scoring.md).
- [x] Public endpoints: editions, leaderboards, boulders, climbers; OpenAPI description. Finalized
  rounds and editions are read from `round_result` / `final_result`. API tests against the local
  database, including a check that no personal data reaches a public response.

## Day 3 - Public pages
- [x] Overall leaderboard, round page, climber page, boulder page, registered climbers list - in
  both languages, polling while a round's results can change. The home page sends visitors to the
  current edition. Category tabs are kept in the URL (`?category=women`).

## Day 4 - Sign-up and staff competitors
- [x] Sign-up form + endpoint (age ≥ 13, minors notice, KVKK checkbox with a privacy notice page,
  honeypot, rate limit per IP and per email), "check your email" page.
- [x] Email confirmation: `signup_request`, `sendEmail` printing to the log, verify page with its
  button, person found or created by email, `ALREADY_REGISTERED`, cleanup of old requests. Tests:
  a returning email gets a new competitor on the same person; a second sign-up for the same edition
  is refused; an expired or used link is refused.
- [x] Staff login (own sessions, rate-limited); pending list, confirm / parental consent, desk
  registration, grade overview. Confirming enters the climber into the open round.

## Day 5 - Result entry
- Open-round scorecard entry; semi/final judging page with retry when offline.

## Day 6 - Admin
- Editions page and **edition setup form** (creates the draft edition, rounds, boulders, grades);
  publish.
- Rounds, boulders, gym grades, start order, staff accounts.
- Close round; **Finalize round** (saves `round_result`, promotes qualifiers) and reopen.
- **Finalize edition** (saves `final_result`, edition becomes read-only) and reopen.
- Public endpoints read saved results for finalized rounds and editions. Test: saved results equal
  the live ones.

## Day 7 - Polish
- Phone testing, Turkish text review, empty states, error messages.

## Later
See [later.md](later.md): cloud deployment, payment, big-screen mode, and the rest.
