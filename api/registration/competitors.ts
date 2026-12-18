// Creating and changing competitors in the database: the verified sign-up, desk registration,
// and staff edits (confirm, parental consent, details).
//
// The HTTP side (which request may do what, response shapes) is in api/routes/; the rules that
// need no database are in rules.ts.

import { and, asc, eq, isNotNull, lt, max, or } from "drizzle-orm";
import type { Database } from "../db/client";
import {
  ascent,
  competition,
  competitor,
  gymGrade,
  person,
  roundEntry,
  signupRequest,
  staffUser,
} from "../db/schema";
import { fail } from "../http";
import type { Edition } from "../results/standings";
import {
  ADULT_AGE,
  ageOn,
  ageReferenceDate,
  MINIMUM_AGE,
  personChanges,
  SIGNUP_REQUEST_KEEP_DAYS,
  type PersonDetails,
  type SignupFields,
} from "./rules";

export type GymGradeRow = typeof gymGrade.$inferSelect;

export async function loadGymGrades(db: Database, editionId: string): Promise<GymGradeRow[]> {
  return db
    .select()
    .from(gymGrade)
    .where(eq(gymGrade.competitionId, editionId))
    .orderBy(asc(gymGrade.sequence));
}

// The day ages are measured on for this edition: the first day of its open round.
export function editionAgeReferenceDate(edition: Edition): string {
  const openRound = edition.rounds.find((candidate) => candidate.kind === "open");
  return ageReferenceDate(openRound?.startsAt ?? null);
}

// The category a gender signs up in. Every edition so far has one per gender (Women, Men).
export function categoryForGender(edition: Edition, gender: "female" | "male") {
  const match = edition.categories.find((candidate) => candidate.gender === gender);
  if (match === undefined) {
    fail(409, "CATEGORY_NOT_FOUND");
  }
  return match;
}

// The existing entry in this edition for an email, if there is one.
export async function findEntryByEmail(db: Database, editionId: string, email: string) {
  const rows = await db
    .select({ bib: competitor.bib, firstName: person.firstName })
    .from(competitor)
    .innerJoin(person, eq(person.id, competitor.personId))
    .where(and(eq(competitor.competitionId, editionId), eq(person.email, email)));
  return rows[0] ?? null;
}

// ---------------------------------------------------------------------------------------------
// Creating a competitor
// ---------------------------------------------------------------------------------------------

export type NewCompetitor = {
  edition: Edition;
  fields: SignupFields;
  // Who typed it in at the desk; null for a self sign-up.
  registeredBy: string | null;
  // True when the climber proved they own the email by clicking the emailed link.
  emailVerified: boolean;
  consentAt: Date;
};

// Finds or creates the person by email and creates their `pending` competitor with the next free
// bib (decisions 30-32, G, H). Must run inside a transaction: if anything fails, nothing is kept.
//
// Refuses with ALREADY_REGISTERED when the person already has an entry in this edition.
export async function createCompetitor(tx: Database, input: NewCompetitor) {
  const { edition, fields } = input;
  const theCategory = categoryForGender(edition, fields.gender);

  // Lock the edition's row until the transaction ends. Two sign-ups confirmed at the same moment
  // then run one after the other, so they cannot both pick the same "next free bib", or both
  // create a person for the same new email.
  await tx.select({ id: competition.id }).from(competition).where(eq(competition.id, edition.id)).for("update");

  const typed: PersonDetails = {
    firstName: fields.firstName,
    lastName: fields.lastName,
    birthDate: fields.birthDate,
    gender: fields.gender,
  };

  const existing = (await tx.select().from(person).where(eq(person.email, fields.email)))[0];
  let personId: string;
  let changes: Partial<PersonDetails> | null = null;

  if (existing === undefined) {
    // A new climber.
    const inserted = await tx
      .insert(person)
      .values({
        ...typed,
        email: fields.email,
        phone: fields.phone,
        emailVerifiedAt: input.emailVerified ? new Date() : null,
      })
      .returning({ id: person.id });
    personId = inserted[0].id;
  } else {
    // A returning climber (same email). One entry per edition (decision 31).
    personId = existing.id;
    const entries = await tx
      .select({ id: competitor.id })
      .from(competitor)
      .where(and(eq(competitor.competitionId, edition.id), eq(competitor.personId, personId)));
    if (entries.length > 0) {
      fail(409, "ALREADY_REGISTERED");
    }

    // The phone is updated; name, birthday and gender are kept for staff to check (decision 32).
    changes = personChanges(
      {
        firstName: existing.firstName,
        lastName: existing.lastName,
        birthDate: existing.birthDate,
        gender: existing.gender,
      },
      typed,
    );
    await tx
      .update(person)
      .set({
        phone: fields.phone,
        emailVerifiedAt: existing.emailVerifiedAt ?? (input.emailVerified ? new Date() : null),
        updatedAt: new Date(),
      })
      .where(eq(person.id, personId));
  }

  // The next free bib in the edition (decision G).
  const highest = await tx
    .select({ bib: max(competitor.bib) })
    .from(competitor)
    .where(eq(competitor.competitionId, edition.id));
  const bib = (highest[0]?.bib ?? 0) + 1;

  const inserted = await tx
    .insert(competitor)
    .values({
      competitionId: edition.id,
      personId,
      categoryId: theCategory.id,
      bib,
      club: fields.club,
      city: fields.city,
      experience: fields.experience,
      gradeScale: fields.gradeScale,
      gradeValue: fields.gradeScale === null ? null : fields.gradeValue,
      personChanges: changes,
      consentAt: input.consentAt,
      status: "pending",
      registeredBy: input.registeredBy,
    })
    .returning({ id: competitor.id });

  const age = ageOn(fields.birthDate, editionAgeReferenceDate(edition));
  return {
    competitorId: inserted[0].id,
    bib,
    category: theCategory.code,
    minor: age < ADULT_AGE,
  };
}

// ---------------------------------------------------------------------------------------------
// Cleaning up sign-up requests
// ---------------------------------------------------------------------------------------------

// Deletes sign-up requests that were used or have expired, a few days after they were made, so
// the personal data typed on the form does not pile up. Called on every sign-up, which is often
// enough at this size and needs no scheduled job.
export async function deleteOldSignupRequests(db: Database, now: Date = new Date()) {
  const cutoff = new Date(now.getTime() - SIGNUP_REQUEST_KEEP_DAYS * 24 * 60 * 60 * 1000);
  await db
    .delete(signupRequest)
    .where(
      and(
        lt(signupRequest.createdAt, cutoff),
        or(isNotNull(signupRequest.usedAt), lt(signupRequest.expiresAt, now)),
      ),
    );
}

// ---------------------------------------------------------------------------------------------
// Staff: reading competitors with their personal data
// ---------------------------------------------------------------------------------------------

export type StaffCompetitorRow = Awaited<ReturnType<typeof loadStaffCompetitors>>[number];

// Every competitor of the edition with their person, for the staff pages.
export async function loadStaffCompetitors(db: Database, editionId: string) {
  const rows = await db
    .select({
      competitorId: competitor.id,
      personId: person.id,
      bib: competitor.bib,
      status: competitor.status,
      categoryId: competitor.categoryId,
      firstName: person.firstName,
      lastName: person.lastName,
      gender: person.gender,
      birthDate: person.birthDate,
      email: person.email,
      emailVerifiedAt: person.emailVerifiedAt,
      phone: person.phone,
      club: competitor.club,
      city: competitor.city,
      experience: competitor.experience,
      gradeScale: competitor.gradeScale,
      gradeValue: competitor.gradeValue,
      personChanges: competitor.personChanges,
      consentAt: competitor.consentAt,
      parentalConsentAt: competitor.parentalConsentAt,
      confirmedAt: competitor.confirmedAt,
      confirmedBy: competitor.confirmedBy,
      registeredBy: competitor.registeredBy,
      createdAt: competitor.createdAt,
    })
    .from(competitor)
    .innerJoin(person, eq(person.id, competitor.personId))
    .where(eq(competitor.competitionId, editionId))
    .orderBy(asc(competitor.bib));

  // Staff names, to show who confirmed or registered someone. A handful of rows.
  const staff = await db.select({ id: staffUser.id, name: staffUser.name }).from(staffUser);
  const staffName = new Map(staff.map((member) => [member.id, member.name]));

  return rows.map((row) => ({
    ...row,
    confirmedByName: row.confirmedBy === null ? null : (staffName.get(row.confirmedBy) ?? null),
    registeredByName: row.registeredBy === null ? null : (staffName.get(row.registeredBy) ?? null),
  }));
}

// ---------------------------------------------------------------------------------------------
// Staff: changing a competitor
// ---------------------------------------------------------------------------------------------

export type CompetitorChange = {
  // Details of the person. They apply to the person in every edition.
  firstName?: string;
  lastName?: string;
  gender?: "female" | "male";
  birthDate?: string;
  email?: string;
  phone?: string;
  // Details of this edition's entry.
  club?: string | null;
  city?: string;
  experience?: SignupFields["experience"];
  gradeScale?: "font" | "gym" | null;
  gradeValue?: string | null;
  // The paper form signed by a parent, for under-18s.
  parentalConsent?: boolean;
  // What to do with name / birthday changes from a returning climber's sign-up.
  personChanges?: "apply" | "dismiss";
  status?: "pending" | "confirmed" | "rejected" | "withdrawn";
};

// Applies a staff edit to one competitor. Runs inside the staff transaction (so the audit log
// knows who did it); any refusal undoes the whole edit.
export async function changeCompetitor(
  tx: Database,
  edition: Edition,
  bib: number,
  change: CompetitorChange,
  staffUserId: string,
) {
  const rows = await tx
    .select()
    .from(competitor)
    .where(and(eq(competitor.competitionId, edition.id), eq(competitor.bib, bib)))
    .for("update");
  const entry = rows[0];
  if (entry === undefined) {
    fail(404, "COMPETITOR_NOT_FOUND");
  }
  const thePerson = (await tx.select().from(person).where(eq(person.id, entry.personId)))[0];

  // --- The person ------------------------------------------------------------------------------
  const personUpdate: Partial<typeof person.$inferInsert> = {};
  if (change.firstName !== undefined) personUpdate.firstName = change.firstName;
  if (change.lastName !== undefined) personUpdate.lastName = change.lastName;
  if (change.birthDate !== undefined) personUpdate.birthDate = change.birthDate;
  if (change.gender !== undefined) personUpdate.gender = change.gender;
  if (change.phone !== undefined) personUpdate.phone = change.phone;
  if (change.email !== undefined && change.email !== thePerson.email) {
    const taken = await tx.select({ id: person.id }).from(person).where(eq(person.email, change.email));
    if (taken.length > 0) {
      fail(409, "EMAIL_TAKEN");
    }
    personUpdate.email = change.email;
  }

  // Changes typed on a returning climber's sign-up (decision 32): staff apply or dismiss them.
  // An explicit edit of the same field in this request wins over the stored change.
  let newPersonChanges = entry.personChanges as Partial<PersonDetails> | null;
  if (change.personChanges !== undefined) {
    if (change.personChanges === "apply" && newPersonChanges !== null) {
      const stored = newPersonChanges;
      if (stored.firstName !== undefined && personUpdate.firstName === undefined) personUpdate.firstName = stored.firstName;
      if (stored.lastName !== undefined && personUpdate.lastName === undefined) personUpdate.lastName = stored.lastName;
      if (stored.birthDate !== undefined && personUpdate.birthDate === undefined) personUpdate.birthDate = stored.birthDate;
      if (stored.gender !== undefined && personUpdate.gender === undefined) personUpdate.gender = stored.gender;
    }
    newPersonChanges = null;
  }

  const gender = personUpdate.gender ?? thePerson.gender;
  const birthDate = personUpdate.birthDate ?? thePerson.birthDate;

  if (Object.keys(personUpdate).length > 0) {
    personUpdate.updatedAt = new Date();
    await tx.update(person).set(personUpdate).where(eq(person.id, thePerson.id));
  }

  // --- The entry -------------------------------------------------------------------------------
  const entryUpdate: Partial<typeof competitor.$inferInsert> = {};
  if (change.personChanges !== undefined) entryUpdate.personChanges = newPersonChanges;
  if (change.club !== undefined) entryUpdate.club = change.club;
  if (change.city !== undefined) entryUpdate.city = change.city;
  if (change.experience !== undefined) entryUpdate.experience = change.experience;
  if (change.gradeScale !== undefined) {
    entryUpdate.gradeScale = change.gradeScale;
    entryUpdate.gradeValue = change.gradeScale === null ? null : (change.gradeValue ?? null);
  }

  // The category follows the gender. It cannot change once the climber has results: their tops
  // would move to the other category's leaderboard.
  const newCategory = categoryForGender(edition, gender);
  if (newCategory.id !== entry.categoryId) {
    const results = await tx
      .select({ id: ascent.id })
      .from(ascent)
      .where(eq(ascent.competitorId, entry.id))
      .limit(1);
    if (results.length > 0) {
      fail(409, "COMPETITOR_HAS_RESULTS");
    }
    entryUpdate.categoryId = newCategory.id;
  }

  // Parental consent: staff tick it when a parent signed the paper form at the desk.
  let parentalConsentAt = entry.parentalConsentAt;
  if (change.parentalConsent === true && parentalConsentAt === null) {
    parentalConsentAt = new Date();
    entryUpdate.parentalConsentAt = parentalConsentAt;
  } else if (change.parentalConsent === false) {
    parentalConsentAt = null;
    entryUpdate.parentalConsentAt = null;
  }

  // Status. Whatever the request asks, a confirmed competitor must stay allowed to compete: the
  // age and consent checks below run whenever the result is "confirmed".
  const status = change.status ?? entry.status;
  if (change.status !== undefined && change.status !== entry.status) {
    entryUpdate.status = change.status;
    if (change.status === "confirmed") {
      entryUpdate.confirmedAt = new Date();
      entryUpdate.confirmedBy = staffUserId;
    } else {
      entryUpdate.confirmedAt = null;
      entryUpdate.confirmedBy = null;
    }
  }

  if (status === "confirmed") {
    // Checked here, not only in the form (docs/04-architecture.md, Security).
    const age = ageOn(birthDate, editionAgeReferenceDate(edition));
    if (age < MINIMUM_AGE) {
      fail(409, "AGE_TOO_YOUNG");
    }
    if (age < ADULT_AGE && parentalConsentAt === null) {
      fail(409, "PARENTAL_CONSENT_REQUIRED");
    }
  }

  if (Object.keys(entryUpdate).length > 0) {
    await tx.update(competitor).set(entryUpdate).where(eq(competitor.id, entry.id));
  }

  // A newly confirmed competitor is entered into the open round (docs/02-data-model.md,
  // round_entry). Leaving "confirmed" keeps the entry: the leaderboards only show confirmed
  // climbers, and any results they already have stay in the database.
  if (change.status === "confirmed" && entry.status !== "confirmed") {
    const openRound = edition.rounds.find((candidate) => candidate.kind === "open");
    if (openRound !== undefined) {
      if (openRound.status === "finalized") {
        fail(409, "ROUND_FINALIZED");
      }
      await tx
        .insert(roundEntry)
        .values({ roundId: openRound.id, competitorId: entry.id })
        .onConflictDoNothing();
    }
  }
}
