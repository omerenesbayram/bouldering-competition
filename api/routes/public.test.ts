// Tests for the public endpoints, against the real local database.
//
// Each test builds a tiny edition whose scores can be worked out by hand, inside a transaction
// that is rolled back at the end, and asks the API about it. The API is given that transaction
// as its database (createApi's getDatabase option), so it sees the test data and nothing is
// left behind. Without a DATABASE_URL the tests are skipped.

import { existsSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { createApi } from "../app";
import { closeDb, getDb, type Database } from "../db/client";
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
  staffUser,
} from "../db/schema";

if (!process.env.DATABASE_URL && existsSync(".env.local")) {
  process.loadEnvFile(".env.local");
}
const hasDatabase = Boolean(process.env.DATABASE_URL);

afterAll(async () => {
  await closeDb();
});

// Runs `body` in a transaction, gives it an API that uses that transaction, then rolls back.
async function withTestApi(body: (tx: Database, api: ReturnType<typeof createApi>) => Promise<void>) {
  const rollback = new Error("rollback");
  try {
    await getDb().transaction(async (tx) => {
      await body(tx, createApi({ getDatabase: () => tx }));
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) {
      throw error;
    }
  }
}

async function getJson(api: ReturnType<typeof createApi>, path: string) {
  const response = await api.request(`/api/v1${path}`);
  return { status: response.status, headers: response.headers, body: await response.json() };
}

// A small edition, year 1999:
//   Women: Ayşe (bib 1), Elif (bib 2), Zeynep (bib 3, pending - not public)
//   Men:   Ali (bib 4)
//   Open round (pot 1000, flash x1.2), boulders O-1 and O-2.
//     O-1: Ayşe flash, Elif top, Ali top.
//   So for the women O-1 is worth 1000 / 2 = 500: Ayşe 600, Elif 500.
//   For the men O-1 is worth 1000 / 1 = 1000: Ali 1000 (the pot is per category).
//   Semi-final with one women's boulder W-S1, nobody entered yet.
async function createEdition(tx: Database) {
  const ids = {
    admin: randomUUID(),
    edition: randomUUID(),
    women: randomUUID(),
    men: randomUUID(),
    open: randomUUID(),
    semi: randomUUID(),
    o1: randomUUID(),
    o2: randomUUID(),
    ws1: randomUUID(),
    ayse: randomUUID(),
    elif: randomUUID(),
    zeynep: randomUUID(),
    ali: randomUUID(),
  };

  await tx.insert(staffUser).values({
    id: ids.admin, username: "test-admin", passwordHash: "x", name: "Test Admin", role: "admin",
  });
  await tx.insert(competition).values({
    id: ids.edition, year: 1999, name: "Test 1999", status: "active", createdBy: ids.admin,
  });
  await tx.insert(category).values([
    { id: ids.women, competitionId: ids.edition, code: "women", gender: "female", nameEn: "Women", nameTr: "Kadınlar", sequence: 1 },
    { id: ids.men, competitionId: ids.edition, code: "men", gender: "male", nameEn: "Men", nameTr: "Erkekler", sequence: 2 },
  ]);
  await tx.insert(round).values([
    { id: ids.open, competitionId: ids.edition, kind: "open", sequence: 1, advanceCount: 1, potPoints: 1000, flashBonusMultiplier: "1.20", status: "live" },
    { id: ids.semi, competitionId: ids.edition, kind: "semi", sequence: 2, advanceCount: null },
  ]);
  await tx.insert(route).values([
    { id: ids.o1, roundId: ids.open, label: "O-1", color: "blue", sequence: 1 },
    { id: ids.o2, roundId: ids.open, label: "O-2", color: "red", sequence: 2 },
    { id: ids.ws1, roundId: ids.semi, categoryId: ids.women, label: "W-S1", sequence: 1 },
  ]);

  // People: every one has an email, phone and city, so the tests can check none of it leaks.
  const people = [
    { key: "ayse", first: "Ayşe", gender: "female", category: ids.women, bib: 1, status: "confirmed" },
    { key: "elif", first: "Elif", gender: "female", category: ids.women, bib: 2, status: "confirmed" },
    { key: "zeynep", first: "Zeynep", gender: "female", category: ids.women, bib: 3, status: "pending" },
    { key: "ali", first: "Ali", gender: "male", category: ids.men, bib: 4, status: "confirmed" },
  ] as const;
  for (const entry of people) {
    const personId = randomUUID();
    await tx.insert(person).values({
      id: personId,
      firstName: entry.first,
      lastName: "Test",
      gender: entry.gender,
      birthDate: "1990-05-05",
      email: `${entry.key}.secret@example.com`,
      phone: "+90 555 000 11 22",
    });
    await tx.insert(competitor).values({
      id: ids[entry.key],
      competitionId: ids.edition,
      personId,
      categoryId: entry.category,
      bib: entry.bib,
      city: "SecretCity",
      experience: "y3_5",
      consentAt: new Date(),
      status: entry.status,
      confirmedAt: entry.status === "confirmed" ? new Date() : null,
      confirmedBy: entry.status === "confirmed" ? ids.admin : null,
    });
  }

  await tx.insert(roundEntry).values([
    { roundId: ids.open, competitorId: ids.ayse },
    { roundId: ids.open, competitorId: ids.elif },
    { roundId: ids.open, competitorId: ids.ali },
  ]);
  await tx.insert(ascent).values([
    { competitorId: ids.ayse, routeId: ids.o1, topAttempt: 1, enteredBy: ids.admin }, // flash
    { competitorId: ids.elif, routeId: ids.o1, topAttempt: 2, enteredBy: ids.admin }, // top
    { competitorId: ids.ali, routeId: ids.o1, topAttempt: 2, enteredBy: ids.admin }, // top
  ]);

  return ids;
}

describe.skipIf(!hasDatabase)("public API", () => {
  it("computes the open round live, with the pot shared per category", async () => {
    await withTestApi(async (tx, api) => {
      await createEdition(tx);
      const { status, headers, body } = await getJson(api, "/editions/1999/rounds/open/leaderboard");

      expect(status).toBe(200);
      expect(body.provisional).toBe(true);
      expect(headers.get("cache-control")).toContain("s-maxage=3");

      const women = body.categories.find((entry: { code: string }) => entry.code === "women");
      expect(women.entries.map((e: { climber: { bib: number }; score: number; rank: number }) => [e.rank, e.climber.bib, e.score])).toEqual([
        [1, 1, 600],
        [2, 2, 500],
      ]);
      expect(women.entries[0].advanced).toBe(true); // advance_count 1
      expect(women.entries[1].advanced).toBe(false);

      const men = body.categories.find((entry: { code: string }) => entry.code === "men");
      expect(men.entries[0].score).toBe(1000);
    });
  });

  it("filters by category and refuses unknown ones", async () => {
    await withTestApi(async (tx, api) => {
      await createEdition(tx);
      const women = await getJson(api, "/editions/1999/rounds/open/leaderboard?category=women");
      expect(women.body.categories).toHaveLength(1);
      const unknown = await getJson(api, "/editions/1999/rounds/open/leaderboard?category=kids");
      expect(unknown.status).toBe(404);
      expect(unknown.body.error.code).toBe("CATEGORY_NOT_FOUND");
    });
  });

  it("never returns personal data from any public endpoint", async () => {
    await withTestApi(async (tx, api) => {
      await createEdition(tx);
      const paths = [
        "/editions/1999",
        "/editions/1999/leaderboard",
        "/editions/1999/rounds/open/leaderboard",
        "/editions/1999/rounds/open/boulders",
        "/editions/1999/boulders/O-1",
        "/editions/1999/competitors",
        "/editions/1999/competitors/1",
      ];
      for (const path of paths) {
        const response = await api.request(`/api/v1${path}`);
        const text = await response.text();
        expect(response.status, path).toBe(200);
        expect(text, path).not.toContain("secret@example.com");
        expect(text, path).not.toContain("555");
        expect(text, path).not.toContain("SecretCity");
        expect(text, path).not.toContain("1990-05-05");
      }
    });
  });

  it("shows only confirmed climbers", async () => {
    await withTestApi(async (tx, api) => {
      await createEdition(tx);
      const list = await getJson(api, "/editions/1999/competitors");
      const bibs = list.body.categories.flatMap((entry: { climbers: { bib: number }[] }) =>
        entry.climbers.map((climber) => climber.bib),
      );
      expect(bibs.sort()).toEqual([1, 2, 4]);

      const pending = await getJson(api, "/editions/1999/competitors/3");
      expect(pending.status).toBe(404);
      expect(pending.body.error.code).toBe("COMPETITOR_NOT_FOUND");
    });
  });

  it("hides draft editions", async () => {
    await withTestApi(async (tx, api) => {
      const ids = await createEdition(tx);
      await tx.update(competition).set({ status: "draft" }).where(eq(competition.id, ids.edition));
      const response = await getJson(api, "/editions/1999");
      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe("EDITION_NOT_FOUND");
      const list = await getJson(api, "/editions");
      expect(list.body.editions.map((entry: { year: number }) => entry.year)).not.toContain(1999);
    });
  });

  it("shows a boulder's value and who topped it, per category", async () => {
    await withTestApi(async (tx, api) => {
      await createEdition(tx);
      const { body } = await getJson(api, "/editions/1999/boulders/O-1");
      expect(body.category).toBeNull();
      const women = body.categories.find((entry: { code: string }) => entry.code === "women");
      expect(women).toMatchObject({ tops: 2, flashes: 1, value: 500 });
      expect(women.results.map((r: { result: string; points: number }) => [r.result, r.points])).toEqual([
        ["flash", 600],
        ["top", 500],
      ]);

      const untopped = await getJson(api, "/editions/1999/rounds/open/boulders?category=women");
      const o2 = untopped.body.categories[0].boulders.find((b: { label: string }) => b.label === "O-2");
      expect(o2).toMatchObject({ tops: 0, value: 1000 });
    });
  });

  it("never shows the stored open-round top_attempt 2 as an attempt count", async () => {
    await withTestApi(async (tx, api) => {
      await createEdition(tx);
      const { body } = await getJson(api, "/editions/1999/competitors/2");
      const o1 = body.rounds[0].boulders.find((b: { label: string }) => b.label === "O-1");
      expect(o1).toMatchObject({ result: "top", attempts: null, topAttempt: null, points: 500 });
      const o2 = body.rounds[0].boulders.find((b: { label: string }) => b.label === "O-2");
      expect(o2).toMatchObject({ result: "none", points: 0 });
    });
  });

  it("reads a finalized round from round_result, not from the ascents", async () => {
    await withTestApi(async (tx, api) => {
      const ids = await createEdition(tx);
      // Saved results that differ on purpose from what the ascents would give.
      await tx.insert(roundResult).values([
        { roundId: ids.open, competitorId: ids.elif, categoryId: ids.women, rank: 1, score: "777.77", tops: 1, flashes: 0, advanced: true },
        { roundId: ids.open, competitorId: ids.ayse, categoryId: ids.women, rank: 2, score: "555.55", tops: 1, flashes: 1, advanced: false },
        { roundId: ids.open, competitorId: ids.ali, categoryId: ids.men, rank: 1, score: "1000.00", tops: 1, flashes: 0, advanced: true },
      ]);
      await tx.update(round).set({ status: "finalized" }).where(eq(round.id, ids.open));

      const { body, headers } = await getJson(api, "/editions/1999/rounds/open/leaderboard?category=women");
      expect(body.provisional).toBe(false);
      expect(headers.get("cache-control")).toContain("s-maxage=300");
      expect(body.categories[0].entries.map((e: { climber: { bib: number }; score: number }) => [e.climber.bib, e.score])).toEqual([
        [2, 777.77],
        [1, 555.55],
      ]);
    });
  });

  it("breaks semi-final ties by the open round's saved ranks (countback)", async () => {
    await withTestApi(async (tx, api) => {
      const ids = await createEdition(tx);
      await tx.insert(roundResult).values([
        { roundId: ids.open, competitorId: ids.ayse, categoryId: ids.women, rank: 2, score: "500", tops: 1, flashes: 0, advanced: true },
        { roundId: ids.open, competitorId: ids.elif, categoryId: ids.women, rank: 1, score: "600", tops: 1, flashes: 1, advanced: true },
        { roundId: ids.open, competitorId: ids.ali, categoryId: ids.men, rank: 1, score: "1000", tops: 1, flashes: 0, advanced: true },
      ]);
      await tx.update(round).set({ status: "finalized" }).where(eq(round.id, ids.open));
      await tx.update(round).set({ status: "live" }).where(eq(round.id, ids.semi));
      await tx.insert(roundEntry).values([
        { roundId: ids.semi, competitorId: ids.ayse },
        { roundId: ids.semi, competitorId: ids.elif },
      ]);
      // The same result for both: zone on attempt 1, top on attempt 2 = 24.9 points.
      await tx.insert(ascent).values([
        { competitorId: ids.ayse, routeId: ids.ws1, attempts: 2, zoneAttempt: 1, topAttempt: 2, enteredBy: ids.admin },
        { competitorId: ids.elif, routeId: ids.ws1, attempts: 2, zoneAttempt: 1, topAttempt: 2, enteredBy: ids.admin },
      ]);

      const { body } = await getJson(api, "/editions/1999/rounds/semi/leaderboard?category=women");
      const entries = body.categories[0].entries;
      expect(entries.map((e: { climber: { bib: number }; rank: number; score: number }) => [e.rank, e.climber.bib, e.score])).toEqual([
        [1, 2, 24.9], // Elif: better open-round rank
        [2, 1, 24.9],
      ]);
      expect(entries[0]).toMatchObject({ tops: 1, zones: 1, topAttempts: 2, zoneAttempts: 1, flashes: null });
    });
  });

  it("builds the overall ranking from the furthest round, and reads final_result once finalized", async () => {
    await withTestApi(async (tx, api) => {
      const ids = await createEdition(tx);
      // Elif reached the semi; Ayşe did not.
      await tx.insert(roundEntry).values({ roundId: ids.semi, competitorId: ids.elif });

      const live = await getJson(api, "/editions/1999/leaderboard?category=women");
      expect(live.body.provisional).toBe(true);
      expect(live.body.categories[0].entries.map((e: { climber: { bib: number }; lastRound: string }) => [e.climber.bib, e.lastRound])).toEqual([
        [2, "semi"],
        [1, "open"],
      ]);

      await tx.insert(finalResult).values([
        { competitionId: ids.edition, competitorId: ids.ayse, categoryId: ids.women, rank: 1, lastRoundId: ids.semi },
        { competitionId: ids.edition, competitorId: ids.elif, categoryId: ids.women, rank: 2, lastRoundId: ids.semi },
      ]);
      await tx.execute(sql`update competition set status = 'finalized' where id = ${ids.edition}`);

      const saved = await getJson(api, "/editions/1999/leaderboard?category=women");
      expect(saved.body.provisional).toBe(false);
      expect(saved.body.categories[0].entries.map((e: { climber: { bib: number } }) => e.climber.bib)).toEqual([1, 2]);
    });
  });

  it("answers with error codes for things that do not exist", async () => {
    await withTestApi(async (tx, api) => {
      await createEdition(tx);
      const cases: [string, string][] = [
        ["/editions/1888", "EDITION_NOT_FOUND"],
        ["/editions/not-a-year", "EDITION_NOT_FOUND"],
        ["/editions/1999/rounds/final/leaderboard", "ROUND_NOT_FOUND"],
        ["/editions/1999/boulders/Z-9", "BOULDER_NOT_FOUND"],
        ["/editions/1999/competitors/99", "COMPETITOR_NOT_FOUND"],
      ];
      for (const [path, code] of cases) {
        const response = await getJson(api, path);
        expect(response.status, path).toBe(404);
        expect(response.body.error.code, path).toBe(code);
      }
    });
  });
});

describe("OpenAPI description", () => {
  it("lists the public endpoints and their response schemas", async () => {
    const api = createApi();
    const response = await api.request("/api/v1/openapi.json");
    const body = await response.json();
    expect(body.openapi).toBe("3.1.0");
    expect(Object.keys(body.paths)).toContain("/editions/{year}/rounds/{kind}/leaderboard");
    expect(Object.keys(body.components.schemas)).toEqual(
      expect.arrayContaining(["RoundLeaderboard", "PublicClimber", "ApiError"]),
    );
    // The public climber shape must not grow personal fields by accident.
    expect(Object.keys(body.components.schemas.PublicClimber.properties).sort()).toEqual(
      ["bib", "category", "club", "firstName", "lastName"],
    );
  });
});
