// Tests for api/scoring, built from the worked examples in docs/03-scoring.md.

import { describe, expect, it } from "vitest";
import { boulderPointsTenths, scoreWorldClimbingRound } from "./world-climbing";
import { roundScore, scoreOpenRound, type OpenAscent } from "./open-round";
import { computeOverall } from "./overall";
import { advances, assignRanks } from "./ranking";

const DEFAULT_SETTINGS = { potPoints: 1000, flashMultiplier: 1.2 };

// Finds one climber's row, failing the test clearly if it is missing.
function rowOf<T extends { competitorId: string }>(rows: T[], competitorId: string): T {
  const row = rows.find((candidate) => candidate.competitorId === competitorId);
  if (row === undefined) {
    throw new Error(`No row for ${competitorId}`);
  }
  return row;
}

describe("assignRanks", () => {
  it("shares ranks on ties and skips the shared places", () => {
    const ranked = assignRanks([90, 80, 80, 70], (a, b) => b - a);
    expect(ranked.map((item) => item.rank)).toEqual([1, 2, 2, 4]);
  });

  it("lets everyone tied on the last place advance", () => {
    expect(advances(24, 24)).toBe(true);
    expect(advances(25, 24)).toBe(false);
    expect(advances(1, null)).toBe(false); // the last round has no next round
  });
});

describe("open round", () => {
  it("shares the pot: O-7 topped by 5 women, 2 flashed -> 240, 240, 200, 200, 200", () => {
    const ascents: OpenAscent[] = [
      { competitorId: "a", routeId: "O-7", flash: true },
      { competitorId: "b", routeId: "O-7", flash: true },
      { competitorId: "c", routeId: "O-7", flash: false },
      { competitorId: "d", routeId: "O-7", flash: false },
      { competitorId: "e", routeId: "O-7", flash: false },
    ];
    const result = scoreOpenRound({
      competitorIds: ["a", "b", "c", "d", "e"],
      routeIds: ["O-7"],
      ascents,
      settings: DEFAULT_SETTINGS,
    });

    expect(result.boulders[0]).toEqual({ routeId: "O-7", tops: 5, flashes: 2, value: 200 });
    expect(rowOf(result.ranking, "a").score).toBeCloseTo(240);
    expect(rowOf(result.ranking, "c").score).toBeCloseTo(200);
    expect(rowOf(result.ranking, "a").rank).toBe(1);
    expect(rowOf(result.ranking, "b").rank).toBe(1);
    expect(rowOf(result.ranking, "c").rank).toBe(3);
  });

  it("splits 1000 among 4 tops (250) or 100 tops (10)", () => {
    const four = scoreOpenRound({
      competitorIds: ["a", "b", "c", "d"],
      routeIds: ["r"],
      ascents: ["a", "b", "c", "d"].map((id) => ({ competitorId: id, routeId: "r", flash: false })),
      settings: DEFAULT_SETTINGS,
    });
    expect(four.boulders[0].value).toBe(250);

    const climbers = Array.from({ length: 100 }, (_, index) => `c${index}`);
    const hundred = scoreOpenRound({
      competitorIds: climbers,
      routeIds: ["r"],
      ascents: climbers.map((id) => ({ competitorId: id, routeId: "r", flash: false })),
      settings: DEFAULT_SETTINGS,
    });
    expect(hundred.boulders[0].value).toBe(10);
  });

  it("values an untopped boulder at the whole pot, and keeps climbers with no tops", () => {
    const result = scoreOpenRound({
      competitorIds: ["a", "b"],
      routeIds: ["r1", "r2"],
      ascents: [{ competitorId: "a", routeId: "r1", flash: false }],
      settings: DEFAULT_SETTINGS,
    });
    expect(result.boulders.find((b) => b.routeId === "r2")!.value).toBe(1000);
    expect(rowOf(result.ranking, "b")).toMatchObject({ score: 0, tops: 0, rank: 2 });
  });

  it("ignores other categories' ascents: the pot is shared within a category", () => {
    const result = scoreOpenRound({
      competitorIds: ["woman"],
      routeIds: ["r"],
      ascents: [
        { competitorId: "woman", routeId: "r", flash: false },
        { competitorId: "man", routeId: "r", flash: false },
      ],
      settings: DEFAULT_SETTINGS,
    });
    expect(rowOf(result.ranking, "woman").score).toBe(1000);
    expect(result.ranking).toHaveLength(1);
  });

  it("uses the round's own pot and flash multiplier", () => {
    const result = scoreOpenRound({
      competitorIds: ["a", "b"],
      routeIds: ["r"],
      ascents: [
        { competitorId: "a", routeId: "r", flash: true },
        { competitorId: "b", routeId: "r", flash: false },
      ],
      settings: { potPoints: 500, flashMultiplier: 1.5 },
    });
    expect(rowOf(result.ranking, "a").score).toBe(375); // 250 x 1.5
    expect(rowOf(result.ranking, "b").score).toBe(250);
  });

  it("breaks equal scores by more tops, then more flashes", () => {
    // a and b both end on 1000 points:
    //   a: one top on r1 (alone) = 1000 points, 1 top
    //   b: tops on r2 and r3, each shared with one other climber = 500 + 500, 2 tops
    const result = scoreOpenRound({
      competitorIds: ["a", "b", "x", "y"],
      routeIds: ["r1", "r2", "r3"],
      ascents: [
        { competitorId: "a", routeId: "r1", flash: false },
        { competitorId: "b", routeId: "r2", flash: false },
        { competitorId: "x", routeId: "r2", flash: false },
        { competitorId: "b", routeId: "r3", flash: false },
        { competitorId: "y", routeId: "r3", flash: false },
      ],
      settings: DEFAULT_SETTINGS,
    });
    expect(rowOf(result.ranking, "a").score).toBe(rowOf(result.ranking, "b").score);
    expect(rowOf(result.ranking, "b").rank).toBe(1); // more tops
    expect(rowOf(result.ranking, "a").rank).toBe(2);
  });

  it("shares the rank when score, tops and flashes are all equal", () => {
    const result = scoreOpenRound({
      competitorIds: ["a", "b", "c"],
      routeIds: ["r"],
      ascents: [
        { competitorId: "a", routeId: "r", flash: true },
        { competitorId: "b", routeId: "r", flash: true },
      ],
      settings: DEFAULT_SETTINGS,
    });
    expect(rowOf(result.ranking, "a").rank).toBe(1);
    expect(rowOf(result.ranking, "b").rank).toBe(1);
    expect(rowOf(result.ranking, "c").rank).toBe(3);
  });

  it("treats sums that differ only by computer rounding noise as equal", () => {
    // a and b top the same three boulders (each topped by 3 climbers, worth 333.33...), but
    // the ascents arrive in a different order, so the sums are added in a different order.
    const ascents: OpenAscent[] = [];
    for (const routeId of ["r1", "r2", "r3"]) {
      ascents.push({ competitorId: "a", routeId, flash: false });
      ascents.push({ competitorId: "z", routeId, flash: true });
    }
    for (const routeId of ["r3", "r2", "r1"]) {
      ascents.push({ competitorId: "b", routeId, flash: false });
    }
    const result = scoreOpenRound({
      competitorIds: ["a", "b", "z"],
      routeIds: ["r1", "r2", "r3"],
      ascents,
      settings: DEFAULT_SETTINGS,
    });
    expect(rowOf(result.ranking, "a").rank).toBe(rowOf(result.ranking, "b").rank);
  });

  it("rounds scores to 2 decimals for display", () => {
    expect(roundScore(1000 / 3)).toBe(333.33);
    expect(roundScore(2000 / 3)).toBe(666.67);
  });
});

describe("semi-final and final (World Climbing)", () => {
  it("scores a boulder in tenths: top on attempt 3 = 24.8, zone on attempt 2 = 9.9", () => {
    expect(boulderPointsTenths({ zoneAttempt: 1, topAttempt: 3 })).toBe(248);
    expect(boulderPointsTenths({ zoneAttempt: 2, topAttempt: null })).toBe(99);
    expect(boulderPointsTenths({ zoneAttempt: 1, topAttempt: 1 })).toBe(250); // flash
    expect(boulderPointsTenths({ zoneAttempt: null, topAttempt: null })).toBe(0);
  });

  it("adds up a climber's boulders, tops, zones and attempts", () => {
    const rows = scoreWorldClimbingRound({
      competitorIds: ["a"],
      routeIds: ["b1", "b2", "b3", "b4"],
      ascents: [
        { competitorId: "a", routeId: "b1", attempts: 1, zoneAttempt: 1, topAttempt: 1 },
        { competitorId: "a", routeId: "b2", attempts: 3, zoneAttempt: 1, topAttempt: 3 },
        { competitorId: "a", routeId: "b3", attempts: 5, zoneAttempt: 2, topAttempt: null },
        { competitorId: "a", routeId: "b4", attempts: 4, zoneAttempt: null, topAttempt: null },
      ],
      previousRanks: new Map(),
    });
    expect(rows[0]).toMatchObject({
      scoreTenths: 250 + 248 + 99,
      tops: 2,
      zones: 3,
      topAttempts: 4,
      zoneAttempts: 4,
      rank: 1,
    });
  });

  it("breaks a tie by the better rank in the previous round (countback)", () => {
    const sameResult = { attempts: 2, zoneAttempt: 1, topAttempt: 2 };
    const rows = scoreWorldClimbingRound({
      competitorIds: ["a", "b"],
      routeIds: ["b1"],
      ascents: [
        { competitorId: "a", routeId: "b1", ...sameResult },
        { competitorId: "b", routeId: "b1", ...sameResult },
      ],
      previousRanks: new Map([
        ["a", 7],
        ["b", 3],
      ]),
    });
    expect(rowOf(rows, "b").rank).toBe(1);
    expect(rowOf(rows, "a").rank).toBe(2);
  });

  it("shares the rank when the previous rank is equal too", () => {
    const rows = scoreWorldClimbingRound({
      competitorIds: ["a", "b"],
      routeIds: ["b1"],
      ascents: [],
      previousRanks: new Map([
        ["a", 5],
        ["b", 5],
      ]),
    });
    expect(rowOf(rows, "a").rank).toBe(1);
    expect(rowOf(rows, "b").rank).toBe(1);
  });

  it("orders a round that has not started by the previous round's ranks", () => {
    const rows = scoreWorldClimbingRound({
      competitorIds: ["a", "b", "c"],
      routeIds: ["b1"],
      ascents: [],
      previousRanks: new Map([
        ["a", 3],
        ["b", 1],
        ["c", 2],
      ]),
    });
    expect(rows.map((row) => row.competitorId)).toEqual(["b", "c", "a"]);
  });
});

describe("overall ranking", () => {
  it("puts finalists first, then semi-finalists, then the rest by open-round rank", () => {
    // Open: 5 climbers. Semi: the top 3. Final: the top 2.
    const overall = computeOverall([
      {
        roundId: "open",
        sequence: 1,
        ranks: new Map([
          ["a", 1],
          ["b", 2],
          ["c", 3],
          ["d", 4],
          ["e", 5],
        ]),
      },
      {
        roundId: "semi",
        sequence: 2,
        ranks: new Map([
          ["c", 1],
          ["a", 2],
          ["b", 3],
        ]),
      },
      {
        roundId: "final",
        sequence: 3,
        ranks: new Map([
          ["a", 1],
          ["c", 2],
        ]),
      },
    ]);
    const order = overall.map((row) => `${row.rank}:${row.competitorId}:${row.lastRoundId}`);
    expect(order).toEqual(["1:a:final", "2:c:final", "3:b:semi", "4:d:open", "5:e:open"]);
  });

  it("keeps climbers tied in their last round tied overall", () => {
    const overall = computeOverall([
      {
        roundId: "open",
        sequence: 1,
        ranks: new Map([
          ["a", 1],
          ["b", 2],
          ["c", 2],
        ]),
      },
    ]);
    expect(rowOf(overall, "b").rank).toBe(2);
    expect(rowOf(overall, "c").rank).toBe(2);
  });
});
