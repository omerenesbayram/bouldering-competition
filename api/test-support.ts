// Shared helpers for the API tests that use the real local database.
//
// Each test runs inside a transaction that is rolled back at the end, and gets an API that uses
// that transaction as its database, so it sees the test data and nothing is left behind.
// Without a DATABASE_URL these tests are skipped.

import { existsSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { createApi } from "./app";
import { hashPassword } from "./auth/password";
import { getDb, type Database } from "./db/client";
import { category, competition, gymGrade, round, staffUser } from "./db/schema";
import type { Email } from "./email/send-email";

if (!process.env.DATABASE_URL && existsSync(".env.local")) {
  process.loadEnvFile(".env.local");
}
export const hasDatabase = Boolean(process.env.DATABASE_URL);

export type TestApi = ReturnType<typeof createApi>;

// Runs `body` with a test API in a rolled-back transaction. `outbox` collects the emails the API
// "sends".
export async function withTestApi(
  body: (tx: Database, api: TestApi, outbox: Email[]) => Promise<void>,
) {
  const rollback = new Error("rollback");
  const outbox: Email[] = [];
  try {
    await getDb().transaction(async (tx) => {
      const api = createApi({
        getDatabase: () => tx,
        sendEmail: async (email) => {
          outbox.push(email);
        },
        siteUrl: "http://test.local",
      });
      await body(tx, api, outbox);
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) {
      throw error;
    }
  }
}

// Sends a request with a JSON body (or none) and returns the status, headers and parsed body.
export async function call(
  api: TestApi,
  method: string,
  path: string,
  options: { body?: unknown; cookie?: string } = {},
) {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers["content-type"] = "application/json";
  }
  if (options.cookie !== undefined) {
    headers.cookie = options.cookie;
  }
  const response = await api.request(`/api/v1${path}`, {
    method,
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const text = await response.text();
  return {
    status: response.status,
    headers: response.headers,
    body: text === "" ? null : JSON.parse(text),
  };
}

const DAY = 24 * 60 * 60 * 1000;

// "YYYY-MM-DD" for a birthday that makes someone `years` old (plus a month) on `onDay`.
export function birthDateForAge(years: number, onDay: Date): string {
  const date = new Date(onDay);
  date.setUTCFullYear(date.getUTCFullYear() - years);
  date.setUTCMonth(date.getUTCMonth() - 1);
  return date.toISOString().slice(0, 10);
}

// A published edition, year 1998, whose registration is open right now. The open round starts
// in 60 days (ages are counted on that day). Gym grades: blue, red. Staff: an admin and a referee
// whose password is "test-password-1".
export async function createOpenEdition(tx: Database, options: { year?: number } = {}) {
  const year = options.year ?? 1998;
  const now = Date.now();
  const ids = {
    admin: randomUUID(),
    referee: randomUUID(),
    edition: randomUUID(),
    women: randomUUID(),
    men: randomUUID(),
    open: randomUUID(),
  };
  const openRoundStarts = new Date(now + 60 * DAY);

  const passwordHash = await hashPassword("test-password-1");
  await tx.insert(staffUser).values([
    { id: ids.admin, username: `admin-${year}`, passwordHash, name: "Test Admin", role: "admin" },
    { id: ids.referee, username: `referee-${year}`, passwordHash, name: "Test Referee", role: "referee" },
  ]);
  await tx.insert(competition).values({
    id: ids.edition,
    year,
    name: `Test ${year}`,
    status: "active",
    registrationOpensAt: new Date(now - DAY),
    registrationClosesAt: new Date(now + 30 * DAY),
    createdBy: ids.admin,
  });
  await tx.insert(category).values([
    { id: ids.women, competitionId: ids.edition, code: "women", gender: "female", nameEn: "Women", nameTr: "Kadınlar", sequence: 1 },
    { id: ids.men, competitionId: ids.edition, code: "men", gender: "male", nameEn: "Men", nameTr: "Erkekler", sequence: 2 },
  ]);
  await tx.insert(gymGrade).values([
    { competitionId: ids.edition, code: "blue", nameEn: "Blue", nameTr: "Mavi", colorHex: "#1e6fd9", sequence: 1 },
    { competitionId: ids.edition, code: "red", nameEn: "Red", nameTr: "Kırmızı", colorHex: "#d62828", sequence: 2 },
  ]);
  await tx.insert(round).values({
    id: ids.open,
    competitionId: ids.edition,
    kind: "open",
    sequence: 1,
    potPoints: 1000,
    flashBonusMultiplier: "1.20",
    startsAt: openRoundStarts,
    status: "upcoming",
  });
  return { ids, year, openRoundStarts };
}

// A filled-in sign-up form. Pass fields to change.
export function signupForm(changes: Record<string, unknown> = {}) {
  return {
    firstName: "Deniz",
    lastName: "Kaya",
    gender: "female",
    birthDate: "1995-03-10",
    phone: "+90 555 123 45 67",
    email: "deniz@example.com",
    city: "İzmir",
    club: "",
    experience: "y3_5",
    gradeScale: "font",
    gradeValue: "6B+",
    consent: true,
    locale: "en",
    ...changes,
  };
}

// The token in the link of an emailed confirmation.
export function tokenFromEmail(email: Email): string {
  const match = email.text.match(/token=([A-Za-z0-9_\-%]+)/);
  if (match === null) {
    throw new Error(`No link in email: ${email.text}`);
  }
  return decodeURIComponent(match[1]);
}
