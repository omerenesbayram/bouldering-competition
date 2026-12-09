# Bouldering Competition

A website for a yearly gym bouldering competition: sign-up, live leaderboards, a page per climber
and per boulder, and result entry for staff. Next.js pages on top of a separate Hono API, with
Postgres.

**Status:** project skeleton running locally; database and features next
([build plan](docs/05-build-plan.md)).

## Run it locally

Needs **Node 26** and **PostgreSQL 18 or newer** (developed on 19).

1. Install PostgreSQL (once). In PowerShell:

   ```powershell
   winget install PostgreSQL.PostgreSQL.18
   ```

   The installer asks for a password for the `postgres` superuser - choose one and keep it.

2. Create the app's database and user (once). Open **SQL Shell (psql)** from the Start menu, log in
   as `postgres`, and run (pick your own password):

   ```sql
   CREATE USER bouldering WITH PASSWORD 'choose-a-password';
   CREATE DATABASE bouldering OWNER bouldering;
   ```

3. Copy `.env.example` to `.env.local` and put that password into `DATABASE_URL`.

4. Install and start:

   ```powershell
   npm install
   npm run dev
   ```

   Site: http://localhost:3000 · API: http://localhost:3000/api/v1/health

## Documents

| Document | Contents |
|---|---|
| [decisions.md](docs/decisions.md) | What has been decided, and what is still open |
| [01-requirements.md](docs/01-requirements.md) | The competition format, users, sign-up form and pages |
| [02-data-model.md](docs/02-data-model.md) | Database tables and how they relate |
| [03-scoring.md](docs/03-scoring.md) | Open-round dynamic scoring, IFSC scoring, overall ranking |
| [04-architecture.md](docs/04-architecture.md) | API, pages, login, live updates, security, URLs |
| [05-build-plan.md](docs/05-build-plan.md) | Day-by-day plan and progress |
| [stack-comparison.md](docs/stack-comparison.md) | Next.js + Hono vs Django |
| [hosting-and-services.md](docs/hosting-and-services.md) | Cloud hosting options and costs, for later |
| [later.md](docs/later.md) | Everything postponed |
