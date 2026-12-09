# Decisions

What has been decided, and what is still open. Other docs follow this one; if they disagree, this
one wins and the other doc is out of date.

## Decided

### Structure (2026-12-04, updated 2026-12-07)
| # | Question | Decision |
|---|---|---|
| 1 | Categories | **Men and Women, ranked separately.** |
| 2 | Field size | **24 semi-finalists and 8 finalists per category.** |
| 3 | Tie at a cut-off | **Countback, World Climbing (IFSC) style**: broken by the rank in the previous round. |
| 4 | Open-round tie (no previous round) | **More tops wins, then more flashes; if still tied, both advance.** May change later. |
| 5 | Boulders per round | **Open round: shared by both categories. Semi and final: separate boulders per category.** |

### Open round
| # | Question | Decision |
|---|---|---|
| 6 | Who enters results | **Paper scorecards, typed in by staff.** Climbers never log in. |
| 7 | What is recorded | **Flash, top, or no top.** No attempt counts, no zones. |
| 8 | Scoring | **1000-point pot per boulder, shared by the climbers *of the same category* who topped it; flash × 1.2.** All boulders count. These are the defaults; the edition setup form can change the pot and the flash multiplier per edition (decisions 23, 29). |
| 9 | Live leaderboard | **Live all week.** |

### Semi-final and final
| # | Question | Decision |
|---|---|---|
| 10 | Scoring | **Current World Climbing (IFSC) points: top 25, zone 10, −0.1 per failed attempt.** |
| 11 | Zones | **Every semi/final boulder has a zone hold.** |
| 12 | Referees | **One referee per boulder.** |

### Product
| # | Question | Decision |
|---|---|---|
| 13 | Registration | **Public sign-up form** on the site, which creates the competitor profile. Staff can also register people. Fields in [01-requirements.md](01-requirements.md). (Changed 2026-12-07; was staff-only.) |
| 14 | Highest grade question | **Optional radio choice**: Font scale or the gym's colour grades, plus "I don't know / prefer not to say". |
| 15 | Big-screen TV mode | **Deferred.** Not in the first build. |
| 16 | Editions | **A yearly competition.** URLs, UI and tables are per edition (`/2027/...`), and a person's history can carry across years. (Changed 2026-12-07; was one-off.) |
| 17 | Language | **English and Turkish, switchable** on every page. |

### Registration (2026-12-08)
| # | Question | Decision |
|---|---|---|
| G | Bib numbers | **Assigned automatically** at sign-up (next free number in the edition). |
| H | Approval | **Every sign-up starts as `pending`; a staff member confirms it** at the desk. Only confirmed competitors are in the competition. Payment may be added later. |
| I | Age | **Minimum age 13.** The form refuses younger climbers. **Under-18s**: a parent signs a paper consent form **in person at the desk**; staff tick "parental consent received" before confirming. The form tells minors this up front. |
| J | Privacy | **A generic KVKK consent checkbox at the bottom of the form.** |
| K | Gym colour grades | **Blue, Gray, Orange, Pink, Red** (easiest → hardest). Green and Yellow are left out - they are for absolute beginners. |
| L | Experience options | **< 1 year, 1-2, 3-5, 6-10, more than 10 years.** |
| M | After signing up | **A "check your email" page, then a confirmation page once the link in the email is clicked** (decision 30; was "confirmation page only, no email"). A public **registered climbers list** lets people find their name. |
| N | Registration deadline | **Closes more than a week before the competition**, because route setters need the grade answers to set the boulders. Staff get a grade-distribution overview per category. |

### Technical
| # | Question | Decision |
|---|---|---|
| 18 | Stack | **Option 2: one repo and one app serving both the API and the UI** (2026-12-09). Business logic stays separated from the UI so a mobile app or another UI can be added later. Framework: **Next.js + Hono, TypeScript** (2026-12-09) - comparison with Django in [stack-comparison.md](stack-comparison.md). Option 1 and option 3 (Go) are ruled out. |
| 18b | Supabase | **Not used for now.** Local Postgres; staff login, sessions and live updates (polling) are our own code, so the app runs on any Postgres and any Node host. |
| 18a | Environment | **Build and run locally first**: local web server, local Postgres. Cloud hosting is chosen later, close to the competition - see [later.md](later.md). Constraints for that choice: **≤ $50/month**, up all year, peak **700-1000 people for 1-2 hours** ([hosting-and-services.md](hosting-and-services.md)). |
| 19 | API | **Business and scoring logic must not live in the UI**, so the UI can be replaced by another framework. How the API is deployed is part of decision 18. |
| 20 | Dates | Competition in **spring 2027**, date not set. Target: **site built within a week**. |
| 21 | Domain | **Free `*.vercel.app` address** for demos. Custom domain later. |

### Setting up and finishing an edition (2026-12-09)
| # | Question | Decision |
|---|---|---|
| 22 | Creating an edition | **A setup form in the admin pages.** It creates the edition as a `draft` (not public) with its categories, rounds, numbered boulders and gym grades in one go. The questions on the form are a first cut, to be refined - see "Edition setup form" in [04-architecture.md](04-architecture.md). |
| 23 | Round structure | **Set per edition on the form.** The open round always exists; the semi-final and the final are each optional, with how many climbers advance into them and how many boulders each category gets. The open round's pot and flash bonus are also on the form (defaults 1000 and × 1.2). |
| 24 | Finishing a round | **After a round, an admin checks the results and presses "Finalize round".** In one transaction the API computes the round ranking, **saves it in `round_result`**, and promotes the qualifiers into the next round. From then on that round's leaderboard reads the saved rows and its results cannot change. Rounds still running are computed on every request. (Replaces the earlier "close round → promote".) |
| 25 | Finishing an edition | **An admin presses "Finalize edition"** once every round is finalized. The API saves the overall ranking in **`final_result`**, and the edition becomes read-only. |
| 26 | Reopening | **An admin can reopen** a finalized round (only while the next round has no results yet) or a finalized edition, to fix a mistake. Reopening deletes the saved results; finalizing again saves fresh ones. Both show in the audit log. (Was open question Q.) |
| 27 | Who sets up and finishes editions | **Admins only**, not referees: the setup form, publishing, finalizing and reopening. (Was open question R.) |

### Data model review (2026-12-09)
| # | Question | Decision |
|---|---|---|
| 28 | Phone number | **On `person`**, not on `competitor`: only the current number matters. A returning climber's verified sign-up updates it (decision 30 proves they own the email). |
| 29 | Flash bonus | **Stored as the multiplier itself**, `round.flash_bonus_multiplier`, an exact decimal (1.20). |

### Sign-up safeguards (2026-12-09)
| # | Question | Decision |
|---|---|---|
| 30 | Email verification | **The sign-up form sends an email with a confirmation link.** Nothing is registered until the link is clicked: no person, no competitor, no bib. The link works once and expires after 24 hours; submitting the form again sends a new one. Sign-ups staff enter at the desk skip this - the climber is standing there. |
| 31 | One entry per person per edition | **The email address identifies a person, across all editions.** Signing up next year with the same email creates a new `competitor` for the *same* `person`. A second sign-up for an edition the person already applied to is **rejected** (`ALREADY_REGISTERED`); the database enforces it too (one `competitor` per person per edition). |
| 32 | Returning climber's details | A verified sign-up from a returning climber **updates their phone**. A different **name or birthday** is not applied automatically: it is kept for staff to check at the desk, because those identify the person. |
| 33 | Sending email | **Locally, emails are not sent: they are printed in the server log**, link included, so you can click it while testing. A real email service is picked together with hosting ([later.md](later.md)). |
| 34 | Already registered email | **The form always answers "check your email"; the email itself says "you are already registered" with the bib.** The page never reveals whether an email address signed up, which would be personal data. (Was open question S.) |

## Still open

The docs assume the **bold** default until answered.

- **O. Age reference date**: "13 or older" and "under 18" on which day? **Default: the first day of
  the open round.**
- **P. Registered climbers list**: show only confirmed climbers (**default** - avoids publishing a
  minor's name before the parent has signed), or pending ones too?

Everything postponed is collected in [later.md](later.md).
