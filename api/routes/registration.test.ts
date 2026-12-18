// Tests for the public sign-up: the form, the emailed link, and confirming it (decisions 30-34).
// They run against the local database, each in a transaction that is rolled back.

import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { closeDb, type Database } from "../db/client";
import { competition, competitor, person, signupRequest } from "../db/schema";
import { deleteOldSignupRequests } from "../registration/competitors";
import {
  birthDateForAge,
  call,
  createOpenEdition,
  hasDatabase,
  signupForm,
  tokenFromEmail,
  withTestApi,
  type TestApi,
} from "../test-support";

afterAll(async () => {
  await closeDb();
});

// Signs up and clicks the link. Returns the verify answer.
async function signUpAndVerify(api: TestApi, outbox: { text: string }[], year: number, form = signupForm()) {
  const sent = await call(api, "POST", `/editions/${year}/registrations`, { body: form });
  expect(sent.status).toBe(202);
  const token = tokenFromEmail(outbox[outbox.length - 1] as never);
  return call(api, "POST", `/editions/${year}/registrations/verify`, { body: { token } });
}

async function entriesFor(tx: Database, email: string) {
  return tx
    .select({ bib: competitor.bib, editionId: competitor.competitionId, personChanges: competitor.personChanges, status: competitor.status })
    .from(competitor)
    .innerJoin(person, eq(person.id, competitor.personId))
    .where(eq(person.email, email));
}

describe.skipIf(!hasDatabase)("sign-up", () => {
  it("describes the form and says it is open", async () => {
    await withTestApi(async (tx, api) => {
      const { year } = await createOpenEdition(tx);
      const { status, body } = await call(api, "GET", `/editions/${year}/registration`);
      expect(status).toBe(200);
      expect(body.open).toBe(true);
      expect(body.minimumAge).toBe(13);
      expect(body.gymGrades.map((grade: { code: string }) => grade.code)).toEqual(["blue", "red"]);
      expect(body.fontGrades[0]).toBe("5");

      const edition = await call(api, "GET", `/editions/${year}`);
      expect(edition.body.registrationOpen).toBe(true);
    });
  });

  it("registers nothing until the emailed link is confirmed", async () => {
    await withTestApi(async (tx, api, outbox) => {
      const { year } = await createOpenEdition(tx);
      const sent = await call(api, "POST", `/editions/${year}/registrations`, {
        body: signupForm({ email: "  Deniz@Example.COM " }),
      });
      expect(sent.status).toBe(202);
      expect(sent.body).toEqual({ status: "check_email" });
      expect(sent.headers.get("cache-control")).toBe("no-store");

      // One email, to the normalised address, with a link to the verify page.
      expect(outbox).toHaveLength(1);
      expect(outbox[0].to).toBe("deniz@example.com");
      expect(outbox[0].text).toContain(`http://test.local/en/${year}/register/verify?token=`);

      // No person and no competitor yet; only the request, with a hashed token.
      expect(await entriesFor(tx, "deniz@example.com")).toHaveLength(0);
      const requests = await tx.select().from(signupRequest).where(eq(signupRequest.email, "deniz@example.com"));
      expect(requests).toHaveLength(1);
      expect(requests[0].tokenHash).not.toBe(tokenFromEmail(outbox[0]));

      // Confirming creates the pending competitor with the first bib.
      const verified = await call(api, "POST", `/editions/${year}/registrations/verify`, {
        body: { token: tokenFromEmail(outbox[0]) },
      });
      expect(verified.status).toBe(200);
      expect(verified.body).toEqual({ year, bib: 1, category: "women", minor: false });

      const entries = await entriesFor(tx, "deniz@example.com");
      expect(entries).toHaveLength(1);
      expect(entries[0].status).toBe("pending");
      const people = await tx.select().from(person).where(eq(person.email, "deniz@example.com"));
      expect(people[0].emailVerifiedAt).not.toBeNull();
    });
  });

  it("refuses a link that was already used", async () => {
    await withTestApi(async (tx, api, outbox) => {
      const { year } = await createOpenEdition(tx);
      const first = await signUpAndVerify(api, outbox, year);
      expect(first.status).toBe(200);
      const again = await call(api, "POST", `/editions/${year}/registrations/verify`, {
        body: { token: tokenFromEmail(outbox[0]) },
      });
      expect(again.status).toBe(400);
      expect(again.body.error.code).toBe("TOKEN_USED");
    });
  });

  it("refuses an expired link and an unknown one", async () => {
    await withTestApi(async (tx, api, outbox) => {
      const { year } = await createOpenEdition(tx);
      await call(api, "POST", `/editions/${year}/registrations`, { body: signupForm() });
      await tx
        .update(signupRequest)
        .set({ expiresAt: new Date(Date.now() - 1000) })
        .where(eq(signupRequest.email, "deniz@example.com"));

      const expired = await call(api, "POST", `/editions/${year}/registrations/verify`, {
        body: { token: tokenFromEmail(outbox[0]) },
      });
      expect(expired.status).toBe(400);
      expect(expired.body.error.code).toBe("TOKEN_EXPIRED");

      const unknown = await call(api, "POST", `/editions/${year}/registrations/verify`, {
        body: { token: "made-up" },
      });
      expect(unknown.body.error.code).toBe("TOKEN_INVALID");
      expect(await entriesFor(tx, "deniz@example.com")).toHaveLength(0);
    });
  });

  it("gives a returning email a new competitor on the same person", async () => {
    await withTestApi(async (tx, api, outbox) => {
      const last = await createOpenEdition(tx, { year: 1997 });
      const now = await createOpenEdition(tx, { year: 1998 });
      expect((await signUpAndVerify(api, outbox, last.year)).status).toBe(200);

      // Next year: new phone (applied), different last name (kept for staff, not applied).
      const next = await signUpAndVerify(
        api,
        outbox,
        now.year,
        signupForm({ phone: "+90 555 999 99 99", lastName: "Kaya-Yılmaz" }),
      );
      expect(next.status).toBe(200);

      const people = await tx.select().from(person).where(eq(person.email, "deniz@example.com"));
      expect(people).toHaveLength(1);
      expect(people[0].phone).toBe("+90 555 999 99 99");
      expect(people[0].lastName).toBe("Kaya");

      const entries = await entriesFor(tx, "deniz@example.com");
      expect(entries).toHaveLength(2);
      const thisYear = entries.find((entry) => entry.editionId === now.ids.edition)!;
      expect(thisYear.personChanges).toEqual({ lastName: "Kaya-Yılmaz" });
    });
  });

  it("refuses a second sign-up for the same edition, without revealing it on the form", async () => {
    await withTestApi(async (tx, api, outbox) => {
      const { year, ids } = await createOpenEdition(tx);
      expect((await signUpAndVerify(api, outbox, year)).status).toBe(200);

      // The form answers the same, but the email says "already registered" and has no link.
      const again = await call(api, "POST", `/editions/${year}/registrations`, { body: signupForm() });
      expect(again.status).toBe(202);
      expect(again.body).toEqual({ status: "check_email" });
      const last = outbox[outbox.length - 1];
      expect(last.subject).toContain("already registered");
      expect(last.text).toContain("bib number is 1");
      expect(last.text).not.toContain("token=");

      // Two links sent before either was clicked: the second one is refused.
      const other = signupForm({ email: "twice@example.com" });
      await call(api, "POST", `/editions/${year}/registrations`, { body: other });
      const firstToken = tokenFromEmail(outbox[outbox.length - 1]);
      await call(api, "POST", `/editions/${year}/registrations`, { body: other });
      const secondToken = tokenFromEmail(outbox[outbox.length - 1]);
      expect((await call(api, "POST", `/editions/${year}/registrations/verify`, { body: { token: firstToken } })).status).toBe(200);
      const refused = await call(api, "POST", `/editions/${year}/registrations/verify`, { body: { token: secondToken } });
      expect(refused.status).toBe(409);
      expect(refused.body.error.code).toBe("ALREADY_REGISTERED");

      const entries = await tx.select().from(competitor).where(eq(competitor.competitionId, ids.edition));
      expect(entries.map((entry) => entry.bib).sort()).toEqual([1, 2]);
    });
  });

  it("checks age, consent and grade, and says which fields are wrong", async () => {
    await withTestApi(async (tx, api) => {
      const { year, openRoundStarts } = await createOpenEdition(tx);
      const path = `/editions/${year}/registrations`;

      const young = await call(api, "POST", path, { body: signupForm({ birthDate: birthDateForAge(12, openRoundStarts) }) });
      expect(young.status).toBe(400);
      expect(young.body.error.code).toBe("AGE_TOO_YOUNG");

      const noConsent = await call(api, "POST", path, { body: signupForm({ consent: false, email: "not-an-email" }) });
      expect(noConsent.status).toBe(400);
      expect(noConsent.body.error.code).toBe("VALIDATION_ERROR");
      expect(noConsent.body.error.fields.sort()).toEqual(["consent", "email"]);

      const badGrade = await call(api, "POST", path, { body: signupForm({ gradeScale: "gym", gradeValue: "purple" }) });
      expect(badGrade.body.error.fields).toEqual(["gradeValue"]);
    });
  });

  it("marks minors, so the page can tell them to bring a parent", async () => {
    await withTestApi(async (tx, api, outbox) => {
      const { year, openRoundStarts } = await createOpenEdition(tx);
      const verified = await signUpAndVerify(
        api,
        outbox,
        year,
        signupForm({ birthDate: birthDateForAge(15, openRoundStarts), gender: "male", locale: "tr" }),
      );
      expect(verified.body).toMatchObject({ category: "men", minor: true });
      // The form was filled in Turkish, so the email was too.
      expect(outbox[0].subject).toContain("kaydını onayla");
    });
  });

  it("does nothing for a bot that fills the hidden field, but answers the same", async () => {
    await withTestApi(async (tx, api, outbox) => {
      const { year, ids } = await createOpenEdition(tx);
      const bot = await call(api, "POST", `/editions/${year}/registrations`, {
        body: signupForm({ website: "http://spam.example" }),
      });
      expect(bot.status).toBe(202);
      expect(outbox).toHaveLength(0);
      expect(await tx.select().from(signupRequest).where(eq(signupRequest.competitionId, ids.edition))).toHaveLength(0);
    });
  });

  it("refuses sign-ups outside the registration window", async () => {
    await withTestApi(async (tx, api) => {
      const { year, ids } = await createOpenEdition(tx);
      await tx
        .update(competition)
        .set({ registrationClosesAt: new Date(Date.now() - 1000), registrationOpensAt: new Date(Date.now() - 5000) })
        .where(eq(competition.id, ids.edition));
      const sent = await call(api, "POST", `/editions/${year}/registrations`, { body: signupForm() });
      expect(sent.status).toBe(409);
      expect(sent.body.error.code).toBe("REGISTRATION_CLOSED");
      expect((await call(api, "GET", `/editions/${year}/registration`)).body.open).toBe(false);
    });
  });

  it("limits how many links one email address can be sent", async () => {
    await withTestApi(async (tx, api) => {
      const { year } = await createOpenEdition(tx);
      const statuses = [];
      for (let i = 0; i < 4; i++) {
        statuses.push((await call(api, "POST", `/editions/${year}/registrations`, { body: signupForm() })).status);
      }
      expect(statuses).toEqual([202, 202, 202, 429]);
    });
  });

  it("deletes used and expired requests after a few days, and keeps the rest", async () => {
    await withTestApi(async (tx) => {
      const { ids } = await createOpenEdition(tx);
      const old = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000);
      const base = { competitionId: ids.edition, email: "x@example.com", formData: {} };
      await tx.insert(signupRequest).values([
        { ...base, tokenHash: "used-old", createdAt: old, expiresAt: new Date(old.getTime() + 86400000), usedAt: old },
        { ...base, tokenHash: "expired-old", createdAt: old, expiresAt: new Date(old.getTime() + 86400000) },
        { ...base, tokenHash: "fresh", expiresAt: new Date(Date.now() + 86400000) },
      ]);
      await deleteOldSignupRequests(tx);
      const left = await tx
        .select({ tokenHash: signupRequest.tokenHash })
        .from(signupRequest)
        .where(eq(signupRequest.competitionId, ids.edition));
      expect(left.map((row) => row.tokenHash)).toEqual(["fresh"]);
    });
  });
});
