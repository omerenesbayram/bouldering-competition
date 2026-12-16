# Architecture

Decisions 18-18b in [decisions.md](decisions.md): one Next.js app that also serves a Hono API,
TypeScript, local Postgres, no Supabase. Cloud hosting comes later ([later.md](later.md)).

## Principle: one API owns the logic

Every rule - scoring, rankings, who qualifies, who may write what, what personal data is visible -
lives in the **API** (`api/`, served at `/api/v1`). The web pages are only a client of that API:
they show what it returns and send what the user typed. A mobile app or a different web UI later is
a new client, not a move of logic.

## The pieces

```mermaid
flowchart LR
    B[Browser] -->|pages| N[Next.js pages<br/>app/]
    B -->|JSON, polling| API
    N -->|JSON over HTTP| API[Hono API /api/v1<br/>api/]
    API --> S[api/scoring<br/>pure functions]
    API -->|Drizzle + postgres driver| PG[(Postgres<br/>local for now)]
```

| Part | Tech | Job |
|---|---|---|
| **API** | **Hono** in `api/` | All endpoints, validation (zod), permissions, staff sessions. Knows nothing about React or Next.js. |
| **Scoring** | Plain TypeScript in `api/scoring/` + **Vitest** | Pure functions: ascents in, rankings out. |
| **Database** | **Postgres** + **Drizzle** (typed queries, SQL migrations) | Only `api/` touches it. |
| **Web** | **Next.js** (App Router) + **Tailwind** + **next-intl** | Pages. Calls the API over HTTP only. |

**One app, two halves.** Next.js runs the server; a single file,
`app/api/v1/[[...route]]/route.ts`, hands every `/api/v1/*` request to the Hono app. That file is
the only place the web side imports from `api/`, and a lint rule enforces it. Because the Hono app
does not depend on Next.js, it can later run on its own (Node, container, serverless) with a
small entry file.

## Local development

- `npm run dev` starts Next.js at `http://localhost:3000`; the API is at
  `http://localhost:3000/api/v1`.
- Postgres runs locally (installed on Windows). Connection string in `.env.local`
  (`DATABASE_URL`), never committed.
- `npm run db:migrate` applies migrations; `npm run db:seed` fills a fake 2027 edition.
- `npm test` runs the scoring tests, and the database and API tests against the local database.

## API contract

- Versioned under `/api/v1`. JSON in and out. Validation with **zod**.
- An **OpenAPI** description at `/api/v1/openapi.json`, generated from the zod schemas
  (`api/openapi.ts`), so a mobile app can generate a typed client.
- Errors have one shape: `{ "error": { "code": "BIB_TAKEN", "message": "..." } }`. The UI
  translates codes.
- **Every public response goes through its zod schema** (`api/routes/public-schemas.ts`) before
  it is sent. Zod drops any field the schema does not list, so personal data cannot reach a
  public response by accident.
- How a request is answered: `api/routes/` (HTTP: parameters, errors, response shape) →
  `api/results/` (loads from the database, decides computed vs saved) → `api/scoring/` (pure
  functions).

### Endpoints (first cut)

Public (built on day 2). Endpoints with `?category=` return every category unless one is asked
for, so a page with Women / Men tabs needs one request.

| Method + path | Returns |
|---|---|
| `GET /editions` | Published editions (not drafts), newest first, current one marked |
| `GET /editions/{year}` | Edition, categories, rounds and their status |
| `GET /editions/{year}/leaderboard?category=` | Overall ranking (`provisional` until the edition is finalized) |
| `GET /editions/{year}/rounds/{kind}/leaderboard?category=` | Round ranking (`provisional` until the round is finalized) |
| `GET /editions/{year}/rounds/{kind}/boulders?category=` | Boulders with tops, flashes, current value |
| `GET /editions/{year}/boulders/{label}` | Who topped / flashed / zoned it, attempts |
| `GET /editions/{year}/competitors?category=` | Registered climbers list: confirmed only, public fields |
| `GET /editions/{year}/competitors/{bib}` | Public profile + result on every boulder per round |
| `GET /openapi.json` | The OpenAPI 3.1 description |

Cache headers: `s-maxage=3` while results can change, `s-maxage=300` for finalized rounds and
editions.

Sign-up (built on day 4). `GET /editions/{year}` also says `registrationOpen`.

| Method + path | Returns |
|---|---|
| `GET /editions/{year}/registration` | Is sign-up open; form options (categories, experience, Font and gym grades, age rules) |
| `POST /editions/{year}/registrations` | Sign up. Honeypot field, rate-limited per IP and per email. Saves a `signup_request` and emails the link. Always answers `202 { "status": "check_email" }`, so it never reveals whether an email is already registered. Errors: `VALIDATION_ERROR` (with `fields`), `AGE_TOO_YOUNG`, `REGISTRATION_CLOSED`, `RATE_LIMITED` |
| `POST /editions/{year}/registrations/verify` | `{ token }` from the emailed link. Creates the person (or finds them by email) and the `pending` competitor; returns the bib. Errors: `TOKEN_INVALID`, `TOKEN_USED`, `TOKEN_EXPIRED`, `ALREADY_REGISTERED`, `REGISTRATION_CLOSED` |

Staff (referee or admin). Built on day 4, except result entry. Staff responses carry personal
data, go through their schema in `api/routes/staff-schemas.ts`, and are sent `no-store`.

| Method + path | Does |
|---|---|
| `POST /auth/login`, `POST /auth/logout`, `GET /auth/me` | Staff session. Login is rate-limited per IP; one `LOGIN_FAILED` for every kind of failure |
| `GET /editions/{year}/staff/competitors?search=&status=` | List with personal data, pending first |
| `POST /editions/{year}/staff/competitors` | Register someone at the desk (same form, no email step). Starts `pending` |
| `PATCH /editions/{year}/staff/competitors/{bib}` | Edit details, record parental consent, apply or dismiss a returning climber's changed name / birthday, confirm / reject / withdraw. Confirming checks age and parental consent (`PARENTAL_CONSENT_REQUIRED`) and enters the climber into the open round |
| `GET /editions/{year}/staff/grade-overview` | Grade counts per category (pending and confirmed) for route setters |
| `PUT /editions/{year}/ascents/{bib}/{label}` | Set one result. Open: `{ "result": "flash" \| "top" \| "none" }`. Semi/final: `{ attempts, zoneAttempt, topAttempt }` |
| `GET /editions/{year}/rounds/{kind}/judging/{label}` | Start list for a boulder with current results |

Admin only:

| Method + path | Does |
|---|---|
| `POST /editions` | Create an edition from the setup form (below). Returns it as a `draft` |
| `PATCH /editions/{year}` | Edit name, dates; `{ "status": "active" }` publishes a draft |
| `POST /editions/{year}/rounds/{kind}/close` | Stop result entry (`live` → `closed`) so admins can check the results |
| `POST /editions/{year}/rounds/{kind}/finalize` | Save `round_result`, promote the top N per category into the next round, set `finalized` - one transaction. Refused with `PREVIOUS_ROUND_NOT_FINALIZED` if the round before is not finalized |
| `POST /editions/{year}/rounds/{kind}/reopen` | Delete the round's `round_result` and the next round's entries, back to `closed`. Refused with `NEXT_ROUND_STARTED` once the next round has results |
| `POST /editions/{year}/finalize` | Save `final_result`, set the edition `finalized`. Refused with `ROUNDS_NOT_FINALIZED` until every round is finalized |
| `POST /editions/{year}/reopen` | Delete `final_result`, back to `active` |

Plus rounds, boulders, gym grades, start order and staff accounts.

Public read endpoints do not change shape when a round or edition is finalized: the API reads the
saved results instead of computing them, and the page cannot tell the difference. Responses for a
finalized round can be cached for a long time.

### Edition setup form

A first cut - the questions will be refined. Submitting it creates, in one transaction, the
edition (`draft`), its categories, its rounds and numbered boulders, and its gym grades.

| Section | Question | Default |
|---|---|---|
| Edition | Year, name | next year, "Boulder Cup {year}" |
| | Registration opens / closes | empty, set later |
| Categories | Which categories | Women, Men |
| Open round | Start and end date | empty |
| | Number of boulders (shared by all categories) | 35 |
| | Points per boulder | 1000 |
| | Flash multiplier | 1.2 |
| Semi-final | Is there a semi-final? | yes |
| | Climbers per category advancing into it | 24 |
| | Boulders per category | 4 |
| Final | Is there a final? | yes |
| | Climbers per category advancing into it | 8 |
| | Boulders per category | 4 |
| Gym grades | Copy last edition's colour grades? | yes |

Boulders get labels automatically (`O-1`... for the open round, `W-S1`, `M-F1`... for
semi/final), which admins can edit before publishing, along with colours.

`PUT` with the full new state makes undo trivial and a retried request harmless.

## Staff login

Our own, small and standard:

- Staff accounts in `staff_user` with a password hash (**bcrypt**). Admins create referee accounts.
  (Until the admin pages exist, `npm run db:seed` creates an `admin` and a `referee` login.)
- Logging in creates a row in a `session` table and sets an **httpOnly, SameSite cookie** with a
  random token. The table stores only a SHA-256 hash of the token. The API checks it on every
  staff request. Logging out deletes the row; sessions expire after about 12 hours.
- Later, a mobile app can use the same token as a bearer token.
- Login attempts are rate-limited.

## Email

Used only for the sign-up confirmation link (decision 30).

- `api/email/` has one function, `sendEmail({ to, subject, text, html })`, behind which the
  sender can be swapped.
- **Locally** the sender prints the email, link included, to the server log - nothing leaves the
  machine. The link starts with `PUBLIC_SITE_URL` (default `http://localhost:3000`), never with
  the address the request came in on. A real email service (SMTP or an email API) is chosen with hosting ([later.md](later.md)).
- The email is in the language the form was filled in.
- The verify page shows a **"Confirm my sign-up" button** that sends the token; opening the link
  alone does not register anyone. Some mail programs open links on their own to scan them, and
  that must not complete a sign-up.

## Live updates

**Polling.** Leaderboard, climber and boulder pages re-fetch from the API every ~5 seconds while a
round's results can change (`live`, or `closed` while admins check them), and stop once it is
finalized. Polling pauses while the browser tab is hidden and catches up when it is shown again;
a failed refresh keeps the last results on screen with a warning. (`lib/use-api.ts`)

**Public pages load their data in the browser.** Each page under `/[locale]/[year]` is a static
shell; the edition (`components/edition/EditionProvider.tsx`) and the results are fetched from the
API after it loads, exactly as a mobile app would. Pages export `instant = false`, which tells
Next.js not to expect server-prepared content there. Public `GET` responses carry a short cache header
(`s-maxage=3`), so a CDN placed in front later absorbs the finals-night crowd. No websockets, no
connection limits.

## Security

| Concern | Handled by |
|---|---|
| Who can write what | Checked in the API per endpoint (public / referee / admin). Referees write results only while a round is `live`; admins also while it is `closed`. Results of a `finalized` round cannot be changed (`ROUND_FINALIZED`), and a trigger on `ascent` backs this up. Nothing in a `finalized` edition can be changed (`EDITION_FINALIZED`). |
| Personal data | Only staff endpoints return email, phone, birthday, city, experience, grade. Public endpoints use separate response types without those fields. |
| Database | Reachable only by the API (local now; private network or credentials-only later). |
| Sign-up spam and duplicates | Honeypot field + per-IP and per-email rate limit now; Cloudflare Turnstile when deployed. Email confirmation before anything is registered; one competitor per person per edition, enforced by a unique constraint. The sign-up answer never reveals whether an email is already registered. |
| Audit | Database triggers write `audit_log` on every change to `ascent`, `competitor`, `person`, `round`, `competition`. |
| Minimum age, consent | Checked in the API on sign-up and on confirm, not only in the form. |

## Languages

- Page URLs start with the language: `/en/...` or `/tr/...`; `/` redirects by browser language and
  to the current edition.
- EN / TR switch in the header keeps you on the same page.
- UI text in `messages/en.json` and `messages/tr.json`; a check fails if a key is missing from
  either. The API returns codes and both-language names, never translated sentences.

## Page URLs

All under `/[en|tr]/[year]`. Category is a tab (`?category=women`).

| URL | Page | Access |
|---|---|---|
| `/` | Overall leaderboard | public |
| `/register` | Sign-up form, then "check your email" | public, while registration is open |
| `/register/verify?token=` | Opened from the emailed link: confirms the sign-up, shows the bib | public |
| `/climbers` | Registered climbers list | public |
| `/climbers/[bib]` | Climber page | public |
| `/rounds/open` · `/semi` · `/final` | Round leaderboard + boulders | public |
| `/boulders/[label]` | Boulder page | public |
| `/staff/login` | Staff login | public |
| `/staff/competitors` | Pending sign-ups, confirm, edit, register at the desk | staff |
| `/staff/grades` | Grade overview for route setters | staff |
| `/staff/results/open` | Open-round scorecard entry | staff |
| `/staff/results/[round]/[label]` | Semi/final judging for one boulder | staff |
| `/admin/editions` | All editions with their status; "New edition" button | admin |
| `/admin/editions/new` | Edition setup form | admin |
| `/admin/editions/[year]` | One edition: publish; per round close, check, **Finalize round**, reopen; **Finalize edition**, reopen | admin |
| `/admin/...` | Rounds, boulders, gym grades, start order, staff | admin |

The admin pages are not under `/[year]`, because they manage the editions themselves; the other
staff pages are, like the public ones.

## Project layout

```
bouldering-competition/
  api/                      Hono app - no Next.js or React imports
    app.ts                  builds the Hono app, mounts route groups
    env.ts                  what handlers reach through c.var (the database)
    openapi.ts              builds /openapi.json from the zod schemas
    routes/                 public, staff, admin endpoints + their zod response schemas
    results/                loads results from the database and runs the scoring on them
    scoring/                pure scoring functions + *.test.ts
    db/
      schema.ts             Drizzle table definitions
      client.ts             database connection
    http.ts                 sendJson (response through its schema), error codes, reading bodies
    auth/                   password hashing, sessions, tokens, rate limits
    email/                  sendEmail(); prints to the log locally; email texts (EN / TR)
    registration/           sign-up rules (pure, tested) and creating / changing competitors
  app/                      Next.js pages
    [locale]/[year]/...     page routes (URLs above)
    api/v1/[[...route]]/route.ts   mounts the Hono app - the only web → api import
  components/               leaderboard table, result badges, language switch...
  lib/api-client.ts         typed client for the API, used by pages
  messages/                 en.json, tr.json
  i18n/                     next-intl configuration
  drizzle/                  generated SQL migrations + hand-written triggers
  scripts/seed.ts           fake edition for development
  docs/
```
