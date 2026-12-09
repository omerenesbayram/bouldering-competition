# Stack comparison: Next.js + Hono vs Django (2026-12-09)

> **Decided 2026-12-09: Next.js + Hono** (decision 18). Kept for the reasoning; the recommendation
> below was Django.

Input for decision 18 in [decisions.md](decisions.md). Already decided: **option 2** - one repo,
one app serving API and UI, run locally first, with business logic separated from the UI so a
mobile app can be added later. (The earlier comparison of options 1-3 is in git history.)

## The two candidates

| | **Next.js + Hono** | **Django + Django Ninja** |
|---|---|---|
| Language | TypeScript, front and back | Python on the server; HTML templates + a little JavaScript (htmx) in the browser |
| How logic is separated | A Hono API in `api/`; the React pages call it over HTTP like any other client | A `services/` + `scoring/` Python layer. Both the HTML views and the JSON API (Ninja) are thin wrappers that call it |
| UI | React components, rendered on the server and interactive in the browser | Server-rendered HTML pages; htmx for partial updates (refresh a leaderboard, save a result without a page reload) |
| Database | Drizzle (TypeScript queries + migrations) | Django ORM + built-in migrations |
| Staff login | Built by us (or a library) | **Built in**: users, password hashing, sessions, password reset, permissions |
| Admin pages | Built by us | **Built-in admin site** generated from the models |
| Translations | next-intl, JSON files | **Built in** (gettext `.po` files); Turkish fully supported |
| API description for a mobile app | zod schemas → OpenAPI | Ninja: type hints → OpenAPI, automatically |
| Local setup | Node (installed) + Postgres | Python 3.14 (installed) + Postgres |

## Strengths and weaknesses

### Next.js + Hono

**Strengths**
- **Richest UI.** The staff judging page (big buttons, instant feedback, retry when the gym wifi
  drops, "not saved yet" markers) is natural in React.
- **The API is proven by the web UI.** Every page goes through it, so on day one of a mobile app the
  API already covers everything - no gaps.
- **One language everywhere**, and **React carries over to a React Native** mobile app.
- Huge ecosystem and plenty of examples; Hono is tiny and portable.

**Weaknesses**
- **More to build:** staff login, admin pages (rounds, boulders, gym grades, staff, confirm
  sign-ups), forms and validation are all ours. Roughly **1-2 days more** than Django.
- **Next.js moves fast.** A major version most years, and its server/client component model and
  caching rules are a learning curve of their own. For a site touched once a year, upgrades are the
  main maintenance cost.
- **More moving parts in one repo:** Next.js server, Hono API, Drizzle, next-intl, a generated API
  client. Each is simple; together they are a lot to learn while new to TypeScript.
- Server-rendered pages call their own API over HTTP - a little wasteful, but it keeps the rule
  honest.

### Django + Django Ninja

**Strengths**
- **Batteries included.** Login, admin, migrations, forms, translations, CSRF and other security
  defaults are part of Django, not assembled from libraries. Less code for us to write and for you
  to maintain.
- **The admin site** covers most of the admin side almost for free: rounds, boulders, gym grades,
  staff accounts, editing competitors, and a "confirm selected sign-ups" action. Fastest path to a
  working back office.
- **Very stable.** Long-term-support releases get 3 years of fixes; code written now will run
  largely unchanged for the next few editions. Ideal for a once-a-year project.
- **Python is easy to read**, and the scoring tests (pytest) read almost like the rules in
  [03-scoring.md](03-scoring.md).

**Weaknesses**
- **Less interactive UI.** Leaderboards, forms and the open-round scorecard grid are fine with
  htmx. The semi/final judging page with offline retry is the one page that wants real JavaScript;
  it would be a small standalone script (or one small React "island") calling the API.
- **The web UI does not use the JSON API for most pages** - HTML views call the service layer
  directly. Logic is still in one place, but the API only covers what we deliberately expose, so a
  mobile app may need a few endpoints added at that time. Discipline needed: **no logic in views**.
- **Two languages** if a React Native mobile app comes later (Python server, TypeScript app). That
  is normal, but nothing carries over the way React would.
- Slower per request than Node - irrelevant at our scale with a CDN cache in front.

## Side by side

| | Next.js + Hono | Django + Ninja |
|---|---|---|
| Time to first complete build | ~7 days | **~5 days** |
| Yearly maintenance | Higher (fast-moving Next.js) | **Lower** (stable, LTS) |
| Staff / admin pages | Hand-built | **Mostly free** (admin site) |
| Interactive staff UI | **Best** | Good; one page needs extra JavaScript |
| Mobile app later | **API complete from day one**; React → React Native | API covers what we expose; add endpoints as needed |
| Logic separation | Enforced by HTTP | Enforced by convention (service layer) |
| Learning for you | TypeScript + React + Next.js + Hono | Python + Django |
| Hosting later | Node server, or Vercel | Any Python server (VM, container) |

## Recommendation: Django + Django Ninja

For a small, yearly project maintained by one person, the deciding factors are **how much we have
to build** and **how little needs touching between editions**. Django wins both: the admin site and
built-in login remove whole days of work, and it changes slowly.

The mobile-app goal is still met: scoring and rules live in a plain Python service layer with
tests, and Ninja publishes a documented API on top of it. The one page that needs a richer UI - the
judging screen - gets a small piece of JavaScript.

**Pick Next.js + Hono instead** if a polished, app-like UI everywhere matters most, or if you expect
the mobile app soon and want the web UI to have already proven the API.
