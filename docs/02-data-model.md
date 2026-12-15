# Data model

## Starting point: your five objects

Competition, Round, Climber, Route, Referee. All five stay, with some changes:

- **Climber is split in two**, because the competition is yearly:
  - **Person** - who someone is: name, birthday, gender, email, phone. Lives across years.
  - **Competitor** - that person *in one edition*: bib number, category, club, city, experience,
    grade. A new one every year they sign up.

  This is what lets next year's site say "3rd in 2027, 1st in 2028" on a climber's page, without
  copying anyone's data between years.
- **Referee becomes StaffUser** with a role (`referee` or `admin`), so one login system covers both.

New tables:

1. **Ascent** - "climbers and routes are associated by climbing them". That link carries data
   (flash / top / zone / attempts, who entered it, when), so it is a table, not a plain link. It is
   the **most important table**: every live score and leaderboard is computed from it.
2. **RoundEntry** - which competitors are *in* a round, and in what start order.
3. **RoundResult** - a round's final ranking, saved when an admin finalizes the round.
4. **FinalResult** - the overall ranking, saved when an admin finalizes the edition.
5. **Category** - Women and Men, per edition.
6. **GymGrade** - the gym's colour grades for the sign-up form, per edition (colours can change).
7. **SignupRequest** - a sign-up waiting for its email confirmation link to be clicked.
8. **Session** - logged-in staff.
9. **AuditLog** - who changed which result or competitor, and when.

## Key design rule: store facts, compute live scores

Store what physically happened on the wall: *competitor X, boulder Y, topped on attempt 3, zone on
attempt 1*. **While a round is running, points and ranks are never stored** - they are computed on
every request.

In the open round this is required, not just tidy: a boulder's value depends on how many people
topped it, so *every new top changes the score of everyone who already topped that boulder*.
Recomputing everything on every request takes milliseconds at this size.

**Once a round is finished, its results are saved.** An admin checks the round's results and
presses **Finalize round**: the API computes the ranking one last time and saves it in
`round_result`. From then on that round's leaderboard reads the saved rows, and its results can
no longer change. Finalizing the whole edition saves the overall ranking in `final_result` the same
way (decisions 24-25).

## Personal data

`person`, `signup_request` and the private columns of `competitor` (city, experience, grade) are
**personal data**.
They are never returned by a public API endpoint - only to logged-in staff. Public pages show name,
category, bib and club only. See [04-architecture.md](04-architecture.md) for how this is enforced.

## Diagram

```mermaid
erDiagram
    COMPETITION ||--|{ CATEGORY : has
    COMPETITION ||--|{ ROUND : has
    COMPETITION ||--o{ GYM_GRADE : "offers on sign-up"
    COMPETITION ||--o{ COMPETITOR : "has entrants"
    COMPETITION ||--o{ SIGNUP_REQUEST : "awaiting email link"
    PERSON ||--o{ COMPETITOR : "enters each year as"
    CATEGORY ||--o{ COMPETITOR : contains
    CATEGORY |o--o{ ROUTE : "restricted to"
    ROUND ||--|{ ROUTE : "is climbed on"
    ROUND ||--o{ ROUND_ENTRY : "start list"
    COMPETITOR ||--|{ ROUND_ENTRY : "takes part via"
    COMPETITOR ||--o{ ASCENT : makes
    ROUTE ||--o{ ASCENT : "is climbed in"
    ROUND ||--o{ ROUND_RESULT : "saved when round is finalized"
    COMPETITOR ||--o{ ROUND_RESULT : has
    COMPETITION ||--o{ FINAL_RESULT : "saved when edition is finalized"
    COMPETITOR ||--o| FINAL_RESULT : has
    STAFF_USER ||--o{ ASCENT : "last entered"
    STAFF_USER ||--o{ AUDIT_LOG : made
    STAFF_USER ||--o{ SESSION : "logged in as"
```

## Tables

Every column has its own row below. Where a note says "together with", the pair has a unique
constraint across both columns.

### competition  *(one row per yearly edition)*
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| year | int unique | `2027` - also the URL segment |
| name | text | "Boulder Cup 2027" - not translated |
| registration_opens_at | timestamptz null | the sign-up form opens at this time |
| registration_closes_at | timestamptz null | ...and closes at this time |
| is_current | bool | exactly one edition is current; `/` goes there |
| status | enum | `draft` → `active` → `finalized`. See below |
| finalized_at | timestamptz null | when "Finalize edition" was pressed |
| finalized_by | FK staff_user null | the admin who pressed it |
| created_at | timestamptz | when the setup form was submitted |
| created_by | FK staff_user | the admin who submitted it |

**Edition life cycle.**
- `draft`: created by the setup form. Admins adjust boulders, dates and grades. Visible to staff
  only.
- `active`: published. Registration, rounds and leaderboards work as described elsewhere.
- `finalized`: every round is finalized, and the overall ranking is saved in `final_result`.
  **Read-only**: the API refuses changes to its competitors, rounds and boulders with
  `EDITION_FINALIZED`. An admin can **reopen** it: that deletes its `final_result` rows and sets
  it back to `active` (the rounds stay finalized until reopened one by one).

### category
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| competition_id | FK | categories are per edition, so a future U16 category is just a new row |
| code | text | `women`, `men` - used in URLs. Unique together with competition_id |
| gender | enum | `female`, `male` - sign-up maps the person's gender to this category |
| name_en | text | "Women" |
| name_tr | text | "Kadınlar" |
| sequence | int | display order |

### gym_grade
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| competition_id | FK | |
| code | text | `blue`. Unique together with competition_id |
| name_en | text | "Blue" |
| name_tr | text | "Mavi" |
| color_hex | text | for the swatch on the form |
| sequence | int | easiest first |

Font grades (4, 5, 5+, 6A ... 8C+) are a fixed international scale, so they live in code, not here.

### round
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| competition_id | FK | |
| kind | enum | `open`, `semi`, `final` - also selects the scoring method. Unique together with competition_id. The open round always exists; semi and final only if the setup form asked for them |
| sequence | int | 1, 2, 3 - order of the rounds |
| advance_count | int null | how many climbers per category go on to the *next* round: e.g. 24 for open, 8 for semi; null for the last round |
| pot_points | int null | open round only: points shared per boulder (default 1000) |
| flash_bonus_multiplier | numeric(4,2) null | open round only: a flash scores the share times this number (default 1.20). Stored as an exact decimal, so 1.2 stays exactly 1.2 |
| starts_at | timestamptz null | when the round starts |
| ends_at | timestamptz null | when it ends |
| status | enum | `upcoming` → `live` → `closed` → `finalized`. See below |
| finalized_at | timestamptz null | when "Finalize round" was pressed |
| finalized_by | FK staff_user null | the admin who pressed it |

The scoring settings live on the round, not in code, so changing them for a new edition never
changes an older edition's results. World Climbing points (25 / 10 / −0.1) stay in code: they are a fixed
international rule.

**Round life cycle.**
- `upcoming`: boulders and start list being prepared.
- `live`: referees and staff enter results; the leaderboard is computed on every request.
- `closed`: result entry is over. Referees can no longer write; admins can still correct results
  while they check them. The leaderboard is still computed.
- `finalized`: an admin pressed **Finalize round**. In one transaction the API computes the final
  ranking, saves it in `round_result`, and creates the next round's `round_entry` rows for the
  climbers who advance. The leaderboard now reads `round_result`, and the round's results can no
  longer change: the API refuses them with `ROUND_FINALIZED`, and a database trigger on `ascent`
  refuses them too, as a safety net. Only allowed once the previous round is finalized.
- **Reopening a round** is allowed only while the next round has no results yet. It deletes the
  round's `round_result` rows and the next round's `round_entry` rows, and sets it back to
  `closed`.

### route  *(a boulder)*
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| round_id | FK | |
| category_id | FK null | **null in the open round** (both categories climb it); **required in semi/final** (each category has its own boulders) - see the rule below |
| label | text | "O-14", "W-S2", "M-F4" - used in URLs. Unique per edition (checked by the API, because the edition is on `round`) |
| color | text null | hold colour, helps people find it |
| sequence | int | display order |

**Category rule, checked twice.** The API rejects a bad boulder with a clear error code
(`ROUTE_CATEGORY_REQUIRED` / `ROUTE_CATEGORY_NOT_ALLOWED`). A database trigger on insert and update
checks the same thing as a safety net, so a bug or a manual edit cannot store an open-round boulder
with a category, or a semi/final boulder without one. (A plain `CHECK` constraint cannot do this,
because the round's kind lives in another table.) The category must also belong to the same edition
as the round.

### person  *(personal data - staff only)*
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| first_name | text | |
| last_name | text | |
| gender | enum | `female`, `male` |
| birth_date | date | |
| email | text unique | lower-cased and trimmed; **identifies the same person across years** |
| email_verified_at | timestamptz null | when they first clicked a confirmation link. Null for someone staff registered at the desk |
| phone | text | the current phone number |
| created_at | timestamptz | |
| updated_at | timestamptz | |

**The email is the person's key** (decision 31). A verified sign-up looks the email up:
- **New email** → a new `person` and a new `competitor`.
- **Known email, new edition** → a new `competitor` for the existing `person`. The phone is updated
  from the form. A different name or birthday is not applied: it is kept in
  `competitor.person_changes` and staff see a flag at the desk, where they check it with the
  climber.
- **Known email, edition already applied to** → rejected with `ALREADY_REGISTERED`. The database
  enforces this too: `competitor` is unique on (competition_id, person_id).

Someone who signs up with a *different* email becomes a different person. Merging two persons is
a later staff tool ([later.md](later.md)).

### signup_request  *(a sign-up waiting for its email link to be clicked)*
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| competition_id | FK | |
| email | text | lower-cased and trimmed |
| form_data | jsonb | everything typed on the form, validated. Personal data - deleted with the row |
| token_hash | text unique | SHA-256 of the random token in the emailed link. Only the hash is stored, like `session` |
| created_at | timestamptz | |
| expires_at | timestamptz | 24 hours after `created_at` |
| used_at | timestamptz null | when the link was clicked. A link works once |

**Flow.**
1. The form is submitted: the API validates it (age, consent, registration open), saves a
   `signup_request`, and emails the link `/[locale]/[year]/register/verify?token=...`. The page
   says "check your email". No person, competitor or bib exists yet. If the email already has a
   competitor in this edition, no request is saved and the email says "you are already registered"
   instead - the page looks the same either way (decision 34).
2. The climber opens the link and presses "Confirm my sign-up" (opening alone does nothing - see
   "Email" in [04-architecture.md](04-architecture.md)): in one transaction the API checks the token (exists, not used, not
   expired), finds or creates the `person` by email, refuses with `ALREADY_REGISTERED` if they
   already have a competitor in this edition, otherwise creates the `competitor` as `pending` with
   the next free bib, and marks the request used. The page shows the bib and "come to the desk".
3. Requests that were used or expired are deleted by a cleanup after a few days, so typed
   personal data does not pile up.

Submitting the form again for the same email and edition sends a new link; older unused links
stay valid until they expire, and only the first one clicked registers. Sign-ups staff enter at
the desk skip this table and create the person and competitor directly.

### competitor  *(a person's entry in one edition)*
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| competition_id | FK | |
| person_id | FK | unique together with competition_id: one entry per person per year |
| category_id | FK | from the person's gender |
| bib | int | unique together with competition_id; used in URLs |
| club | text null | **public** |
| city | text | private |
| experience | enum | `lt1`, `y1_2`, `y3_5`, `y6_10`, `gt10` (years climbing) |
| grade_scale | enum null | `font`, `gym`, or null = "don't know / prefer not to say" |
| grade_value | text null | `6B+` or a `gym_grade.code` |
| person_changes | jsonb null | name / birthday typed on the form that differ from `person`, waiting for staff. Null when nothing differs |
| consent_at | timestamptz | when the KVKK consent box was ticked |
| status | enum | `pending` → `confirmed`; or `rejected`, `withdrawn`. Only `confirmed` competitors are public and get round entries |
| parental_consent_at | timestamptz null | staff tick this when a parent has signed the paper form. Required to confirm a competitor under 18 |
| confirmed_at | timestamptz null | when they were confirmed at the desk |
| confirmed_by | FK staff_user null | who confirmed them |
| registered_by | FK staff_user null | null = self sign-up |
| created_at | timestamptz | |

City, experience and grade sit here rather than on `person` because they can change from year to
year, and each year's answers should be kept as given. Phone is on `person`: it is how staff reach
someone, so only the current number matters. Email and phone are both on `person`, so a returning
climber's contact details stay in one place.

### round_entry
| Column | Type | Notes |
|---|---|---|
| round_id | FK | PK is (round_id, competitor_id) |
| competitor_id | FK | |
| start_order | int null | running order in semi/final |

Every competitor gets an open-round entry when staff confirm them. Semi and final entries are
created by finalizing the round before. For countback, the scoring reads the climber's rank in the
previous round from that round's `round_result`.

### ascent  *(the core table)*
One row per (competitor, boulder). **No row = no top** (and, in semi/final, not yet attempted).

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| competitor_id | FK | unique together with route_id |
| route_id | FK | |
| attempts | int null | semi/final: attempts so far. Open round: **null** (not recorded) |
| zone_attempt | int null | semi/final only: attempt the zone was first reached |
| top_attempt | int null | attempt the boulder was topped. **1 = flash** |
| entered_by | FK staff_user | last editor |
| updated_at | timestamptz | |

| Round | Flash | Top (not flash) | No top |
|---|---|---|---|
| **Open** | `top_attempt = 1` | `top_attempt = 2` (means "after the first attempt" - real count not recorded) | no row |
| **Semi / final** | `top_attempt = 1`, `attempts ≥ 1` | `top_attempt = n` | `top_attempt = null`, `attempts = n`, maybe `zone_attempt` |

Checks: `zone_attempt ≤ top_attempt ≤ attempts` where set; in semi/final a top implies a zone. A
trigger refuses any change once the boulder's round is `finalized`.

### round_result  *(saved when a round is finalized)*
One row per competitor in the round.

| Column | Type | Notes |
|---|---|---|
| round_id | FK | PK is (round_id, competitor_id) |
| competitor_id | FK | |
| category_id | FK | copied from the competitor, so a leaderboard is one simple query |
| rank | int | rank in the round within the category, after countback |
| score | numeric(10,2) | points as shown on the leaderboard (open: shared-pot points; semi/final: World Climbing points) |
| tops | int | |
| flashes | int null | open round only |
| zones | int null | semi/final only |
| top_attempts | int null | semi/final only: total attempts to the tops, shown in the table |
| zone_attempts | int null | semi/final only: total attempts to the zones |
| advanced | bool | goes on to the next round |

### final_result  *(saved when the edition is finalized)*
The overall ranking: one row per confirmed competitor.

| Column | Type | Notes |
|---|---|---|
| competition_id | FK | |
| competitor_id | FK | PK is (competition_id, competitor_id) |
| category_id | FK | |
| rank | int | overall place in the category (final, then semi, then open - see [03-scoring.md](03-scoring.md)) |
| last_round_id | FK round | the furthest round they reached |

Both tables are written **only** by the Finalize buttons, in the same transaction that changes the
status, using the same scoring code that computed the live leaderboard. That means the saved
results are exactly what was on screen when the round ended.

### staff_user
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| username | text unique | lower-cased; what staff type to log in |
| password_hash | text | bcrypt hash - never the password itself |
| name | text | shown in the audit log and on "entered by" |
| role | enum | `referee`, `admin` |
| active | bool | staff carry over between years; deactivate instead of deleting. Deactivating also ends their sessions |
| created_at | timestamptz | |

Admins create referee accounts; there is no public sign-up for staff.

### session  *(a logged-in staff member)*
| Column | Type | Notes |
|---|---|---|
| token_hash | text PK | SHA-256 of the random token in the cookie. Only the hash is stored, so someone who reads the database cannot log in as staff |
| staff_user_id | FK | |
| created_at | timestamptz | |
| expires_at | timestamptz | e.g. 12 hours after login - long enough for a competition day |

Logging out deletes the row. Expired rows are ignored and cleaned up now and then.

### audit_log
| Column | Type | Notes |
|---|---|---|
| id | bigint PK | |
| table_name | text | `ascent`, `competitor`, `person`, `round`, `competition` |
| row_id | uuid | |
| staff_user_id | FK null | null for self sign-up |
| before | jsonb null | the row before the change; null for an insert |
| after | jsonb null | the row after the change; null for a delete |
| at | timestamptz | |

Written by database triggers, so no code path can forget to log. Logging `round` and
`competition` records who finalized or reopened what. The trigger learns who is making the change
from a per-transaction setting the API sets for every staff request
(`set_config('app.staff_user_id', ..., true)`); without it, `staff_user_id` stays empty.

## Where the rules are enforced

The table definitions are in [api/db/schema.ts](../api/db/schema.ts). Rules that need to look at
another table are triggers in [drizzle/0001_triggers.sql](../drizzle/0001_triggers.sql). Their
errors use API error codes:

| Code | Rule |
|---|---|
| `ROUTE_CATEGORY_NOT_ALLOWED` / `ROUTE_CATEGORY_REQUIRED` / `ROUTE_CATEGORY_OTHER_EDITION` | a boulder's category fits its round |
| `ROUND_FINALIZED` | results of a finalized round cannot be added, changed or deleted |
| `ASCENT_INVALID_FOR_ROUND` | open round: top_attempt 1 or 2 only; semi/final: attempts set, a top has a zone |
| `ASCENT_WRONG_EDITION` / `ASCENT_WRONG_CATEGORY` | the competitor fits the boulder's edition and category |

## Where each number comes from

| Value | While the round is live or closed | After the round is finalized |
|---|---|---|
| Round ranking and scores | computed from `ascent` + `round_entry`, with countback | `round_result` |
| Overall ranking | computed: final ranks, then semi, then open ("provisional") | `final_result`, once the edition is finalized |
| Boulder's top / flash count per category | counted from `ascent` | same (ascents no longer change) |
| Boulder's value (open round, per category) | `pot_points` ÷ that category's top count | same |
| A climber's points on one boulder | boulder value, × `flash_bonus_multiplier` for a flash | same |
| A person's history across years | their `competitor` rows and each edition's `final_result` | |
