// Open round scoring: every boulder has a pot of points, shared by the climbers of one category
// who topped it. A flash earns the share times the flash multiplier. See docs/03-scoring.md.
//
// Call this once per category, with only that category's climbers: the pot is shared within a
// category, so women's tops do not lower the men's points, and the other way round.

import { assignRanks } from "./ranking";

export type OpenRoundSettings = {
  potPoints: number; // round.pot_points, e.g. 1000
  flashMultiplier: number; // round.flash_bonus_multiplier, e.g. 1.2
};

// One top in the open round. No row means no top.
export type OpenAscent = {
  competitorId: string;
  routeId: string;
  flash: boolean; // top_attempt = 1 in the database
};

export type OpenRoundInput = {
  competitorIds: string[]; // everyone in the round in this category, including those with no tops
  routeIds: string[]; // every open-round boulder
  ascents: OpenAscent[];
  settings: OpenRoundSettings;
};

export type OpenBoulderStats = {
  routeId: string;
  tops: number; // by climbers of this category
  flashes: number;
  // Points for a (non-flash) top right now. With no tops yet it is the whole pot: the first
  // climber to top it would get all of it.
  value: number;
};

export type OpenBoulderResult = {
  routeId: string;
  result: "flash" | "top";
  points: number;
};

export type OpenRoundRow = {
  competitorId: string;
  rank: number;
  score: number; // unrounded; round it only for display (see roundScore)
  tops: number;
  flashes: number;
  boulders: OpenBoulderResult[]; // only the boulders they topped
};

export type OpenRoundResult = {
  boulders: OpenBoulderStats[];
  ranking: OpenRoundRow[];
};

export function scoreOpenRound(input: OpenRoundInput): OpenRoundResult {
  // Only count ascents of climbers in this category and boulders in this round.
  const inCategory = new Set(input.competitorIds);
  const inRound = new Set(input.routeIds);
  const ascents = input.ascents.filter(
    (ascent) => inCategory.has(ascent.competitorId) && inRound.has(ascent.routeId),
  );

  // 1. Count tops and flashes per boulder, and work out each boulder's value.
  const statsByRoute = new Map<string, OpenBoulderStats>();
  for (const routeId of input.routeIds) {
    statsByRoute.set(routeId, { routeId, tops: 0, flashes: 0, value: 0 });
  }
  for (const ascent of ascents) {
    const stats = statsByRoute.get(ascent.routeId)!;
    stats.tops += 1;
    if (ascent.flash) {
      stats.flashes += 1;
    }
  }
  for (const stats of statsByRoute.values()) {
    stats.value = stats.tops > 0 ? input.settings.potPoints / stats.tops : input.settings.potPoints;
  }

  // 2. Add up each climber's points.
  const rowsByCompetitor = new Map<string, Omit<OpenRoundRow, "rank">>();
  for (const competitorId of input.competitorIds) {
    rowsByCompetitor.set(competitorId, { competitorId, score: 0, tops: 0, flashes: 0, boulders: [] });
  }
  for (const ascent of ascents) {
    const row = rowsByCompetitor.get(ascent.competitorId)!;
    const value = statsByRoute.get(ascent.routeId)!.value;
    const points = ascent.flash ? value * input.settings.flashMultiplier : value;
    row.score += points;
    row.tops += 1;
    if (ascent.flash) {
      row.flashes += 1;
    }
    row.boulders.push({ routeId: ascent.routeId, result: ascent.flash ? "flash" : "top", points });
  }

  // 3. Rank: higher score first; on equal scores more tops, then more flashes (decision 4).
  // Still equal: a shared rank.
  const ranking = assignRanks([...rowsByCompetitor.values()], (a, b) => {
    const scoreDifference = scoreForComparing(b.score) - scoreForComparing(a.score);
    if (scoreDifference !== 0) {
      return scoreDifference;
    }
    if (a.tops !== b.tops) {
      return b.tops - a.tops;
    }
    return b.flashes - a.flashes;
  });

  return { boulders: [...statsByRoute.values()], ranking };
}

// Scores are sums of fractions like 1000 / 3, and computers store those with tiny errors in the
// last digits: adding the same shares in a different order can give 533.3333333333333 for one
// climber and 533.3333333333334 for another. Comparing at a millionth of a point removes that
// noise, while real differences (always far bigger) still count. This is not the display
// rounding: two climbers 0.004 apart rank differently even though both show as "533.33".
function scoreForComparing(score: number): number {
  return Math.round(score * 1_000_000);
}

// The score as shown and saved: 2 decimals (1000 / 3 -> 333.33).
export function roundScore(score: number): number {
  return Math.round(score * 100) / 100;
}
