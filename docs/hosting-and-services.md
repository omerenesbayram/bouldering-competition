# Hosting, services and frameworks (2026-12-08)

Input for decision 18 in [decisions.md](decisions.md). Option 1 (Next.js talking straight to
Supabase) is ruled out; this compares setups for **option 2** (one deployable app with an API) and
**option 3** (separate API and frontend).

Constraints: **≤ $50/month**, site **up all year** (low traffic), a peak of **700-1000 people for
1-2 hours** on finals night, a **mobile app** possible later, and an interest in **Go**.

Prices were checked on 2026-12-08 and move often (Hetzner raised prices twice in 2026) - confirm at
order time. VAT not included.

## What the peak actually means

1000 phones refreshing a leaderboard every 5-10 seconds is **at most ~200 requests per second**.
A semi or final leaderboard is 24 climbers × 4-5 boulders - tiny to compute.

- Put **Cloudflare (free)** in front and cache public leaderboard responses for ~3 seconds. The
  origin server then sees a few requests per second, whatever the crowd size.
- Even with no cache at all, a Go server on a 2-core VM handles this comfortably; Django or Node
  would too, with a little more headroom needed.
- **Live updates by polling**, not websockets: no connection limits to hit, and it works through the
  CDN cache.

So the peak does not decide the stack. Any setup below handles it.

## Do we need Supabase?

**No.** With our own API, Supabase's two most distinctive pieces - the automatic Data API and
Row Level Security - are unused, and live updates are done by polling. What is left is **managed
Postgres plus staff login**. Staff login for ~15 accounts is a small amount of code in any
framework (and built in to Django).

Database choices:

| Option | Monthly | Good | Bad |
|---|---|---|---|
| **Postgres on our own VM** (same machine as the app) | **€0 extra** | Cheapest; no limits, no pausing; standard Postgres, nothing to migrate later | **We are the DBA**: backups, upgrades, disk space. Scripted once, but it is ours to watch |
| **Supabase Pro** | **$25** (includes the $10 Micro compute) | Managed, daily backups, never pauses; Auth included | Most of what we pay for goes unused |
| **Supabase Free** | $0 | - | **Pauses after ~1 week of low activity** - conflicts with "up all year" |
| **Neon** (serverless Postgres) | Free plan: $0 with sleep after 5 min idle. Launch: pay per use, $0.106 per compute-hour - roughly **$5-19** | Managed, backups, branches; sleeps when idle so off-season is near free | Waking from sleep adds a short delay to the first request; usage-based bill |

Both "managed" options mainly buy **not having to own backups**. On a VM that is a nightly
`pg_dump` copied to Cloudflare R2 (free up to 10 GB) plus Hetzner's snapshot backups - a script I
would write and you would test once before the competition.

## Frameworks I am comfortable writing this in

### Option 2 - one app that serves pages and the API

| Framework | Language | Notes |
|---|---|---|
| **Next.js + Hono** | TypeScript | The current docs. Rich interactive UI. Best hosted on Vercel (Pro $20 for commercial use) or on a VM. |
| **Django + Django Ninja** | Python | **Built-in admin site** (rounds, boulders, staff, gym grades come almost free - saves ~1 day), built-in login, migrations, strong Turkish i18n. Pages rendered on the server, with **htmx** for interactive bits. Ninja adds a typed JSON API with an OpenAPI description for a mobile app later. |
| **Go (one binary)** | Go | Go serves both the JSON API and server-rendered HTML pages (`html/template` + htmx). One small binary, very cheap to host. Staff pages with offline retry are harder without a JS framework. |
| **ASP.NET Core** | C# | Razor Pages + minimal APIs. You know the language; mature, fast. |

(Rails and Laravel would also work; no reason to prefer them here.)

### Option 3 - separate API and frontend

**API in Go**, as you prefer:

| Piece | Choice | Why |
|---|---|---|
| HTTP | Go standard library `net/http` (method + path routing built in since Go 1.22) | No framework to learn; what you learn is plain Go |
| Database | **pgx** driver + **sqlc** | You write SQL; sqlc generates type-safe Go functions from it. Readable, no ORM magic |
| Migrations | **goose** | Plain `.sql` files, run on deploy |
| Validation, auth | Small hand-written code; `bcrypt` passwords, session cookie (token later for the mobile app) | ~15 staff accounts, nothing exotic |
| API description | OpenAPI file, kept with the code | Frontend and future mobile app generate typed clients from it |
| Tests | Go's built-in `testing` | Scoring tests are table-driven - a very natural fit for Go |

**Frontend**, one of:

| Choice | Hosting | Notes |
|---|---|---|
| **React + Vite** (single-page app) | **Cloudflare Pages - free**, commercial use allowed | Just static files: nothing to run or patch. Polling built in via TanStack Query. Link previews in WhatsApp show a generic card, not the specific climber. **Recommended.** |
| Next.js | On the same VM (Node) | Server-rendered, per-page link previews. One more process to run. |
| SvelteKit | Either | Lighter, but React knowledge carries over to a React Native mobile app later. |

A mobile app later: **React Native (Expo)** reuses React knowledge; **Flutter** is the other good
choice. Either talks to the same Go API.

## Setups and what you pay

| | **A. Option 2, managed** | **B. Option 2, VM** | **C. Option 3, Go + VM** *(recommended)* |
|---|---|---|---|
| App | Next.js + Hono on **Vercel Pro** | Django (or Go monolith) on a **Hetzner VM** | **Go API** on a Hetzner VM; **React** on Cloudflare Pages |
| Database | **Supabase Pro** (or Neon) | Postgres on the VM | Postgres on the VM |
| Monthly | **~$45** ($20 + $25), or ~$25-40 with Neon | **~€7-9** | **~€7-9** |
| Ops work | Almost none | VM upkeep (scripted) | VM upkeep (scripted) |
| Lock-in | Medium (Vercel, Supabase) | None | None |

Hetzner VM: **CX23** (2 vCPU, 4 GB) ≈ €5.49 + €0.50 IPv4, plus 20% for automatic backups ≈ €1.10.
It has been intermittently sold out in 2026; the fallbacks are Hetzner's CAX (ARM) line or a
DigitalOcean / similar 2 GB droplet at a similar price. Pick a German or Finnish region (~50 ms from
Türkiye).

### Services list - setup C

| Service | Used for | Cost |
|---|---|---|
| **Hetzner Cloud** | VM running Docker Compose: **Caddy** (automatic HTTPS) + **Go API** + **Postgres** | ~€7-9/month incl. backups |
| **Cloudflare** | DNS; CDN cache in front of the API; **Pages** hosting the React app; **Turnstile** bot check on sign-up; **R2** storage for nightly database dumps; domain registration at cost | Free (domain ~$10-15/**year**) |
| **GitHub** | Code; **Actions** build and deploy on every push | Free |
| **Uptime monitor** (UptimeRobot or Better Stack) | Alerts you if the site goes down | Free |
| **Sentry** (optional) | Error reports from API and browser | Free tier |

**Total: about €8-10/month plus ~$12/year for the domain** - well under the $50 budget, which
leaves room to temporarily move to a bigger VM for competition week (a few minutes' downtime, cents
of cost) or to switch the database to a managed one later.

One consequence: the VM route needs **a real domain from the start** (HTTPS certificates need a
hostname). The free `*.vercel.app` address goes away; Cloudflare Pages gives a free `*.pages.dev`
address for the frontend, but the API needs the domain.

### Services list - setup A, for comparison

| Service | Used for | Cost |
|---|---|---|
| Vercel Pro | Next.js app + API (commercial use needs Pro) | $20/month (includes $20 usage credit) |
| Supabase Pro | Postgres, backups, staff Auth | $25/month (includes Micro compute) |
| Cloudflare | Turnstile; domain (optional) | Free |
| GitHub, uptime monitor | as above | Free |

**Total: ~$45/month** - inside the budget but near its top, and mostly paying for convenience.

## Recommendation: setup C - Go API + React, one Hetzner VM, Cloudflare in front

1. **Matches the goals**: Go to learn, a real API for the mobile app, frontend replaceable.
2. **Cheapest by far** (~€9 vs ~$45) and with **no free-tier traps**: nothing pauses, no commercial
   use restrictions, no connection caps.
3. **Finals night is a non-event** with a 3-second Cloudflare cache in front of a Go server.
4. **No lock-in**: Postgres, Docker and a Go binary run anywhere.

**The price is ops and time:** about 1-2 extra days versus Django (no built-in admin; the admin
pages are hand-built), and the VM is ours to look after. I would put all of that in the repo -
Docker Compose file, Caddy config, backup script, a one-page runbook - so recreating the server is a
script, not a memory exercise.

**When to choose B (Django) instead:** if the fastest build and the least code to maintain matter
more than learning Go. The Django admin alone covers most of the staff/admin pages.

## AWS, Azure and Google Cloud free tiers (added 2026-12-08)

The big three's free offers come in two kinds: **time-limited** (free for a while, then normal
prices - which are higher than Hetzner's) and **always free but small**.

| Provider | What is free | Catch |
|---|---|---|
| **AWS** | New accounts (since July 2025): **$100-200 in credits, for up to 6 months**. | After 6 months it is ordinary pay-as-you-go. A small EC2 VM plus a public IPv4 address plus a managed Postgres (RDS) is roughly **$25-35/month** - several times Hetzner. Lightsail ($5-12/month VMs) is AWS's Hetzner-like product. |
| **Azure** | **12 months**: a B1s VM (1 vCPU, 1 GB) and a managed **PostgreSQL** Flexible Server (B1ms, 32 GB) for 750 hours/month each; plus $200 credit for the first 30 days. | Year two is list price: roughly **$20-30/month** for the same pair. The free App Service tier is limited to minutes of CPU per day - unusable for the peak. |
| **Google Cloud** | **Always free**: one **e2-micro** VM (shared CPU, 1 GB RAM) in a few US regions. **Cloud Run** (runs a container on demand): 2 million requests and a large compute allowance **every month**, any region. $300 credit for 90 days. | The e2-micro is tiny and far away (US only, ~150 ms+ from Türkiye) with very little free outbound traffic. Cloud SQL (managed Postgres) is **not** free. |

Time-limited offers are a poor fit for a yearly competition: the first edition may fall inside the
free window, the second will not, and the migration would land in our lap a year from now.

### The one that does fit: Google Cloud Run + Neon

The traffic shape here - idle most of the year, one 2-hour spike - is exactly what "serverless"
hosting is built for: you pay per request, it scales to zero when idle, and it scales out on its own
under load.

| Service | Used for | Cost |
|---|---|---|
| **Google Cloud Run** (region `europe-west3`, Frankfurt) | Runs the Go API (or Django) as a container. Starts instances when requests come, stops them when idle. | **Very likely $0** - the monthly free allowance is far above our traffic, especially with Cloudflare caching in front |
| **Neon** (region Frankfurt) | Managed Postgres; sleeps when idle | **$0** on the free plan most of the year; Launch plan (pay per use, a few dollars) during competition months so it does not sleep |
| Cloudflare, GitHub, uptime monitor, domain | as in setup C | Free + ~$12/year |
| Nightly backup | GitHub Actions scheduled job: `pg_dump` → Cloudflare R2 | Free |

**Total: about $0-10/month.**

| | Hetzner VM (setup C) | Cloud Run + Neon |
|---|---|---|
| Monthly cost | Fixed ~€8-10 | ~$0 most months, a few dollars in competition months |
| Server upkeep | OS updates, Docker, disk, backups - ours | **None**: no operating system to patch; database backups managed by Neon (plus our nightly dump) |
| Finals night | One server + Cloudflare cache; we size it | Scales out by itself (we set a maximum instance count as a cost cap) |
| First request after idle | Instant | **Slower** (cold start): about 0.5-1 s for Go plus Neon waking up; Django noticeably slower (several seconds). During competition weeks, keep 1 instance warm and Neon awake - a few dollars |
| Bill risk | None - fixed price | No hard spending cap by default. Mitigated with **budget alerts** and a **maximum instance count** |
| Complexity to learn | Linux server, Docker Compose, Caddy | Docker, Google Cloud console and permissions (IAM), Neon |
| Lock-in | None | Low: it is a standard container and standard Postgres; moving to a VM later is easy |

### Updated recommendation

- **Option 3 in Go: Cloud Run + Neon** is now my first choice. It removes setup C's main
  downside (looking after a server), costs about nothing outside competition weeks, and Go's fast
  startup makes cold starts barely noticeable.
- **Hetzner VM** remains the pick if you prefer a fixed, predictable bill, one box you fully
  control, and no per-request pricing to think about.
- **Django** works on either, but on Cloud Run its slower startup makes the first off-season visit
  sluggish; it is happier on the VM.
- **AWS and Azure** only make sense if you want experience with those specific clouds; their free
  offers expire and the steady-state price is higher than both options above.
