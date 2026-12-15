// Reading results: loads an edition's data from the database and runs api/scoring on it.
//
// This is the bridge between the database and the pure scoring functions. It decides where each
// number comes from (docs/02-data-model.md, "Where each number comes from"):
//   - a round that is live or closed: computed from its ascents on every request
//   - a finalized round: rank, score and totals read from round_result, as saved
//   - the overall ranking: computed, or read from final_result once the edition is finalized
//
// It returns full rows including internal ids. The HTTP routes pick the public fields from them.

import { and, asc, eq, inArray } from "drizzle-orm";
import type { Database } from "../db/client";
import {
  ascent,
  category,
  competition,
  competitor,
  finalResult,
  person,
  round,
  roundEntry,
  roundResult,
  route,
} from "../db/schema";
import { scoreWorldClimbingRound } from "../scoring/world-climbing";
import { roundScore, scoreOpenRound } from "../scoring/open-round";
import { computeOverall, type RoundRanks } from "../scoring/overall";
import { advances } from "../scoring/ranking";

// ---------------------------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------------------------

export type CategoryRow = typeof category.$inferSelect;
export type RoundRow = typeof round.$inferSelect;

export type Edition = typeof competition.$inferSelect & {
  categories: CategoryRow[]; // in display order
  rounds: RoundRow[]; // in round order: open, semi, final
};

// The public facts about a climber in one edition. No personal data.
export type ClimberInfo = {
  competitorId: string;
  bib: number;
  firstName: string;
  lastName: string;
  club: string | null;
  categoryId: string;
};

export type BoulderInfo = {
  routeId: string;
  label: string;
  color: string | null;
  sequence: number;
  categoryId: string | null; // null for open-round boulders
};

// One climber's result on one boulder.
//   open round: "flash" or "top"; the attempt numbers are null (they are not recorded)
//   semi/final: "top", "zone" or "none" (attempted, nothing reached), with the attempt numbers
export type BoulderResult = {
  routeId: string;
  result: "flash" | "top" | "zone" | "none";
  attempts: number | null;
  zoneAttempt: number | null;
  topAttempt: number | null;
  points: number;
};

export type StandingRow = {
  climber: ClimberInfo;
  rank: number;
  score: number; // as displayed: 2 decimals in the open round, 1 in semi/final
  tops: number;
  flashes: number | null; // open round only
  zones: number | null; // semi/final only
  topAttempts: number | null; // semi/final only
  zoneAttempts: number | null; // semi/final only
  advanced: boolean; // goes on (or, while the round runs, would go on) to the next round
  boulders: BoulderResult[]; // only boulders they topped (open) or attempted (semi/final)
};

export type BoulderStats = {
  routeId: string;
  tops: number;
  flashes: number;
  zones: number | null; // semi/final only
  value: number | null; // open round only: points for a top right now
};

export type CategoryStanding = {
  categoryId: string;
  rows: StandingRow[]; // ordered by rank
  boulders: BoulderStats[]; // the boulders this category climbs, in display order
};

export type RoundStandings = {
  round: RoundRow;
  provisional: boolean; // true until the round is finalized
  boulders: BoulderInfo[];
  categories: CategoryStanding[];
};

// ---------------------------------------------------------------------------------------------
// Editions
// ---------------------------------------------------------------------------------------------

// Loads a published edition. Drafts are visible to staff only, so they count as not found here.
export async function loadPublicEdition(db: Database, year: number): Promise<Edition | null> {
  const editions = await db.select().from(competition).where(eq(competition.year, year));
  const edition = editions[0];
  if (edition === undefined || edition.status === "draft") {
    return null;
  }

  const categories = await db
    .select()
    .from(category)
    .where(eq(category.competitionId, edition.id))
    .orderBy(asc(category.sequence));
  const rounds = await db
    .select()
    .from(round)
    .where(eq(round.competitionId, edition.id))
    .orderBy(asc(round.sequence));

  return { ...edition, categories, rounds };
}

// ---------------------------------------------------------------------------------------------
// One round
// ---------------------------------------------------------------------------------------------

export async function loadRoundStandings(
  db: Database,
  edition: Edition,
  theRound: RoundRow,
): Promise<RoundStandings> {
  // The round's boulders, climbers and results.
  const boulders: BoulderInfo[] = await db
    .select({
      routeId: route.id,
      label: route.label,
      color: route.color,
      sequence: route.sequence,
      categoryId: route.categoryId,
    })
    .from(route)
    .where(eq(route.roundId, theRound.id))
    .orderBy(asc(route.sequence), asc(route.label));

  const climbers: ClimberInfo[] = await db
    .select({
      competitorId: competitor.id,
      bib: competitor.bib,
      firstName: person.firstName,
      lastName: person.lastName,
      club: competitor.club,
      categoryId: competitor.categoryId,
    })
    .from(roundEntry)
    .innerJoin(competitor, eq(competitor.id, roundEntry.competitorId))
    .innerJoin(person, eq(person.id, competitor.personId))
    // Confirmed climbers only, like the public climbers list (decision P): someone withdrawn or
    // rejected after being entered is no longer shown, and their tops no longer share the pot.
    .where(and(eq(roundEntry.roundId, theRound.id), eq(competitor.status, "confirmed")));

  const routeIds = boulders.map((boulder) => boulder.routeId);
  const ascents =
    routeIds.length === 0
      ? []
      : await db.select().from(ascent).where(inArray(ascent.routeId, routeIds));

  // Countback in semi/final needs the previous round's saved ranks. The previous round is always
  // finalized before this one gets climbers, so round_result has them.
  // edition.rounds is sorted by sequence, so the previous round is the one just before this one
  // in that list - even if the sequence numbers have a gap (an edition without a semi-final).
  const previousRanks = new Map<string, number>();
  const roundIndex = edition.rounds.findIndex((candidate) => candidate.id === theRound.id);
  const previousRound = roundIndex > 0 ? edition.rounds[roundIndex - 1] : undefined;
  if (theRound.kind !== "open" && previousRound !== undefined) {
    const saved = await db
      .select({ competitorId: roundResult.competitorId, rank: roundResult.rank })
      .from(roundResult)
      .where(eq(roundResult.roundId, previousRound.id));
    for (const row of saved) {
      previousRanks.set(row.competitorId, row.rank);
    }
  }

  const categories: CategoryStanding[] = [];
  for (const theCategory of edition.categories) {
    const categoryClimbers = climbers.filter((climber) => climber.categoryId === theCategory.id);
    if (theRound.kind === "open") {
      categories.push(openRoundStanding(theRound, theCategory.id, categoryClimbers, boulders, ascents));
    } else {
      categories.push(
        worldClimbingStanding(theRound, theCategory.id, categoryClimbers, boulders, ascents, previousRanks),
      );
    }
  }

  // A finalized round: the saved ranking is the official one. Use it for rank, score and
  // totals; the per-boulder details still come from the ascents above, which can no longer
  // change. A climber without a saved row is not part of the official ranking, so they are
  // left out rather than shown with a computed rank among the saved ones.
  if (theRound.status === "finalized") {
    const saved = await db.select().from(roundResult).where(eq(roundResult.roundId, theRound.id));
    const savedByCompetitor = new Map(saved.map((row) => [row.competitorId, row]));
    for (const standing of categories) {
      standing.rows = standing.rows.filter((row) => savedByCompetitor.has(row.climber.competitorId));
      for (const row of standing.rows) {
        const savedRow = savedByCompetitor.get(row.climber.competitorId);
        if (savedRow !== undefined) {
          row.rank = savedRow.rank;
          row.score = Number(savedRow.score); // numeric columns arrive as strings
          row.tops = savedRow.tops;
          row.flashes = savedRow.flashes;
          row.zones = savedRow.zones;
          row.topAttempts = savedRow.topAttempts;
          row.zoneAttempts = savedRow.zoneAttempts;
          row.advanced = savedRow.advanced;
        }
      }
      sortByRankThenBib(standing.rows);
    }
  }

  return {
    round: theRound,
    provisional: theRound.status !== "finalized",
    boulders,
    categories,
  };
}

function openRoundStanding(
  theRound: RoundRow,
  categoryId: string,
  climbers: ClimberInfo[],
  boulders: BoulderInfo[],
  ascents: (typeof ascent.$inferSelect)[],
): CategoryStanding {
  // The setup form and a database check make sure the open round has these settings.
  const settings = {
    potPoints: theRound.potPoints ?? 1000,
    flashMultiplier: Number(theRound.flashBonusMultiplier ?? "1.2"),
  };

  const result = scoreOpenRound({
    competitorIds: climbers.map((climber) => climber.competitorId),
    routeIds: boulders.map((boulder) => boulder.routeId),
    // Open-round encoding: flash = top_attempt 1, other top = top_attempt 2.
    ascents: ascents.map((row) => ({
      competitorId: row.competitorId,
      routeId: row.routeId,
      flash: row.topAttempt === 1,
    })),
    settings,
  });

  const climberById = new Map(climbers.map((climber) => [climber.competitorId, climber]));
  const rows: StandingRow[] = result.ranking.map((row) => ({
    climber: climberById.get(row.competitorId)!,
    rank: row.rank,
    score: roundScore(row.score),
    tops: row.tops,
    flashes: row.flashes,
    zones: null,
    topAttempts: null,
    zoneAttempts: null,
    // Nobody advances on 0 points: before the first tops everyone shares rank 1, and the climbers
    // with no tops would otherwise all count as "within the places".
    advanced: row.tops > 0 && advances(row.rank, theRound.advanceCount),
    boulders: row.boulders.map((boulder) => ({
      routeId: boulder.routeId,
      result: boulder.result,
      attempts: null,
      zoneAttempt: null,
      topAttempt: null, // never show the stored "2" as an attempt count
      points: roundScore(boulder.points),
    })),
  }));
  sortByRankThenBib(rows);

  return {
    categoryId,
    rows,
    boulders: result.boulders.map((stats) => ({
      routeId: stats.routeId,
      tops: stats.tops,
      flashes: stats.flashes,
      zones: null,
      value: roundScore(stats.value),
    })),
  };
}

function worldClimbingStanding(
  theRound: RoundRow,
  categoryId: string,
  climbers: ClimberInfo[],
  boulders: BoulderInfo[],
  ascents: (typeof ascent.$inferSelect)[],
  previousRanks: Map<string, number>,
): CategoryStanding {
  const categoryBoulders = boulders.filter((boulder) => boulder.categoryId === categoryId);
  const competitorIds = climbers.map((climber) => climber.competitorId);

  const rows = scoreWorldClimbingRound({
    competitorIds,
    routeIds: categoryBoulders.map((boulder) => boulder.routeId),
    // In semi/final, attempts is always filled in (a database trigger checks it).
    ascents: ascents.map((row) => ({
      competitorId: row.competitorId,
      routeId: row.routeId,
      attempts: row.attempts ?? 0,
      zoneAttempt: row.zoneAttempt,
      topAttempt: row.topAttempt,
    })),
    previousRanks,
  });

  const climberById = new Map(climbers.map((climber) => [climber.competitorId, climber]));
  const standingRows: StandingRow[] = rows.map((row) => ({
    climber: climberById.get(row.competitorId)!,
    rank: row.rank,
    score: row.scoreTenths / 10,
    tops: row.tops,
    flashes: null,
    zones: row.zones,
    topAttempts: row.topAttempts,
    zoneAttempts: row.zoneAttempts,
    // As in the open round: nobody advances on 0 points.
    advanced: row.scoreTenths > 0 && advances(row.rank, theRound.advanceCount),
    boulders: row.boulders.map((boulder) => {
      let result: BoulderResult["result"] = "none";
      if (boulder.topAttempt !== null) {
        result = "top";
      } else if (boulder.zoneAttempt !== null) {
        result = "zone";
      }
      return {
        routeId: boulder.routeId,
        result,
        attempts: boulder.attempts,
        zoneAttempt: boulder.zoneAttempt,
        topAttempt: boulder.topAttempt,
        points: boulder.pointsTenths / 10,
      };
    }),
  }));
  sortByRankThenBib(standingRows);

  // Per-boulder counts, over this category's climbers.
  const inCategory = new Set(competitorIds);
  const stats: BoulderStats[] = categoryBoulders.map((boulder) => {
    let tops = 0;
    let flashes = 0;
    let zones = 0;
    for (const row of ascents) {
      if (row.routeId !== boulder.routeId || !inCategory.has(row.competitorId)) {
        continue;
      }
      if (row.topAttempt !== null) {
        tops += 1;
      }
      if (row.topAttempt === 1) {
        flashes += 1;
      }
      if (row.zoneAttempt !== null) {
        zones += 1;
      }
    }
    return { routeId: boulder.routeId, tops, flashes, zones, value: null };
  });

  return { categoryId, rows: standingRows, boulders: stats };
}

// Rank first; climbers sharing a rank are listed by bib number so the order is stable.
function sortByRankThenBib(rows: StandingRow[]) {
  rows.sort((a, b) => a.rank - b.rank || a.climber.bib - b.climber.bib);
}

// ---------------------------------------------------------------------------------------------
// The overall ranking
// ---------------------------------------------------------------------------------------------

export type OverallRow = {
  climber: ClimberInfo;
  rank: number;
  lastRound: RoundRow;
};

export type OverallStandings = {
  provisional: boolean; // true until the edition is finalized
  categories: { categoryId: string; rows: OverallRow[] }[];
};

export async function loadOverall(db: Database, edition: Edition): Promise<OverallStandings> {
  const roundById = new Map(edition.rounds.map((theRound) => [theRound.id, theRound]));

  // A finalized edition: read the saved ranking.
  if (edition.status === "finalized") {
    const saved = await db
      .select({
        competitorId: competitor.id,
        bib: competitor.bib,
        firstName: person.firstName,
        lastName: person.lastName,
        club: competitor.club,
        categoryId: competitor.categoryId,
        rank: finalResult.rank,
        lastRoundId: finalResult.lastRoundId,
      })
      .from(finalResult)
      .innerJoin(competitor, eq(competitor.id, finalResult.competitorId))
      .innerJoin(person, eq(person.id, competitor.personId))
      .where(eq(finalResult.competitionId, edition.id))
      .orderBy(asc(finalResult.rank), asc(competitor.bib));

    return {
      provisional: false,
      categories: edition.categories.map((theCategory) => ({
        categoryId: theCategory.id,
        rows: saved
          .filter((row) => row.categoryId === theCategory.id)
          .map((row) => ({
            climber: {
              competitorId: row.competitorId,
              bib: row.bib,
              firstName: row.firstName,
              lastName: row.lastName,
              club: row.club,
              categoryId: row.categoryId,
            },
            rank: row.rank,
            lastRound: roundById.get(row.lastRoundId)!,
          })),
      })),
    };
  }

  // Otherwise compute it from each round's current standings.
  const allStandings: RoundStandings[] = [];
  for (const theRound of edition.rounds) {
    allStandings.push(await loadRoundStandings(db, edition, theRound));
  }

  const categories = edition.categories.map((theCategory) => {
    const climberById = new Map<string, ClimberInfo>();
    const roundRanks: RoundRanks[] = [];
    for (const standings of allStandings) {
      const standing = standings.categories.find((entry) => entry.categoryId === theCategory.id);
      if (standing === undefined || standing.rows.length === 0) {
        continue; // nobody in this round yet
      }
      const ranks = new Map<string, number>();
      for (const row of standing.rows) {
        ranks.set(row.climber.competitorId, row.rank);
        climberById.set(row.climber.competitorId, row.climber);
      }
      roundRanks.push({ roundId: standings.round.id, sequence: standings.round.sequence, ranks });
    }

    const rows: OverallRow[] = computeOverall(roundRanks).map((row) => ({
      climber: climberById.get(row.competitorId)!,
      rank: row.rank,
      lastRound: roundById.get(row.lastRoundId)!,
    }));
    rows.sort((a, b) => a.rank - b.rank || a.climber.bib - b.climber.bib);
    return { categoryId: theCategory.id, rows };
  });

  return { provisional: true, categories };
}

// ---------------------------------------------------------------------------------------------
// The registered climbers list
// ---------------------------------------------------------------------------------------------

// Confirmed climbers only (decision P): pending sign-ups are not public.
export async function loadConfirmedClimbers(db: Database, edition: Edition): Promise<ClimberInfo[]> {
  return db
    .select({
      competitorId: competitor.id,
      bib: competitor.bib,
      firstName: person.firstName,
      lastName: person.lastName,
      club: competitor.club,
      categoryId: competitor.categoryId,
    })
    .from(competitor)
    .innerJoin(person, eq(person.id, competitor.personId))
    .where(and(eq(competitor.competitionId, edition.id), eq(competitor.status, "confirmed")))
    .orderBy(asc(person.lastName), asc(person.firstName), asc(competitor.bib));
}
