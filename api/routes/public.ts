// Public endpoints: anyone can call them, no login. See docs/04-architecture.md.
//
// They only ever return public fields: every response goes through its zod schema in
// public-schemas.ts, which drops anything not listed there.

import { Hono, type Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { desc, inArray } from "drizzle-orm";
import type { z } from "zod";
import { competition } from "../db/schema";
import type { ApiEnv } from "../env";
import {
  loadConfirmedClimbers,
  loadOverall,
  loadPublicEdition,
  loadRoundStandings,
  type BoulderResult,
  type ClimberInfo,
  type Edition,
  type RoundRow,
} from "../results/standings";
import {
  boulderDetail,
  competitorDetail,
  competitorList,
  editionDetail,
  editionList,
  overallLeaderboard,
  roundBoulders,
  roundLeaderboard,
} from "./public-schemas";

// ---------------------------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------------------------

// How long a cache in front of the API (a CDN, later) may reuse a response.
//   "live": 3 seconds - pages poll every ~5 seconds while a round is live, and on finals night a
//           CDN then answers almost every request without reaching the server.
//   "settled": 5 minutes - finalized results change only if an admin reopens a round.
type Freshness = "live" | "settled";

function sendJson<Schema extends z.ZodType>(
  c: Context<ApiEnv>,
  schema: Schema,
  data: z.input<Schema>,
  freshness: Freshness,
) {
  // parse() checks the shape and drops every field the schema does not list.
  const body = schema.parse(data);
  const seconds = freshness === "live" ? 3 : 300;
  c.header("Cache-Control", `public, max-age=0, s-maxage=${seconds}`);
  return c.json(body as object);
}

// Stops the request with a 404 and an error code (the onError handler in app.ts turns it into
// { error: { code, message } }).
function notFound(code: string): never {
  throw new HTTPException(404, { message: code });
}

async function editionFromRequest(c: Context<ApiEnv>): Promise<Edition> {
  const year = Number(c.req.param("year"));
  if (!Number.isInteger(year)) {
    notFound("EDITION_NOT_FOUND");
  }
  const edition = await loadPublicEdition(c.var.getDb(), year);
  if (edition === null) {
    notFound("EDITION_NOT_FOUND");
  }
  return edition;
}

function roundFromRequest(c: Context<ApiEnv>, edition: Edition): RoundRow {
  const kind = c.req.param("kind");
  const theRound = edition.rounds.find((candidate) => candidate.kind === kind);
  if (theRound === undefined) {
    notFound("ROUND_NOT_FOUND");
  }
  return theRound;
}

// The optional ?category=women filter. Returns the categories to include.
function categoriesFromRequest(c: Context<ApiEnv>, edition: Edition) {
  const code = c.req.query("category");
  if (code === undefined || code === "") {
    return edition.categories;
  }
  const match = edition.categories.filter((theCategory) => theCategory.code === code);
  if (match.length === 0) {
    notFound("CATEGORY_NOT_FOUND");
  }
  return match;
}

function categoryCode(edition: Edition, categoryId: string): string {
  return edition.categories.find((theCategory) => theCategory.id === categoryId)?.code ?? "";
}

function toPublicClimber(edition: Edition, climber: ClimberInfo) {
  return {
    bib: climber.bib,
    firstName: climber.firstName,
    lastName: climber.lastName,
    club: climber.club,
    category: categoryCode(edition, climber.categoryId),
  };
}

function isoOrNull(date: Date | null): string | null {
  return date === null ? null : date.toISOString();
}

// Finalized results only change if an admin reopens, so they may be cached longer.
function roundFreshness(theRound: RoundRow): Freshness {
  return theRound.status === "finalized" ? "settled" : "live";
}

function editionFreshness(edition: Edition): Freshness {
  return edition.status === "finalized" ? "settled" : "live";
}

// ---------------------------------------------------------------------------------------------
// Endpoints
// ---------------------------------------------------------------------------------------------

export const publicRoutes = new Hono<ApiEnv>();

// All published editions, newest first.
publicRoutes.get("/editions", async (c) => {
  const rows = await c.var
    .getDb()
    .select()
    .from(competition)
    .where(inArray(competition.status, ["active", "finalized"]))
    .orderBy(desc(competition.year));

  return sendJson(
    c,
    editionList,
    {
      editions: rows.map((row) => ({
        year: row.year,
        name: row.name,
        status: row.status as "active" | "finalized",
        isCurrent: row.isCurrent,
      })),
    },
    "live",
  );
});

// One edition: categories and rounds with their status.
publicRoutes.get("/editions/:year", async (c) => {
  const edition = await editionFromRequest(c);
  return sendJson(
    c,
    editionDetail,
    {
      year: edition.year,
      name: edition.name,
      status: edition.status as "active" | "finalized",
      isCurrent: edition.isCurrent,
      registrationOpensAt: isoOrNull(edition.registrationOpensAt),
      registrationClosesAt: isoOrNull(edition.registrationClosesAt),
      categories: edition.categories.map((theCategory) => ({
        code: theCategory.code,
        nameEn: theCategory.nameEn,
        nameTr: theCategory.nameTr,
      })),
      rounds: edition.rounds.map((theRound) => ({
        kind: theRound.kind,
        sequence: theRound.sequence,
        status: theRound.status,
        startsAt: isoOrNull(theRound.startsAt),
        endsAt: isoOrNull(theRound.endsAt),
        advanceCount: theRound.advanceCount,
        potPoints: theRound.potPoints,
        flashBonusMultiplier:
          theRound.flashBonusMultiplier === null ? null : Number(theRound.flashBonusMultiplier),
      })),
    },
    "live",
  );
});

// The overall ranking per category.
publicRoutes.get("/editions/:year/leaderboard", async (c) => {
  const edition = await editionFromRequest(c);
  const wanted = categoriesFromRequest(c, edition);
  const overall = await loadOverall(c.var.getDb(), edition);

  return sendJson(
    c,
    overallLeaderboard,
    {
      year: edition.year,
      provisional: overall.provisional,
      categories: wanted.map((theCategory) => {
        const standing = overall.categories.find((entry) => entry.categoryId === theCategory.id);
        return {
          code: theCategory.code,
          entries: (standing?.rows ?? []).map((row) => ({
            rank: row.rank,
            climber: toPublicClimber(edition, row.climber),
            lastRound: row.lastRound.kind,
          })),
        };
      }),
    },
    editionFreshness(edition),
  );
});

// One round's ranking per category.
publicRoutes.get("/editions/:year/rounds/:kind/leaderboard", async (c) => {
  const edition = await editionFromRequest(c);
  const theRound = roundFromRequest(c, edition);
  const wanted = categoriesFromRequest(c, edition);
  const standings = await loadRoundStandings(c.var.getDb(), edition, theRound);

  return sendJson(
    c,
    roundLeaderboard,
    {
      year: edition.year,
      round: { kind: theRound.kind, status: theRound.status },
      provisional: standings.provisional,
      categories: wanted.map((theCategory) => {
        const standing = standings.categories.find((entry) => entry.categoryId === theCategory.id);
        return {
          code: theCategory.code,
          entries: (standing?.rows ?? []).map((row) => ({
            rank: row.rank,
            climber: toPublicClimber(edition, row.climber),
            score: row.score,
            tops: row.tops,
            flashes: row.flashes,
            zones: row.zones,
            topAttempts: row.topAttempts,
            zoneAttempts: row.zoneAttempts,
            advanced: row.advanced,
          })),
        };
      }),
    },
    roundFreshness(theRound),
  );
});

// One round's boulders per category, with tops, flashes and (open round) current value.
publicRoutes.get("/editions/:year/rounds/:kind/boulders", async (c) => {
  const edition = await editionFromRequest(c);
  const theRound = roundFromRequest(c, edition);
  const wanted = categoriesFromRequest(c, edition);
  const standings = await loadRoundStandings(c.var.getDb(), edition, theRound);
  const boulderById = new Map(standings.boulders.map((boulder) => [boulder.routeId, boulder]));

  return sendJson(
    c,
    roundBoulders,
    {
      year: edition.year,
      round: { kind: theRound.kind, status: theRound.status },
      categories: wanted.map((theCategory) => {
        const standing = standings.categories.find((entry) => entry.categoryId === theCategory.id);
        return {
          code: theCategory.code,
          boulders: (standing?.boulders ?? []).map((stats) => {
            const boulder = boulderById.get(stats.routeId)!;
            return {
              label: boulder.label,
              color: boulder.color,
              tops: stats.tops,
              flashes: stats.flashes,
              zones: stats.zones,
              value: stats.value,
            };
          }),
        };
      }),
    },
    roundFreshness(theRound),
  );
});

// One boulder: who topped (and flashed or zoned) it, per category.
publicRoutes.get("/editions/:year/boulders/:label", async (c) => {
  const edition = await editionFromRequest(c);
  const label = c.req.param("label");

  // Find the boulder: load each round's standings until one has a boulder with this label.
  for (const theRound of edition.rounds) {
    const standings = await loadRoundStandings(c.var.getDb(), edition, theRound);
    const boulder = standings.boulders.find((candidate) => candidate.label === label);
    if (boulder === undefined) {
      continue;
    }

    // Open-round boulders are climbed by every category; semi/final ones by one.
    const categories = edition.categories.filter(
      (theCategory) => boulder.categoryId === null || boulder.categoryId === theCategory.id,
    );

    return sendJson(
      c,
      boulderDetail,
      {
        year: edition.year,
        label: boulder.label,
        color: boulder.color,
        round: { kind: theRound.kind, status: theRound.status },
        category: boulder.categoryId === null ? null : categoryCode(edition, boulder.categoryId),
        categories: categories.map((theCategory) => {
          const standing = standings.categories.find((entry) => entry.categoryId === theCategory.id)!;
          const stats = standing.boulders.find((entry) => entry.routeId === boulder.routeId)!;
          const results = [];
          for (const row of standing.rows) {
            const result = row.boulders.find((entry) => entry.routeId === boulder.routeId);
            if (result !== undefined) {
              results.push({
                climber: toPublicClimber(edition, row.climber),
                result: result.result,
                attempts: result.attempts,
                zoneAttempt: result.zoneAttempt,
                topAttempt: result.topAttempt,
                points: result.points,
              });
            }
          }
          // Best result first: most points, then bib.
          results.sort((a, b) => b.points - a.points || a.climber.bib - b.climber.bib);
          return {
            code: theCategory.code,
            tops: stats.tops,
            flashes: stats.flashes,
            zones: stats.zones,
            value: stats.value,
            results,
          };
        }),
      },
      roundFreshness(theRound),
    );
  }

  notFound("BOULDER_NOT_FOUND");
});

// The registered climbers list: confirmed climbers only (decision P).
publicRoutes.get("/editions/:year/competitors", async (c) => {
  const edition = await editionFromRequest(c);
  const wanted = categoriesFromRequest(c, edition);
  const climbers = await loadConfirmedClimbers(c.var.getDb(), edition);

  return sendJson(
    c,
    competitorList,
    {
      year: edition.year,
      categories: wanted.map((theCategory) => ({
        code: theCategory.code,
        climbers: climbers
          .filter((climber) => climber.categoryId === theCategory.id)
          .map((climber) => toPublicClimber(edition, climber)),
      })),
    },
    "live",
  );
});

// One climber: their result in every round they took part in, boulder by boulder.
publicRoutes.get("/editions/:year/competitors/:bib", async (c) => {
  const edition = await editionFromRequest(c);
  const bib = Number(c.req.param("bib"));
  const climbers = await loadConfirmedClimbers(c.var.getDb(), edition);
  const climber = climbers.find((candidate) => candidate.bib === bib);
  if (climber === undefined) {
    notFound("COMPETITOR_NOT_FOUND");
  }

  const rounds = [];
  for (const theRound of edition.rounds) {
    const standings = await loadRoundStandings(c.var.getDb(), edition, theRound);
    const standing = standings.categories.find((entry) => entry.categoryId === climber.categoryId);
    const row = standing?.rows.find((entry) => entry.climber.competitorId === climber.competitorId);
    if (standing === undefined || row === undefined) {
      continue; // not in this round
    }

    // Every boulder this category climbs in the round, with the climber's result on it.
    const boulders = standing.boulders.map((stats) => {
      const boulder = standings.boulders.find((candidate) => candidate.routeId === stats.routeId)!;
      const result: BoulderResult | undefined = row.boulders.find(
        (entry) => entry.routeId === stats.routeId,
      );
      return {
        label: boulder.label,
        color: boulder.color,
        result: result?.result ?? "none",
        attempts: result?.attempts ?? null,
        zoneAttempt: result?.zoneAttempt ?? null,
        topAttempt: result?.topAttempt ?? null,
        points: result?.points ?? 0,
      };
    });

    rounds.push({
      kind: theRound.kind,
      status: theRound.status,
      provisional: standings.provisional,
      rank: row.rank,
      score: row.score,
      tops: row.tops,
      flashes: row.flashes,
      zones: row.zones,
      topAttempts: row.topAttempts,
      zoneAttempts: row.zoneAttempts,
      advanced: row.advanced,
      boulders,
    });
  }

  return sendJson(
    c,
    competitorDetail,
    { year: edition.year, climber: toPublicClimber(edition, climber), rounds },
    editionFreshness(edition),
  );
});
