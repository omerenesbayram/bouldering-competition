// Tests for staff login and the staff competitor endpoints, against the local database.

import { and, eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { closeDb, type Database } from "../db/client";
import { auditLog, competitor, roundEntry, staffUser } from "../db/schema";
import {
  birthDateForAge,
  call,
  createOpenEdition,
  hasDatabase,
  signupForm,
  withTestApi,
  type TestApi,
} from "../test-support";

afterAll(async () => {
  await closeDb();
});

// Logs in and returns the cookie to send with later requests ("staff_session=...").
async function logIn(api: TestApi, username: string): Promise<string> {
  const response = await call(api, "POST", "/auth/login", {
    body: { username, password: "test-password-1" },
  });
  expect(response.status).toBe(200);
  const setCookie = response.headers.get("set-cookie") ?? "";
  expect(setCookie).toContain("HttpOnly");
  return setCookie.split(";")[0];
}

// A desk registration (staff form = the sign-up form without locale / honeypot).
function deskForm(changes: Record<string, unknown> = {}) {
  const { locale, ...form } = signupForm(changes);
  void locale;
  return form;
}

async function auditStaffIds(tx: Database, competitorId: string) {
  const rows = await tx
    .select({ staffUserId: auditLog.staffUserId })
    .from(auditLog)
    .where(and(eq(auditLog.tableName, "competitor"), eq(auditLog.rowId, competitorId)));
  return rows.map((row) => row.staffUserId);
}

describe.skipIf(!hasDatabase)("staff login", () => {
  it("logs in, tells who is logged in, and logs out", async () => {
    await withTestApi(async (tx, api) => {
      const { year } = await createOpenEdition(tx);
      const cookie = await logIn(api, `Referee-${year}`); // usernames are not case-sensitive

      const me = await call(api, "GET", "/auth/me", { cookie });
      expect(me.status).toBe(200);
      expect(me.body.user).toEqual({ username: `referee-${year}`, name: "Test Referee", role: "referee" });

      const out = await call(api, "POST", "/auth/logout", { cookie });
      expect(out.status).toBe(204);
      expect((await call(api, "GET", "/auth/me", { cookie })).status).toBe(401);
    });
  });

  it("gives one answer for a wrong password, an unknown user and a deactivated one", async () => {
    await withTestApi(async (tx, api) => {
      const { year, ids } = await createOpenEdition(tx);
      const wrong = await call(api, "POST", "/auth/login", { body: { username: `admin-${year}`, password: "nope" } });
      const unknown = await call(api, "POST", "/auth/login", { body: { username: "nobody", password: "test-password-1" } });
      await tx.update(staffUser).set({ active: false }).where(eq(staffUser.id, ids.referee));
      const inactive = await call(api, "POST", "/auth/login", {
        body: { username: `referee-${year}`, password: "test-password-1" },
      });
      for (const response of [wrong, unknown, inactive]) {
        expect(response.status).toBe(401);
        expect(response.body.error.code).toBe("LOGIN_FAILED");
      }
    });
  });

  it("ends a deactivated staff member's open sessions", async () => {
    await withTestApi(async (tx, api) => {
      const { year, ids } = await createOpenEdition(tx);
      const cookie = await logIn(api, `referee-${year}`);
      await tx.update(staffUser).set({ active: false }).where(eq(staffUser.id, ids.referee));
      expect((await call(api, "GET", `/editions/${year}/staff/competitors`, { cookie })).status).toBe(401);
    });
  });
});

describe.skipIf(!hasDatabase)("staff competitors", () => {
  it("needs a login, and shows personal data to staff only", async () => {
    await withTestApi(async (tx, api) => {
      const { year } = await createOpenEdition(tx);
      const anonymous = await call(api, "GET", `/editions/${year}/staff/competitors`);
      expect(anonymous.status).toBe(401);
      expect(anonymous.body.error.code).toBe("UNAUTHENTICATED");

      const cookie = await logIn(api, `referee-${year}`);
      await call(api, "POST", `/editions/${year}/staff/competitors`, { cookie, body: deskForm() });
      const list = await call(api, "GET", `/editions/${year}/staff/competitors`, { cookie });
      expect(list.status).toBe(200);
      expect(list.headers.get("cache-control")).toBe("no-store");
      expect(list.body.competitors[0]).toMatchObject({
        bib: 1,
        status: "pending",
        email: "deniz@example.com",
        phone: "+90 555 123 45 67",
        city: "İzmir",
        registeredBy: "Test Referee",
        emailVerified: false,
      });
    });
  });

  it("registers at the desk, and the audit log says who did it", async () => {
    await withTestApi(async (tx, api) => {
      const { year, ids } = await createOpenEdition(tx);
      const cookie = await logIn(api, `referee-${year}`);
      const created = await call(api, "POST", `/editions/${year}/staff/competitors`, { cookie, body: deskForm() });
      expect(created.status).toBe(201);

      const again = await call(api, "POST", `/editions/${year}/staff/competitors`, { cookie, body: deskForm() });
      expect(again.status).toBe(409);
      expect(again.body.error.code).toBe("ALREADY_REGISTERED");

      const row = (await tx.select().from(competitor).where(eq(competitor.competitionId, ids.edition)))[0];
      expect(await auditStaffIds(tx, row.id)).toEqual([ids.referee]);
    });
  });

  it("confirms an adult and enters them into the open round", async () => {
    await withTestApi(async (tx, api) => {
      const { year, ids } = await createOpenEdition(tx);
      const cookie = await logIn(api, `admin-${year}`);
      await call(api, "POST", `/editions/${year}/staff/competitors`, { cookie, body: deskForm() });

      const confirmed = await call(api, "PATCH", `/editions/${year}/staff/competitors/1`, {
        cookie,
        body: { status: "confirmed" },
      });
      expect(confirmed.status).toBe(200);
      expect(confirmed.body.competitor).toMatchObject({ status: "confirmed", confirmedBy: "Test Admin" });

      const row = (await tx.select().from(competitor).where(eq(competitor.competitionId, ids.edition)))[0];
      const entries = await tx.select().from(roundEntry).where(eq(roundEntry.competitorId, row.id));
      expect(entries.map((entry) => entry.roundId)).toEqual([ids.open]);

      // Now on the public list.
      const publicList = await call(api, "GET", `/editions/${year}/competitors`);
      expect(publicList.body.categories[0].climbers).toHaveLength(1);
    });
  });

  it("confirms a minor only after parental consent is recorded", async () => {
    await withTestApi(async (tx, api) => {
      const { year, openRoundStarts } = await createOpenEdition(tx);
      const cookie = await logIn(api, `referee-${year}`);
      await call(api, "POST", `/editions/${year}/staff/competitors`, {
        cookie,
        body: deskForm({ birthDate: birthDateForAge(15, openRoundStarts) }),
      });
      const path = `/editions/${year}/staff/competitors/1`;

      const refused = await call(api, "PATCH", path, { cookie, body: { status: "confirmed" } });
      expect(refused.status).toBe(409);
      expect(refused.body.error.code).toBe("PARENTAL_CONSENT_REQUIRED");

      const ok = await call(api, "PATCH", path, { cookie, body: { parentalConsent: true, status: "confirmed" } });
      expect(ok.status).toBe(200);
      expect(ok.body.competitor.minor).toBe(true);
      expect(ok.body.competitor.parentalConsentAt).not.toBeNull();

      // Taking the consent back from a confirmed minor is refused.
      const undo = await call(api, "PATCH", path, { cookie, body: { parentalConsent: false } });
      expect(undo.body.error.code).toBe("PARENTAL_CONSENT_REQUIRED");
    });
  });

  it("applies a returning climber's changed details only when staff say so", async () => {
    await withTestApi(async (tx, api) => {
      const { year, ids } = await createOpenEdition(tx);
      const cookie = await logIn(api, `admin-${year}`);
      await call(api, "POST", `/editions/${year}/staff/competitors`, { cookie, body: deskForm() });
      await tx
        .update(competitor)
        .set({ personChanges: { lastName: "Yılmaz" } })
        .where(eq(competitor.competitionId, ids.edition));

      const applied = await call(api, "PATCH", `/editions/${year}/staff/competitors/1`, {
        cookie,
        body: { personChanges: "apply" },
      });
      expect(applied.body.competitor).toMatchObject({ lastName: "Yılmaz", personChanges: null });
    });
  });

  it("filters by status and finds Turkish names typed without Turkish letters", async () => {
    await withTestApi(async (tx, api) => {
      const { year } = await createOpenEdition(tx);
      const cookie = await logIn(api, `admin-${year}`);
      await call(api, "POST", `/editions/${year}/staff/competitors`, { cookie, body: deskForm({ firstName: "Ayşe", email: "a@example.com" }) });
      await call(api, "POST", `/editions/${year}/staff/competitors`, { cookie, body: deskForm({ firstName: "Işıl", email: "b@example.com" }) });
      await call(api, "PATCH", `/editions/${year}/staff/competitors/2`, { cookie, body: { status: "confirmed" } });

      const ayse = await call(api, "GET", `/editions/${year}/staff/competitors?search=ayse`, { cookie });
      expect(ayse.body.competitors.map((entry: { bib: number }) => entry.bib)).toEqual([1]);
      const isil = await call(api, "GET", `/editions/${year}/staff/competitors?search=ISIL`, { cookie });
      expect(isil.body.competitors.map((entry: { bib: number }) => entry.bib)).toEqual([2]);

      const pending = await call(api, "GET", `/editions/${year}/staff/competitors?status=pending`, { cookie });
      expect(pending.body.competitors.map((entry: { bib: number }) => entry.bib)).toEqual([1]);
      expect(pending.body.counts).toEqual({ pending: 1, confirmed: 1, rejected: 0, withdrawn: 0 });
    });
  });

  it("counts grades per category for the route setters", async () => {
    await withTestApi(async (tx, api) => {
      const { year } = await createOpenEdition(tx);
      const cookie = await logIn(api, `referee-${year}`);
      const forms = [
        deskForm({ email: "1@example.com", gradeScale: "font", gradeValue: "6B+" }),
        deskForm({ email: "2@example.com", gradeScale: "gym", gradeValue: "red" }),
        deskForm({ email: "3@example.com", gradeScale: null, gradeValue: null }),
        deskForm({ email: "4@example.com", gender: "male", gradeScale: "font", gradeValue: "7A" }),
      ];
      for (const form of forms) {
        expect((await call(api, "POST", `/editions/${year}/staff/competitors`, { cookie, body: form })).status).toBe(201);
      }

      const { body } = await call(api, "GET", `/editions/${year}/staff/grade-overview`, { cookie });
      const women = body.categories.find((entry: { code: string }) => entry.code === "women");
      expect(women.climbers).toBe(3);
      expect(women.font.find((entry: { grade: string }) => entry.grade === "6B+").count).toBe(1);
      expect(women.gym.find((entry: { code: string }) => entry.code === "red").count).toBe(1);
      expect(women.unknown).toBe(1);
      const men = body.categories.find((entry: { code: string }) => entry.code === "men");
      expect(men.climbers).toBe(1);
    });
  });
});
