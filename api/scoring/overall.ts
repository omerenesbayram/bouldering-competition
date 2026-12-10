// The overall ranking of one category, built from the round rankings. See docs/03-scoring.md.
//
// Climbers who reached a later round are always ahead of those who did not: with 8 finalists
// and 24 semi-finalists, places 1-8 come from the final, 9-24 from the semi-final (those who
// did not make the final), and 25+ from the open round (those who did not make the semi).
// This works for any number of rounds, so an edition without a semi-final is fine too.

import { assignRanks } from "./ranking";

export type RoundRanks = {
  roundId: string;
  sequence: number; // 1 = open round, then semi, then final
  ranks: Map<string, number>; // competitor id -> rank in this round (within the category)
};

export type OverallRow = {
  competitorId: string;
  rank: number;
  lastRoundId: string; // the furthest round they took part in
};

export function computeOverall(rounds: RoundRanks[]): OverallRow[] {
  // Latest round first.
  const latestFirst = [...rounds].sort((a, b) => b.sequence - a.sequence);

  // Find each climber's furthest round and their rank in it.
  type Furthest = { competitorId: string; roundSequence: number; roundId: string; roundRank: number };
  const furthest = new Map<string, Furthest>();
  for (const round of latestFirst) {
    for (const [competitorId, roundRank] of round.ranks) {
      if (!furthest.has(competitorId)) {
        furthest.set(competitorId, {
          competitorId,
          roundSequence: round.sequence,
          roundId: round.roundId,
          roundRank,
        });
      }
    }
  }

  // Sort: a later furthest round first; within the same round, the better rank there.
  // Climbers tied in that round stay tied overall.
  const ranked = assignRanks([...furthest.values()], (a, b) => {
    if (a.roundSequence !== b.roundSequence) {
      return b.roundSequence - a.roundSequence;
    }
    return a.roundRank - b.roundRank;
  });

  return ranked.map((row) => ({
    competitorId: row.competitorId,
    rank: row.rank,
    lastRoundId: row.roundId,
  }));
}
