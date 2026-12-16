// The shapes of the public API's responses, written with zod.
//
// They do two jobs:
//   1. Every public response is passed through its schema before it is sent. A zod object drops
//      any field it does not list, so personal data (email, phone, birthday, city...) can never
//      reach a public response by accident - even if a query selects it one day.
//   2. The OpenAPI description (/api/v1/openapi.json) is generated from them, so a mobile app
//      can generate a typed client.
//
// Field names are camelCase, like the rest of the JSON API. Times are ISO 8601 strings.

import { z } from "zod";

const roundKind = z.enum(["open", "semi", "final"]);
const roundStatus = z.enum(["upcoming", "live", "closed", "finalized"]);
const editionStatus = z.enum(["active", "finalized"]);

// A climber as the public sees them: name, bib, club, category. Nothing else.
export const publicClimber = z
  .object({
    bib: z.number().int(),
    firstName: z.string(),
    lastName: z.string(),
    club: z.string().nullable(),
    category: z.string().describe("Category code, e.g. women"),
  })
  .meta({ id: "PublicClimber" });

const categoryInfo = z.object({
  code: z.string(),
  nameEn: z.string(),
  nameTr: z.string(),
});

const roundInfo = z.object({
  kind: roundKind,
  sequence: z.number().int(),
  status: roundStatus,
  startsAt: z.string().nullable(),
  endsAt: z.string().nullable(),
  advanceCount: z.number().int().nullable().describe("Climbers per category who go on to the next round"),
  potPoints: z.number().nullable().describe("Open round only"),
  flashBonusMultiplier: z.number().nullable().describe("Open round only, e.g. 1.2"),
});

// GET /editions
export const editionList = z
  .object({
    editions: z.array(
      z.object({
        year: z.number().int(),
        name: z.string(),
        status: editionStatus,
        isCurrent: z.boolean(),
      }),
    ),
  })
  .meta({ id: "EditionList" });

// GET /editions/{year}
export const editionDetail = z
  .object({
    year: z.number().int(),
    name: z.string(),
    status: editionStatus,
    isCurrent: z.boolean(),
    registrationOpensAt: z.string().nullable(),
    registrationClosesAt: z.string().nullable(),
    registrationOpen: z.boolean().describe("Whether the public sign-up form is open right now"),
    categories: z.array(categoryInfo),
    rounds: z.array(roundInfo),
  })
  .meta({ id: "EditionDetail" });

// One climber's result on one boulder.
const boulderResult = z.object({
  label: z.string(),
  result: z
    .enum(["flash", "top", "zone", "none"])
    .describe("Open round: flash or top. Semi/final: top, zone or none (attempted, nothing reached)"),
  attempts: z.number().int().nullable().describe("Semi/final only; not recorded in the open round"),
  zoneAttempt: z.number().int().nullable().describe("Semi/final only"),
  topAttempt: z.number().int().nullable().describe("Semi/final only"),
  points: z.number(),
});

const leaderboardEntry = z.object({
  rank: z.number().int(),
  climber: publicClimber,
  score: z.number(),
  tops: z.number().int(),
  flashes: z.number().int().nullable().describe("Open round only"),
  zones: z.number().int().nullable().describe("Semi/final only"),
  topAttempts: z.number().int().nullable().describe("Semi/final only"),
  zoneAttempts: z.number().int().nullable().describe("Semi/final only"),
  advanced: z.boolean().describe("Goes on to the next round (while the round runs: would go on)"),
});

// GET /editions/{year}/rounds/{kind}/leaderboard
export const roundLeaderboard = z
  .object({
    year: z.number().int(),
    round: z.object({ kind: roundKind, status: roundStatus }),
    provisional: z.boolean().describe("True until an admin finalizes the round"),
    categories: z.array(
      z.object({
        code: z.string(),
        entries: z.array(leaderboardEntry),
      }),
    ),
  })
  .meta({ id: "RoundLeaderboard" });

// GET /editions/{year}/leaderboard
export const overallLeaderboard = z
  .object({
    year: z.number().int(),
    provisional: z.boolean().describe("True until an admin finalizes the edition"),
    categories: z.array(
      z.object({
        code: z.string(),
        entries: z.array(
          z.object({
            rank: z.number().int(),
            climber: publicClimber,
            lastRound: roundKind.describe("The furthest round the climber reached"),
          }),
        ),
      }),
    ),
  })
  .meta({ id: "OverallLeaderboard" });

const boulderStats = z.object({
  label: z.string(),
  color: z.string().nullable(),
  tops: z.number().int(),
  flashes: z.number().int(),
  zones: z.number().int().nullable().describe("Semi/final only"),
  value: z.number().nullable().describe("Open round only: points for a top right now"),
});

// GET /editions/{year}/rounds/{kind}/boulders
export const roundBoulders = z
  .object({
    year: z.number().int(),
    round: z.object({ kind: roundKind, status: roundStatus }),
    categories: z.array(
      z.object({
        code: z.string(),
        boulders: z.array(boulderStats),
      }),
    ),
  })
  .meta({ id: "RoundBoulders" });

// GET /editions/{year}/boulders/{label}
export const boulderDetail = z
  .object({
    year: z.number().int(),
    label: z.string(),
    color: z.string().nullable(),
    round: z.object({ kind: roundKind, status: roundStatus }),
    category: z.string().nullable().describe("Null for open-round boulders, which every category climbs"),
    categories: z.array(
      z.object({
        code: z.string(),
        tops: z.number().int(),
        flashes: z.number().int(),
        zones: z.number().int().nullable(),
        value: z.number().nullable(),
        results: z.array(
          z.object({
            climber: publicClimber,
            result: boulderResult.shape.result,
            attempts: z.number().int().nullable(),
            zoneAttempt: z.number().int().nullable(),
            topAttempt: z.number().int().nullable(),
            points: z.number(),
          }),
        ),
      }),
    ),
  })
  .meta({ id: "BoulderDetail" });

// GET /editions/{year}/competitors
export const competitorList = z
  .object({
    year: z.number().int(),
    categories: z.array(
      z.object({
        code: z.string(),
        climbers: z.array(publicClimber),
      }),
    ),
  })
  .meta({ id: "CompetitorList" });

// GET /editions/{year}/competitors/{bib}
export const competitorDetail = z
  .object({
    year: z.number().int(),
    climber: publicClimber,
    rounds: z.array(
      z.object({
        kind: roundKind,
        status: roundStatus,
        provisional: z.boolean(),
        rank: z.number().int(),
        score: z.number(),
        tops: z.number().int(),
        flashes: z.number().int().nullable(),
        zones: z.number().int().nullable(),
        topAttempts: z.number().int().nullable(),
        zoneAttempts: z.number().int().nullable(),
        advanced: z.boolean(),
        boulders: z
          .array(boulderResult.extend({ color: z.string().nullable() }))
          .describe("Every boulder of the round for this climber's category, in order"),
      }),
    ),
  })
  .meta({ id: "CompetitorDetail" });

// ---------------------------------------------------------------------------------------------
// Sign-up
// ---------------------------------------------------------------------------------------------

// GET /editions/{year}/registration
export const registrationInfo = z
  .object({
    year: z.number().int(),
    name: z.string(),
    open: z.boolean().describe("Whether the sign-up form can be submitted right now"),
    opensAt: z.string().nullable(),
    closesAt: z.string().nullable(),
    minimumAge: z.number().int(),
    adultAge: z.number().int().describe("Below this age a parent must sign a consent form at the desk"),
    ageReferenceDate: z.string().describe("Ages are counted on this day (YYYY-MM-DD)"),
    categories: z.array(categoryInfo.extend({ gender: z.enum(["female", "male"]) })),
    experienceOptions: z.array(z.string()),
    fontGrades: z.array(z.string()).describe("Easiest first"),
    gymGrades: z
      .array(
        z.object({
          code: z.string(),
          nameEn: z.string(),
          nameTr: z.string(),
          colorHex: z.string(),
        }),
      )
      .describe("The gym's colour grades, easiest first"),
  })
  .meta({ id: "RegistrationInfo" });

// POST /editions/{year}/registrations - always the same answer, so it never reveals whether an
// email address is already registered (decision 34).
export const signupAccepted = z
  .object({ status: z.literal("check_email") })
  .meta({ id: "SignupAccepted" });

// POST /editions/{year}/registrations/verify
export const signupVerified = z
  .object({
    year: z.number().int(),
    bib: z.number().int(),
    category: z.string(),
    minor: z.boolean().describe("Under 18: a parent must sign a consent form at the desk"),
  })
  .meta({ id: "SignupVerified" });

// The error shape every endpoint uses.
export const apiError = z
  .object({
    error: z.object({
      code: z.string().describe("Stable code for programs, e.g. EDITION_NOT_FOUND"),
      message: z.string().describe("A plain-English hint for developers"),
      fields: z
        .array(z.string())
        .optional()
        .describe("VALIDATION_ERROR only: the request fields that were wrong"),
    }),
  })
  .meta({ id: "ApiError" });
