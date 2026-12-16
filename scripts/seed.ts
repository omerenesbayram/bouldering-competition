// Fills the LOCAL database with a made-up 2027 edition, for development.
//
//   npm run db:seed            fails if the database already has data
//   npm run db:seed -- --reset empties every table first, then seeds
//
// What it creates:
//   - two staff logins, "admin" and "referee", both with the password SEED_STAFF_PASSWORD from
//     .env.local
//   - the 2027 edition (current, active) with Women and Men, the gym's colour grades
//   - open round (live, 35 shared boulders), semi-final and final (upcoming, 4 boulders per
//     category each)
//   - 150 sign-ups: most confirmed, some pending, a few rejected or withdrawn; some minors
//   - random open-round results (flash / top) for every confirmed climber
//
// The semi-final and final have boulders but no climbers yet: climbers get there when an admin
// finalizes the open round, which is API code that comes later (build plan, day 2 and day 6).
//
// All people, emails and phone numbers are made up; emails use example.com, a domain reserved
// for examples. The random numbers come from a fixed seed, so every run creates the same data.

import { existsSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { hashPassword } from "../api/auth/password";
import { closeDb, getDb } from "../api/db/client";
import {
  ascent,
  category,
  competition,
  competitor,
  gymGrade,
  person,
  round,
  roundEntry,
  route,
  staffUser,
} from "../api/db/schema";

// ---------------------------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------------------------

const YEAR = 2027;
const OPEN_BOULDERS = 35;
const BOULDERS_PER_CATEGORY = 4; // in the semi-final and in the final
const WOMEN = 60;
const MEN = 90;

// Opens in December 2026, so the sign-up form can be tried out locally now.
const REGISTRATION_OPENS = new Date("2026-12-01T09:00:00+03:00");
const REGISTRATION_CLOSES = new Date("2027-03-20T23:59:00+03:00");
const OPEN_ROUND_STARTS = new Date("2027-04-01T10:00:00+03:00");
const OPEN_ROUND_ENDS = new Date("2027-04-08T22:00:00+03:00");
const SEMI_STARTS = new Date("2027-04-10T11:00:00+03:00");
const SEMI_ENDS = new Date("2027-04-10T14:00:00+03:00");
const FINAL_STARTS = new Date("2027-04-10T18:00:00+03:00");
const FINAL_ENDS = new Date("2027-04-10T20:00:00+03:00");

// ---------------------------------------------------------------------------------------------
// Random numbers with a fixed seed ("mulberry32"). Math.random() would give different data on
// every run; this gives the same data every time, which makes bugs easier to reproduce.
// ---------------------------------------------------------------------------------------------

let randomState = 2027;

function random(): number {
  randomState = (randomState + 0x6d2b79f5) | 0;
  let t = randomState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function randomInt(min: number, max: number): number {
  return min + Math.floor(random() * (max - min + 1));
}

function pick<T>(items: readonly T[]): T {
  return items[Math.floor(random() * items.length)];
}

function randomDateBetween(start: Date, end: Date): Date {
  return new Date(start.getTime() + random() * (end.getTime() - start.getTime()));
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
}

// ---------------------------------------------------------------------------------------------
// Made-up names and other answers
// ---------------------------------------------------------------------------------------------

const WOMEN_NAMES = [
  "Ayşe", "Elif", "Zeynep", "Defne", "Ece", "Selin", "Deniz", "Melis", "İpek", "Nehir",
  "Ceren", "Duru", "Buse", "Derya", "Gizem", "Ilgın", "Lara", "Mina", "Naz", "Pelin",
];
const MEN_NAMES = [
  "Mehmet", "Ali", "Can", "Emre", "Burak", "Mert", "Kerem", "Onur", "Arda", "Baran",
  "Cem", "Deniz", "Efe", "Kaan", "Oğuz", "Serkan", "Tolga", "Umut", "Yiğit", "Barış",
];
const LAST_NAMES = [
  "Yılmaz", "Kaya", "Demir", "Şahin", "Çelik", "Yıldız", "Aydın", "Öztürk", "Arslan", "Doğan",
  "Kılıç", "Aslan", "Koç", "Kurt", "Özdemir", "Polat", "Erdem", "Güneş", "Aksoy", "Tekin",
];
const CITIES = ["İzmir", "İzmir", "İzmir", "İzmir", "Manisa", "Aydın", "İstanbul", "Ankara"];
const CLUBS = ["Kaya Kulübü", "Dikey Spor", "Ege Tırmanış", "Boulder Team", "Üniversite DAK"];
const HOLD_COLOURS = ["yellow", "blue", "red", "green", "purple", "black", "white", "orange"];

// Font grades from easiest to hardest. A climber's skill picks a grade near the matching spot.
const FONT_GRADES = [
  "5", "5+", "6A", "6A+", "6B", "6B+", "6C", "6C+", "7A", "7A+", "7B", "7B+", "7C",
] as const;

// The gym's colour grades (decision K), easiest first.
const GYM_GRADES = [
  { code: "blue", nameEn: "Blue", nameTr: "Mavi", colorHex: "#1e6fd9" },
  { code: "gray", nameEn: "Gray", nameTr: "Gri", colorHex: "#8a8f98" },
  { code: "orange", nameEn: "Orange", nameTr: "Turuncu", colorHex: "#f28c28" },
  { code: "pink", nameEn: "Pink", nameTr: "Pembe", colorHex: "#e75480" },
  { code: "red", nameEn: "Red", nameTr: "Kırmızı", colorHex: "#d62828" },
] as const;

const EXPERIENCE = ["lt1", "y1_2", "y3_5", "y6_10", "gt10"] as const;

// Turns a name into a plain-ASCII email part: "Ayşe Öztürk" -> "ayse.ozturk".
function emailPart(text: string): string {
  const replacements: Record<string, string> = {
    ç: "c", ğ: "g", ı: "i", İ: "i", ö: "o", ş: "s", ü: "u",
    Ç: "c", Ğ: "g", Ö: "o", Ş: "s", Ü: "u",
  };
  let result = "";
  for (const letter of text) {
    result += replacements[letter] ?? letter;
  }
  return result.toLowerCase();
}

// Writes a date as "YYYY-MM-DD", the format a Postgres "date" column takes.
function dateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------------------------------
// Safety checks
// ---------------------------------------------------------------------------------------------

function loadSettings() {
  if (existsSync(".env.local")) {
    process.loadEnvFile(".env.local");
  }

  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is not set. Copy .env.example to .env.local and fill it in.");
  }

  // Only ever seed a database on this machine: --reset deletes everything.
  const host = new URL(databaseUrl).hostname;
  if (host !== "localhost" && host !== "127.0.0.1" && host !== "[::1]") {
    throw new Error(`Refusing to seed a database that is not local (host: ${host}).`);
  }

  const staffPassword = process.env.SEED_STAFF_PASSWORD;
  if (!staffPassword || staffPassword.length < 12) {
    throw new Error("Set SEED_STAFF_PASSWORD (at least 12 characters) in .env.local.");
  }

  return { staffPassword, reset: process.argv.includes("--reset") };
}

// ---------------------------------------------------------------------------------------------
// The seed
// ---------------------------------------------------------------------------------------------

async function main() {
  const settings = loadSettings();
  const db = getDb();

  // Hash outside the transaction: it is slow on purpose (see api/auth/password.ts).
  const passwordHash = await hashPassword(settings.staffPassword);

  await db.transaction(async (tx) => {
    if (settings.reset) {
      // TRUNCATE empties the tables in one go. CASCADE follows the foreign keys, so the order
      // does not matter; RESTART IDENTITY starts audit_log numbering from 1 again.
      await tx.execute(sql`
        truncate table audit_log, final_result, round_result, ascent, round_entry, route, round,
          competitor, signup_request, person, gym_grade, category, competition, session, staff_user
        restart identity cascade`);
    } else {
      const existing = await tx.select({ id: competition.id }).from(competition).limit(1);
      if (existing.length > 0) {
        throw new Error("The database already has data. Run `npm run db:seed -- --reset`.");
      }
    }

    // --- Staff -------------------------------------------------------------------------------
    const adminId = randomUUID();
    const refereeId = randomUUID();
    await tx.insert(staffUser).values([
      { id: adminId, username: "admin", passwordHash, name: "Admin", role: "admin" },
      { id: refereeId, username: "referee", passwordHash, name: "Referee", role: "referee" },
    ]);

    // From here on, the audit log records the admin as the one making the changes.
    await tx.execute(sql`select set_config('app.staff_user_id', ${adminId}, true)`);

    // --- Edition, categories, grades ----------------------------------------------------------
    const editionId = randomUUID();
    await tx.insert(competition).values({
      id: editionId,
      year: YEAR,
      name: `Bouldering Competition ${YEAR}`,
      registrationOpensAt: REGISTRATION_OPENS,
      registrationClosesAt: REGISTRATION_CLOSES,
      isCurrent: true,
      status: "active",
      createdBy: adminId,
      createdAt: addDays(REGISTRATION_OPENS, -20),
    });

    const womenId = randomUUID();
    const menId = randomUUID();
    await tx.insert(category).values([
      { id: womenId, competitionId: editionId, code: "women", gender: "female", nameEn: "Women", nameTr: "Kadınlar", sequence: 1 },
      { id: menId, competitionId: editionId, code: "men", gender: "male", nameEn: "Men", nameTr: "Erkekler", sequence: 2 },
    ]);

    await tx.insert(gymGrade).values(
      GYM_GRADES.map((grade, index) => ({
        competitionId: editionId,
        code: grade.code,
        nameEn: grade.nameEn,
        nameTr: grade.nameTr,
        colorHex: grade.colorHex,
        sequence: index + 1,
      })),
    );

    // --- Rounds and boulders ------------------------------------------------------------------
    const openRoundId = randomUUID();
    const semiRoundId = randomUUID();
    const finalRoundId = randomUUID();
    await tx.insert(round).values([
      {
        id: openRoundId, competitionId: editionId, kind: "open", sequence: 1, advanceCount: 24,
        potPoints: 1000, flashBonusMultiplier: "1.20",
        startsAt: OPEN_ROUND_STARTS, endsAt: OPEN_ROUND_ENDS, status: "live",
      },
      {
        id: semiRoundId, competitionId: editionId, kind: "semi", sequence: 2, advanceCount: 8,
        startsAt: SEMI_STARTS, endsAt: SEMI_ENDS, status: "upcoming",
      },
      {
        id: finalRoundId, competitionId: editionId, kind: "final", sequence: 3,
        startsAt: FINAL_STARTS, endsAt: FINAL_ENDS, status: "upcoming",
      },
    ]);

    // Open-round boulders get harder with their number; `difficulty` (0 = easy, 1 = hard) is
    // only used below to make the random results look realistic. It is not stored.
    const openBoulders: { id: string; difficulty: number }[] = [];
    for (let number = 1; number <= OPEN_BOULDERS; number++) {
      const id = randomUUID();
      const difficulty = (number - 1) / (OPEN_BOULDERS - 1) + (random() - 0.5) * 0.15;
      openBoulders.push({ id, difficulty });
      await tx.insert(route).values({
        id, roundId: openRoundId, label: `O-${number}`, color: pick(HOLD_COLOURS), sequence: number,
      });
    }

    const semiAndFinalBoulders = [];
    for (const [roundId, letter] of [[semiRoundId, "S"], [finalRoundId, "F"]] as const) {
      for (const [categoryId, prefix] of [[womenId, "W"], [menId, "M"]] as const) {
        for (let number = 1; number <= BOULDERS_PER_CATEGORY; number++) {
          semiAndFinalBoulders.push({
            roundId,
            categoryId,
            label: `${prefix}-${letter}${number}`,
            color: pick(HOLD_COLOURS),
            sequence: number,
          });
        }
      }
    }
    await tx.insert(route).values(semiAndFinalBoulders);

    // --- People and sign-ups ------------------------------------------------------------------
    // Build everyone first, then shuffle, so bib numbers (given in sign-up order) mix women
    // and men.
    type Climber = {
      gender: "female" | "male";
      skill: number; // 0 = beginner, 1 = very strong; used only to make results realistic
    };
    const climbers: Climber[] = [];
    for (let i = 0; i < WOMEN; i++) {
      climbers.push({ gender: "female", skill: 0 });
    }
    for (let i = 0; i < MEN; i++) {
      climbers.push({ gender: "male", skill: 0 });
    }
    for (const climber of climbers) {
      // The average of three random numbers: most climbers are in the middle, few at the ends.
      climber.skill = (random() + random() + random()) / 3;
    }
    // Shuffle (Fisher-Yates).
    for (let i = climbers.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [climbers[i], climbers[j]] = [climbers[j], climbers[i]];
    }

    const people = [];
    const entries = [];
    const confirmed: { competitorId: string; skill: number }[] = [];
    const usedEmails = new Set<string>();

    for (let index = 0; index < climbers.length; index++) {
      const climber = climbers[index];
      const bib = index + 1;
      const firstName = pick(climber.gender === "female" ? WOMEN_NAMES : MEN_NAMES);
      const lastName = pick(LAST_NAMES);

      // Make the email unique by adding a number when the name is taken.
      let email = `${emailPart(firstName)}.${emailPart(lastName)}@example.com`;
      let suffix = 2;
      while (usedEmails.has(email)) {
        email = `${emailPart(firstName)}.${emailPart(lastName)}${suffix}@example.com`;
        suffix++;
      }
      usedEmails.add(email);

      // About one in eight is a minor (13-17 on the first day of the open round, open question O).
      const isMinor = random() < 0.12;
      const age = isMinor ? randomInt(13, 17) : randomInt(18, 52);
      const birthDate = addDays(OPEN_ROUND_STARTS, -(age * 365.25 + randomInt(1, 360)));

      const signedUpAt = randomDateBetween(REGISTRATION_OPENS, REGISTRATION_CLOSES);
      // Every tenth sign-up was entered by staff at the desk, so no email was confirmed.
      const atTheDesk = bib % 10 === 0;

      const personId = randomUUID();
      people.push({
        id: personId,
        firstName,
        lastName,
        gender: climber.gender,
        birthDate: dateOnly(birthDate),
        email,
        emailVerifiedAt: atTheDesk ? null : signedUpAt,
        phone: `+90 5${randomInt(30, 59)} ${randomInt(100, 999)} ${randomInt(10, 99)} ${randomInt(10, 99)}`,
        createdAt: signedUpAt,
      });

      // Status: most confirmed, some still pending, a few rejected or withdrawn.
      const roll = random();
      let status: "pending" | "confirmed" | "rejected" | "withdrawn" = "confirmed";
      if (roll > 0.97) {
        status = "withdrawn";
      } else if (roll > 0.95) {
        status = "rejected";
      } else if (roll > 0.88) {
        status = "pending";
      }
      const isConfirmed = status === "confirmed";
      const confirmedAt = addDays(signedUpAt, randomInt(1, 10));

      // Grade answer: some don't say; the rest pick Font or a gym colour near their skill.
      const gradeRoll = random();
      let gradeScale: "font" | "gym" | null = null;
      let gradeValue: string | null = null;
      if (gradeRoll < 0.45) {
        gradeScale = "font";
        gradeValue = FONT_GRADES[Math.min(FONT_GRADES.length - 1, Math.floor(climber.skill * FONT_GRADES.length))];
      } else if (gradeRoll < 0.85) {
        gradeScale = "gym";
        gradeValue = GYM_GRADES[Math.min(GYM_GRADES.length - 1, Math.floor(climber.skill * GYM_GRADES.length))].code;
      }

      const competitorId = randomUUID();
      entries.push({
        id: competitorId,
        competitionId: editionId,
        personId,
        categoryId: climber.gender === "female" ? womenId : menId,
        bib,
        club: random() < 0.4 ? pick(CLUBS) : null,
        city: pick(CITIES),
        experience: EXPERIENCE[Math.min(EXPERIENCE.length - 1, Math.floor(climber.skill * EXPERIENCE.length))],
        gradeScale,
        gradeValue,
        consentAt: signedUpAt,
        status,
        // A confirmed minor's parent has signed the paper form at the desk.
        parentalConsentAt: isMinor && isConfirmed ? confirmedAt : null,
        confirmedAt: isConfirmed ? confirmedAt : null,
        confirmedBy: isConfirmed ? adminId : null,
        registeredBy: atTheDesk ? refereeId : null,
        createdAt: signedUpAt,
      });

      if (isConfirmed) {
        confirmed.push({ competitorId, skill: climber.skill });
      }
    }

    await tx.insert(person).values(people);
    await tx.insert(competitor).values(entries);

    // Every confirmed competitor is in the open round.
    await tx.insert(roundEntry).values(
      confirmed.map((entry) => ({ roundId: openRoundId, competitorId: entry.competitorId })),
    );

    // --- Open-round results ------------------------------------------------------------------
    // The chance to top a boulder falls as the boulder gets harder than the climber is strong.
    // A flash is likelier on boulders that are easy for the climber.
    // Open-round encoding: flash = top_attempt 1, other top = top_attempt 2, no top = no row.
    const results = [];
    for (const entry of confirmed) {
      for (const boulder of openBoulders) {
        const chanceToTop = 1 / (1 + Math.exp(-(entry.skill - boulder.difficulty + 0.15) * 9));
        if (random() < chanceToTop) {
          const isFlash = random() < chanceToTop * 0.55;
          results.push({
            competitorId: entry.competitorId,
            routeId: boulder.id,
            topAttempt: isFlash ? 1 : 2,
            enteredBy: refereeId,
          });
        }
      }
    }
    await tx.insert(ascent).values(results);

    const minors = entries.filter((entry) => entry.parentalConsentAt !== null).length;
    console.log(`Seeded the ${YEAR} edition:`);
    console.log(`  staff logins: admin, referee (password: SEED_STAFF_PASSWORD in .env.local)`);
    console.log(`  ${people.length} sign-ups, ${confirmed.length} confirmed (${minors} confirmed minors)`);
    console.log(`  ${OPEN_BOULDERS} open boulders, ${semiAndFinalBoulders.length} semi/final boulders`);
    console.log(`  ${results.length} open-round results`);
  });
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });
