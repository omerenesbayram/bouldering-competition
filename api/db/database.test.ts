// Tests for the rules the database itself enforces: constraints in api/db/schema.ts and the
// triggers in drizzle/0001_triggers.sql.
//
// These run against the real local database (DATABASE_URL in .env.local), so it must exist and
// be migrated (`npm run db:migrate`). Every test runs inside a transaction that is always rolled
// back at the end, so the tests leave no data behind. Without a DATABASE_URL they are skipped.

import { existsSync } from "node:fs";
import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";

if (!process.env.DATABASE_URL && existsSync(".env.local")) {
  process.loadEnvFile(".env.local");
}
const databaseUrl = process.env.DATABASE_URL;

// postgres() connects lazily, so creating it costs nothing when the tests are skipped.
const sql = postgres(databaseUrl ?? "postgres://unused", { max: 1, onnotice: () => {} });

afterAll(async () => {
  await sql.end();
});

type Tx = postgres.TransactionSql;

// Runs `body` in a transaction and then rolls everything back, whatever happens.
async function inRolledBackTransaction(body: (tx: Tx) => Promise<void>) {
  const rollback = new Error("rollback");
  try {
    await sql.begin(async (tx) => {
      await body(tx);
      throw rollback; // throwing makes postgres() roll the transaction back
    });
  } catch (error) {
    if (error !== rollback) {
      throw error;
    }
  }
}

// Expects `statement` to fail with an error whose message contains `expected`.
// It runs inside a savepoint: after an error, Postgres refuses every further statement in the
// transaction, unless we roll back to a savepoint first. postgres() does that for us.
async function expectFailure(tx: Tx, expected: string, statement: (sp: Tx) => Promise<unknown>) {
  await expect(tx.savepoint(statement)).rejects.toThrow(expected);
}

// Creates one small edition: an admin, Women and Men, an open round with one boulder, a semi
// with one boulder per category, and one woman and one man entered.
async function createEdition(tx: Tx) {
  const [admin] = await tx`
    insert into staff_user (username, password_hash, name, role)
    values ('test-admin', 'not-a-real-hash', 'Test Admin', 'admin') returning id`;

  const [edition] = await tx`
    insert into competition (year, name, created_by)
    values (1999, 'Test edition', ${admin.id}) returning id`;

  const [women] = await tx`
    insert into category (competition_id, code, gender, name_en, name_tr, sequence)
    values (${edition.id}, 'women', 'female', 'Women', 'Kadınlar', 1) returning id`;
  const [men] = await tx`
    insert into category (competition_id, code, gender, name_en, name_tr, sequence)
    values (${edition.id}, 'men', 'male', 'Men', 'Erkekler', 2) returning id`;

  const [openRound] = await tx`
    insert into round (competition_id, kind, sequence, advance_count, pot_points, flash_bonus_multiplier)
    values (${edition.id}, 'open', 1, 24, 1000, 1.2) returning id`;
  const [semiRound] = await tx`
    insert into round (competition_id, kind, sequence, advance_count)
    values (${edition.id}, 'semi', 2, 8) returning id`;

  const [openBoulder] = await tx`
    insert into route (round_id, label, sequence) values (${openRound.id}, 'O-1', 1) returning id`;
  const [womenSemiBoulder] = await tx`
    insert into route (round_id, category_id, label, sequence)
    values (${semiRound.id}, ${women.id}, 'W-S1', 1) returning id`;

  const [personWoman] = await tx`
    insert into person (first_name, last_name, gender, birth_date, email, phone)
    values ('Ayşe', 'Test', 'female', '1995-01-01', 'ayse@example.com', '555') returning id`;
  const [personMan] = await tx`
    insert into person (first_name, last_name, gender, birth_date, email, phone)
    values ('Ali', 'Test', 'male', '1995-01-01', 'ali@example.com', '555') returning id`;

  const [woman] = await tx`
    insert into competitor (competition_id, person_id, category_id, bib, city, experience, consent_at)
    values (${edition.id}, ${personWoman.id}, ${women.id}, 1, 'İzmir', 'y1_2', now()) returning id`;
  const [man] = await tx`
    insert into competitor (competition_id, person_id, category_id, bib, city, experience, consent_at)
    values (${edition.id}, ${personMan.id}, ${men.id}, 2, 'İzmir', 'y1_2', now()) returning id`;

  return {
    adminId: admin.id,
    editionId: edition.id,
    womenId: women.id,
    menId: men.id,
    openRoundId: openRound.id,
    semiRoundId: semiRound.id,
    openBoulderId: openBoulder.id,
    womenSemiBoulderId: womenSemiBoulder.id,
    personWomanId: personWoman.id,
    womanId: woman.id,
    manId: man.id,
  };
}

describe.skipIf(!databaseUrl)("database rules", () => {
  it("accepts a valid edition", async () => {
    await inRolledBackTransaction(async (tx) => {
      const ids = await createEdition(tx);
      expect(ids.editionId).toBeTruthy();
    });
  });

  it("refuses an open-round boulder with a category, and a semi boulder without one", async () => {
    await inRolledBackTransaction(async (tx) => {
      const ids = await createEdition(tx);
      await expectFailure(tx, "ROUTE_CATEGORY_NOT_ALLOWED", (sp) => sp`
        insert into route (round_id, category_id, label, sequence)
        values (${ids.openRoundId}, ${ids.womenId}, 'O-2', 2)`);
      await expectFailure(tx, "ROUTE_CATEGORY_REQUIRED", (sp) => sp`
        insert into route (round_id, label, sequence) values (${ids.semiRoundId}, 'X-S1', 1)`);
    });
  });

  it("refuses an open round without its scoring settings", async () => {
    await inRolledBackTransaction(async (tx) => {
      const ids = await createEdition(tx);
      await tx`delete from route where round_id = ${ids.openRoundId}`;
      await expectFailure(tx, "round_open_scoring_settings", (sp) => sp`
        update round set pot_points = null where id = ${ids.openRoundId}`);
    });
  });

  it("accepts open-round flash and top, and refuses other shapes", async () => {
    await inRolledBackTransaction(async (tx) => {
      const ids = await createEdition(tx);
      await tx`
        insert into ascent (competitor_id, route_id, top_attempt, entered_by)
        values (${ids.womanId}, ${ids.openBoulderId}, 2, ${ids.adminId})`;
      await expectFailure(tx, "ASCENT_INVALID_FOR_ROUND", (sp) => sp`
        insert into ascent (competitor_id, route_id, attempts, top_attempt, entered_by)
        values (${ids.manId}, ${ids.openBoulderId}, 3, 1, ${ids.adminId})`);
      await expectFailure(tx, "ASCENT_INVALID_FOR_ROUND", (sp) => sp`
        insert into ascent (competitor_id, route_id, top_attempt, entered_by)
        values (${ids.manId}, ${ids.openBoulderId}, 3, ${ids.adminId})`);
    });
  });

  it("in semi/final requires attempts, a zone with a top, and the right category", async () => {
    await inRolledBackTransaction(async (tx) => {
      const ids = await createEdition(tx);
      await tx`
        insert into ascent (competitor_id, route_id, attempts, zone_attempt, top_attempt, entered_by)
        values (${ids.womanId}, ${ids.womenSemiBoulderId}, 3, 1, 3, ${ids.adminId})`;
      await expectFailure(tx, "ASCENT_INVALID_FOR_ROUND", (sp) => sp`
        update ascent set zone_attempt = null where competitor_id = ${ids.womanId}`);
      await expectFailure(tx, "ASCENT_WRONG_CATEGORY", (sp) => sp`
        insert into ascent (competitor_id, route_id, attempts, entered_by)
        values (${ids.manId}, ${ids.womenSemiBoulderId}, 2, ${ids.adminId})`);
      await expectFailure(tx, "ascent_zone_before_top", (sp) => sp`
        update ascent set zone_attempt = 3, top_attempt = 2 where competitor_id = ${ids.womanId}`);
    });
  });

  it("refuses any change to the results of a finalized round", async () => {
    await inRolledBackTransaction(async (tx) => {
      const ids = await createEdition(tx);
      await tx`
        insert into ascent (competitor_id, route_id, top_attempt, entered_by)
        values (${ids.womanId}, ${ids.openBoulderId}, 1, ${ids.adminId})`;
      await tx`update round set status = 'finalized' where id = ${ids.openRoundId}`;

      await expectFailure(tx, "ROUND_FINALIZED", (sp) => sp`
        update ascent set top_attempt = 2 where competitor_id = ${ids.womanId}`);
      await expectFailure(tx, "ROUND_FINALIZED", (sp) => sp`
        delete from ascent where competitor_id = ${ids.womanId}`);
      await expectFailure(tx, "ROUND_FINALIZED", (sp) => sp`
        insert into ascent (competitor_id, route_id, top_attempt, entered_by)
        values (${ids.manId}, ${ids.openBoulderId}, 1, ${ids.adminId})`);
    });
  });

  it("allows one entry per person per edition, and unique bibs", async () => {
    await inRolledBackTransaction(async (tx) => {
      const ids = await createEdition(tx);
      await expectFailure(tx, "competitor_person_per_edition", (sp) => sp`
        insert into competitor (competition_id, person_id, category_id, bib, city, experience, consent_at)
        values (${ids.editionId}, ${ids.personWomanId}, ${ids.womenId}, 99, 'İzmir', 'lt1', now())`);
      await expectFailure(tx, "competitor_bib_per_edition", (sp) => sp`
        update competitor set bib = 1 where id = ${ids.manId}`);
    });
  });

  it("refuses a person email that is not lower-cased", async () => {
    await inRolledBackTransaction(async (tx) => {
      await expectFailure(tx, "person_email_normalised", (sp) => sp`
        insert into person (first_name, last_name, gender, birth_date, email, phone)
        values ('A', 'B', 'female', '2000-01-01', 'Mixed@Example.com', '555')`);
    });
  });

  it("refuses a competitor in a category of another edition", async () => {
    await inRolledBackTransaction(async (tx) => {
      const ids = await createEdition(tx);
      const [otherEdition] = await tx`
        insert into competition (year, name, created_by)
        values (1998, 'Other edition', ${ids.adminId}) returning id`;
      await expectFailure(tx, "competitor_category_same_edition", (sp) => sp`
        insert into competitor (competition_id, person_id, category_id, bib, city, experience, consent_at)
        values (${otherEdition.id}, ${ids.personWomanId}, ${ids.womenId}, 1, 'İzmir', 'lt1', now())`);
    });
  });

  it("writes who changed a result to the audit log", async () => {
    await inRolledBackTransaction(async (tx) => {
      const ids = await createEdition(tx);
      // This is what the API will do at the start of every staff request.
      await tx`select set_config('app.staff_user_id', ${ids.adminId}, true)`;
      const [row] = await tx`
        insert into ascent (competitor_id, route_id, top_attempt, entered_by)
        values (${ids.womanId}, ${ids.openBoulderId}, 1, ${ids.adminId}) returning id`;
      await tx`update ascent set top_attempt = 2 where id = ${row.id}`;

      const log = await tx`
        select staff_user_id, before, after from audit_log
        where table_name = 'ascent' and row_id = ${row.id} order by id`;
      expect(log).toHaveLength(2);
      expect(log[0].staff_user_id).toBe(ids.adminId);
      expect(log[0].before).toBeNull();
      expect(log[1].before.top_attempt).toBe(1);
      expect(log[1].after.top_attempt).toBe(2);
    });
  });
});
