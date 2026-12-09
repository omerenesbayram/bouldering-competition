# Requirements

Decisions behind this doc are logged in [decisions.md](decisions.md).

## The competition

A **yearly** bouldering competition run by the gym; the first edition is in spring 2027. **Men and
Women are ranked separately**, over three rounds:

| Round | Format | Boulders | Who climbs (per category) | Who advances |
|---|---|---|---|---|
| **Open (qualification)** | 1 week. Climbers come whenever they like and mark a paper scorecard; staff type it in. | One set, shared by both categories | Everyone registered | Top 24 → semi |
| **Semi-final** | World Cup style: one climber at a time, one referee per boulder, every boulder has a zone. | Separate set per category | 24 | Top 8 → final |
| **Final** | Same as the semi. | Separate set per category | 8 | - |

Scoring is in [03-scoring.md](03-scoring.md): a shared 1000-point pot per boulder (flash × 1.2) in
the open round, World Climbing points (25 / 10 / −0.1) in the semi and final.

## Yearly editions

Every edition (2027, 2028, ...) has its own categories, rounds, boulders, competitors and results,
and its own URLs (`/2027/...`). Last year's results stay online. A climber who enters again next
year is recognised by email, so their page can later show their history across years. Staff
accounts carry over.

## Users

| Who | Logs in? | Can do |
|---|---|---|
| **Visitor / climber** | No | View public pages; **sign up** while registration is open |
| **Referee** | Yes | Register and edit competitors; enter and correct results |
| **Admin** (gym organiser) | Yes | Everything a referee can, plus rounds, boulders, gym grades, start order, closing a round and promoting qualifiers, staff accounts, creating an edition with the setup form, finalizing an edition |

## Sign-up form

Public, in English and Turkish. Creates the competitor profile and assigns a bib number.

| Field | Input | Required |
|---|---|---|
| First name, last name | text | yes |
| Gender | radio: Woman / Man - decides the category | yes |
| Birthday | date | yes |
| Phone | phone | yes |
| Email | email | yes |
| City | text | yes |
| Club | text | no |
| Climbing experience | radio: < 1 year · 1-2 · 3-5 · 6-10 · more than 10 years | yes |
| Highest bouldering grade | radio, two groups: **Font** (≤ 5, 5+, 6A ... 8A+ and harder) and **gym colours**; plus **"I don't know / prefer not to say"** | no |
| Privacy consent | checkbox, with a link to the privacy notice | yes |

Gym colour grades on the form: **Blue, Gray, Orange, Pink, Red** (easiest → hardest).

Rules:
- **Minimum age 13.** Younger climbers cannot submit the form.
- **Every sign-up is `pending` until staff confirm it** at the desk.
- **Under-18s**: the form says up front that a parent must sign a consent form **in person at the
  desk**. Staff tick "parental consent received" before they can confirm a minor.
- The KVKK consent checkbox sits at the bottom of the form.
- Registration **closes more than a week before the competition**, so route setters can use the
  grade answers.
- **Email confirmation**: after submitting, the climber gets an email with a link. Nothing is
  registered until they click it (within 24 hours).
- **One sign-up per person per edition.** The email address identifies the climber across years:
  next year, the same email means the same person with a new entry. Signing up twice for the same
  edition is refused.

Afterwards: a "check your email" page. Clicking the link opens a confirmation page with the bib
number and what happens next ("come to the desk to confirm"; for minors, "bring a parent"). Once
staff confirm them, the climber appears on the public **registered climbers list**. Staff use the
same form (without the bot check or the email step) at the desk.

**Only name, category, bib and club are ever public.** Birthday, phone, email, city, experience and
grade are visible to staff only.

## Pages

| Page | What it shows |
|---|---|
| **Overall leaderboard** (edition home) | Per category: finalists by final rank, then semi-finalists, then everyone else by open rank. |
| **Round page** | Per category: leaderboard and boulders with top / flash counts (open round: each boulder's current value). Live. |
| **Climber page** | Rank and score in each round, and the result on every boulder in each round. |
| **Boulder page** | Who topped and flashed it; semi/final also zones and attempts per climber; open round its current value. |
| **Sign-up** | The form above. |
| **Registered climbers** | Public list of confirmed climbers per category: name, bib, club. |
| **Staff: competitors** | Find, edit and register competitors, with their personal data. Pending sign-ups at the top; **Confirm** button, and a "parental consent received" tick for minors. |
| **Staff: grade overview** | For route setters: how many climbers chose each Font / gym grade, per category. |
| **Staff: result entry** | Open round: bib → grid of boulders, **– / Top / Flash** each. Semi/final: the referee's boulder, current climber, **+ Attempt / Zone / Top / Undo**. |
| **Admin** | Editions list; **edition setup form** (rounds, boulder counts, advance counts, open-round points); publish; rounds, boulders, gym grades, start order, staff; close a round, check it and **Finalize round** (saves the round's results, promotes qualifiers); **Finalize edition** (saves the overall ranking, makes it read-only); reopen either to fix a mistake. |

**Every page is in English and Turkish** with a language switch always visible. Climber names and
boulder labels are not translated.

Deferred: a big-screen TV view for the semi and final.

## Non-functional

- **API first**: all logic sits behind our own versioned API so the UI can be replaced
  ([04-architecture.md](04-architecture.md)).
- **Real-time**: a result entered by staff shows on every open page within a few seconds.
- **Mobile first**: visitors and referees are on phones.
- **Correctable and audited**: every result and competitor edit is logged (who, what, when).
- **Personal data protected**: never in public responses; consent recorded at sign-up.
- **Small scale**: roughly 50-300 competitors, ~30-40 open boulders, 4-5 per category in the semi
  and final.
- **Free to run**: Vercel and Supabase free tiers, `*.vercel.app` address.
- **Readable code**: the owner is new to TypeScript - plain, commented code.
