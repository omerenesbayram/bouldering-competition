# Later

Everything deliberately postponed. Not in the first build; each item notes what the current design
already does to keep it cheap to add.

| Item | Raised | Notes |
|---|---|---|
| **Entry fee / online payment** | 2026-12-08 | Sign-ups already wait in `pending` until staff confirm, so payment slots in as one more condition before confirming. Needs a payment provider and its webhooks (a server endpoint - fine with any stack option). |
| **Cloud deployment** (hosting, managed or self-run database, domain, backups, monitoring) | 2026-12-09 | Build and run locally until close to the competition. Options, prices and the finals-night traffic estimate are in [hosting-and-services.md](hosting-and-services.md); leading candidates were a Hetzner VM or Cloud Run + Neon, behind Cloudflare. Budget ≤ $50/month; must stay up all year. Keep the app deployable as a plain container with a standard Postgres so any of them works. |
| **Big-screen TV mode** for the semi and final | 2026-12-07 | The round leaderboard data and live signal are already there; this is one more page layout. |
| **Custom domain** | 2026-12-04 | Free `*.vercel.app` (or similar) address until then. Moving is a DNS setting, no code change. |
| **Changing the open-round scoring formula** | 2026-12-04 | The pot and the flash bonus are now settings on each edition's open round (setup form, decision 23). Still postponed: a *different formula*, e.g. counting only the best N boulders. |
| **Changing the open-round tie rule** | 2026-12-07 | More tops → more flashes → both advance. Lives in the scoring module. |
| **Climbers' history across years** on their page | 2026-12-07 | `person` already links each year's `competitor` rows by email; this is a page, not a schema change. |
| **Real email sending** | 2026-12-09 | Sign-up now sends a confirmation link (decision 30), but locally it is only printed to the log. Pick an email service with hosting, and set up the sending domain (SPF / DKIM) so the mails do not land in spam. |
| **More emails** ("you are confirmed", reminders before the competition) | 2026-12-08 | Only the confirmation link for now. `sendEmail` is already there. |
| **Merging two persons** | 2026-12-09 | Someone who signs up with a new email becomes a new person. A staff tool to merge them is later. |
| **Climber accounts / self-service** (climbers editing their own details, logging their own results) | 2026-12-04 | Staff do both for now. |
