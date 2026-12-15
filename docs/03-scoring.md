# Scoring

All scoring lives in **one pure module inside the API** (`api/scoring`): ascents in, rankings out,
with no database or HTTP code. It is the one piece of the project with serious unit tests, and rules
can change there without touching anything else - including the UI, which only displays what the
API returns.

Every ranking is **per category** (Women, Men). Decisions are logged in [decisions.md](decisions.md).

## Open round: shared-pot scoring

- Every boulder has a pot of **1000 points**, shared equally among the climbers *of that category*
  who topped it: `value = 1000 / tops`. Topped by 4 women → 250 each. Topped by 100 → 10 each.
- A **flash** earns `value × 1.2`. A non-flash top earns `value`.
- A climber's score is the sum over **all** boulders they topped.
- The pot (1000) and the flash multiplier (1.2) are defaults. Each edition's open round stores its
  own values (`round.pot_points`, `round.flash_bonus_multiplier`), set on the edition setup form,
  so changing them one year never changes an older year's results.
- Open-round scores are shown and saved with 2 decimals (1000 / 3 = 333.33). Ranking compares the
  unrounded values, so rounding for display never creates or breaks a tie.

- A boulder nobody in the category has topped yet shows the whole pot as its value: the first
  climber to top it would get all of it.
- Equal scores are compared to a millionth of a point, so tiny computer rounding errors in sums
  like 1000 / 3 + 1000 / 3 never break a real tie.

Example: boulder O-7 is topped by 5 women, 2 of whom flashed it. Value = 1000 / 5 = 200. The two
flashers get 240 each, the other three 200 each.

Things to explain to climbers (the site should say so on the open-round page):

- **Scores go down during the week** as more people top the same boulders. Someone who climbed on
  day 1 drops in points without doing anything. Expected, not a bug.
- The live leaderboard is "the standing if the round ended now".

**Ties** (decided, may change): more tops wins, then more flashes; if still tied, they share the rank
and both advance if the cut falls between them.

## Semi-final and final: World Climbing points

Per climber per boulder the referee records attempts, the attempt the zone was reached, and the
attempt the boulder was topped.

- **Top = 25 points.** Zone without top = **10 points**. Nothing = 0.
- **−0.1 points per failed attempt** before the top (or before the zone, if there was no top).
  Topped on attempt 3 → 25 − 0.2 = 24.8. Zone on attempt 2, no top → 10 − 0.1 = 9.9.
- A climber's score is the sum over their boulders (max 100 with 4 boulders).
- **Ties**: countback to the previous round - the better `rank` in the previous round's
  `round_result` wins. That round is always finalized before this one starts, so its ranks are
  fixed. If still tied, shared rank.

Scores are computed in tenths as integers (248 = 24.8) to avoid floating-point rounding surprises.

Checked 2026-12-10 against World Climbing's published explanations of the current format: the
deduction only applies to points the climber actually scores (a failed attempt costs 0.1 from the
top or zone eventually reached), which is what is implemented. A top counts as a zone too. The
25-point value for a top was confirmed on 2026-12-15. The point values are constants in
`api/scoring/world-climbing.ts`.
Code: `api/scoring/open-round.ts`, `api/scoring/world-climbing.ts`, `api/scoring/overall.ts`, tested in
`api/scoring/scoring.test.ts`.

## Overall competition ranking (per category)

1. Places 1-8: final ranking.
2. Places 9-24: semi-final ranking of those who did not make the final.
3. Places 25+: open-round ranking of those who did not make the semi.

Until the edition is finalized, the overall page is computed and labelled "provisional". After
"Finalize edition" it reads `final_result`.

## When scores are computed and when they are read

- A round that is `live` or `closed`: computed from `ascent` on every request.
- A round that is `finalized`: read from `round_result`, which "Finalize round" wrote with these same
  functions.
- The scoring functions never read or write the database themselves; the API passes them the rows
  and saves what they return.
