// Semi-final and final scoring: World Climbing points. See docs/03-scoring.md.
//
//   top  = 25 points, minus 0.1 for each failed attempt before the top
//   zone = 10 points (when not topped), minus 0.1 for each failed attempt before the zone
//
// All arithmetic is done in tenths of a point, as whole numbers (24.8 points = 248), so there
// are no rounding surprises. Divide by 10 only to show the score.
//
// Call this once per category: semi/final boulders belong to one category anyway.

import { assignRanks } from "./ranking";

const TOP_TENTHS = 250;
const ZONE_TENTHS = 100;
const FAILED_ATTEMPT_TENTHS = 1;

// One climber on one boulder. No row means not attempted yet.
export type WorldClimbingAscent = {
  competitorId: string;
  routeId: string;
  attempts: number;
  zoneAttempt: number | null; // attempt the zone was first reached
  topAttempt: number | null; // attempt the boulder was topped
};

export type WorldClimbingRoundInput = {
  competitorIds: string[]; // everyone in the round in this category
  routeIds: string[]; // this category's boulders
  ascents: WorldClimbingAscent[];
  // Each climber's rank in the previous round, for countback. Missing = ranks last on a tie.
  previousRanks: Map<string, number>;
};

export type WorldClimbingBoulderResult = {
  routeId: string;
  attempts: number;
  zoneAttempt: number | null;
  topAttempt: number | null;
  pointsTenths: number;
};

export type WorldClimbingRoundRow = {
  competitorId: string;
  rank: number;
  scoreTenths: number;
  tops: number;
  zones: number; // a top counts as a zone too
  topAttempts: number; // sum of the attempts the tops took
  zoneAttempts: number; // sum of the attempts the zones took
  boulders: WorldClimbingBoulderResult[]; // only the boulders they attempted
};

// Points for one boulder, in tenths.
// Topped on attempt 3 -> 250 - 2 = 248. Zone on attempt 2, no top -> 100 - 1 = 99.
export function boulderPointsTenths(ascent: {
  zoneAttempt: number | null;
  topAttempt: number | null;
}): number {
  if (ascent.topAttempt !== null) {
    return TOP_TENTHS - (ascent.topAttempt - 1) * FAILED_ATTEMPT_TENTHS;
  }
  if (ascent.zoneAttempt !== null) {
    return ZONE_TENTHS - (ascent.zoneAttempt - 1) * FAILED_ATTEMPT_TENTHS;
  }
  return 0;
}

export function scoreWorldClimbingRound(input: WorldClimbingRoundInput): WorldClimbingRoundRow[] {
  const inCategory = new Set(input.competitorIds);
  const inRound = new Set(input.routeIds);

  const rowsByCompetitor = new Map<string, Omit<WorldClimbingRoundRow, "rank">>();
  for (const competitorId of input.competitorIds) {
    rowsByCompetitor.set(competitorId, {
      competitorId,
      scoreTenths: 0,
      tops: 0,
      zones: 0,
      topAttempts: 0,
      zoneAttempts: 0,
      boulders: [],
    });
  }

  for (const ascent of input.ascents) {
    if (!inCategory.has(ascent.competitorId) || !inRound.has(ascent.routeId)) {
      continue;
    }
    const row = rowsByCompetitor.get(ascent.competitorId)!;
    const pointsTenths = boulderPointsTenths(ascent);
    row.scoreTenths += pointsTenths;
    if (ascent.topAttempt !== null) {
      row.tops += 1;
      row.topAttempts += ascent.topAttempt;
    }
    if (ascent.zoneAttempt !== null) {
      row.zones += 1;
      row.zoneAttempts += ascent.zoneAttempt;
    }
    row.boulders.push({
      routeId: ascent.routeId,
      attempts: ascent.attempts,
      zoneAttempt: ascent.zoneAttempt,
      topAttempt: ascent.topAttempt,
      pointsTenths,
    });
  }

  // Rank: higher score first. On equal scores, countback: the better rank in the previous round
  // wins. Still equal (same previous rank, or no previous round): a shared rank.
  return assignRanks([...rowsByCompetitor.values()], (a, b) => {
    if (a.scoreTenths !== b.scoreTenths) {
      return b.scoreTenths - a.scoreTenths;
    }
    const previousA = input.previousRanks.get(a.competitorId) ?? Number.MAX_SAFE_INTEGER;
    const previousB = input.previousRanks.get(b.competitorId) ?? Number.MAX_SAFE_INTEGER;
    return previousA - previousB;
  });
}
