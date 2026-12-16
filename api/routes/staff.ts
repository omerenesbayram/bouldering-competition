// Staff endpoints (referee or admin): competitors with their personal data, desk registration,
// confirming sign-ups, and the grade overview for route setters.
//
//   GET   /editions/{year}/staff/competitors?search=&status=
//   POST  /editions/{year}/staff/competitors           register someone at the desk
//   PATCH /editions/{year}/staff/competitors/{bib}     edit, parental consent, confirm / reject
//   GET   /editions/{year}/staff/grade-overview
//
// Every endpoint here needs a logged-in staff member (requireStaff). Every write runs in
// staffTransaction(), so the audit log records who made it.

import { Hono, type Context } from "hono";
import { z } from "zod";
import { requireStaff, staffTransaction } from "../auth/session";
import type { ApiEnv } from "../env";
import { fail, readBody, sendJson } from "../http";
import {
  changeCompetitor,
  createCompetitor,
  editionAgeReferenceDate,
  loadGymGrades,
  loadStaffCompetitors,
  type StaffCompetitorRow,
} from "../registration/competitors";
import {
  ADULT_AGE,
  ageOn,
  checkGradeAndAge,
  FONT_GRADES,
  signupFields,
} from "../registration/rules";
import type { Edition } from "../results/standings";
import { editionFromRequest } from "./public";
import {
  competitorStatus,
  gradeOverview,
  staffCompetitorList,
  staffCompetitorSaved,
} from "./staff-schemas";

export const staffRoutes = new Hono<ApiEnv>();

staffRoutes.use("/editions/:year/staff/*", requireStaff);

// ---------------------------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------------------------

// A finalized edition is read-only (docs/02-data-model.md, edition life cycle).
function refuseIfFinalized(edition: Edition) {
  if (edition.status === "finalized") {
    fail(409, "EDITION_FINALIZED");
  }
}

function toStaffCompetitor(edition: Edition, row: StaffCompetitorRow, referenceDate: string) {
  const age = ageOn(row.birthDate, referenceDate);
  return {
    bib: row.bib,
    status: row.status,
    category: edition.categories.find((theCategory) => theCategory.id === row.categoryId)?.code ?? "",
    firstName: row.firstName,
    lastName: row.lastName,
    gender: row.gender,
    birthDate: row.birthDate,
    age,
    minor: age < ADULT_AGE,
    email: row.email,
    emailVerified: row.emailVerifiedAt !== null,
    phone: row.phone,
    club: row.club,
    city: row.city,
    experience: row.experience,
    gradeScale: row.gradeScale,
    gradeValue: row.gradeValue,
    personChanges: row.personChanges as Record<string, string> | null,
    consentAt: row.consentAt.toISOString(),
    parentalConsentAt: row.parentalConsentAt?.toISOString() ?? null,
    confirmedAt: row.confirmedAt?.toISOString() ?? null,
    confirmedBy: row.confirmedByName,
    registeredBy: row.registeredByName,
    createdAt: row.createdAt.toISOString(),
  };
}

// Lower-cased, without accents, and with the Turkish dotless ı as i, so staff can search "ayse"
// and find "Ayşe", or "izmir" and find "İzmir", on any keyboard.
function searchable(text: string): string {
  return text
    .toLocaleLowerCase("tr")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replaceAll("ı", "i");
}

// Sends one competitor (after a change), read fresh from the database.
async function sendOneCompetitor(c: Context<ApiEnv>, edition: Edition, bib: number, status: 200 | 201) {
  const rows = await loadStaffCompetitors(c.var.getDb(), edition.id);
  const row = rows.find((candidate) => candidate.bib === bib)!;
  return sendJson(
    c,
    staffCompetitorSaved,
    { competitor: toStaffCompetitor(edition, row, editionAgeReferenceDate(edition)) },
    "private",
    status,
  );
}

// ---------------------------------------------------------------------------------------------
// Endpoints
// ---------------------------------------------------------------------------------------------

staffRoutes.get("/editions/:year/staff/competitors", async (c) => {
  const edition = await editionFromRequest(c);
  const referenceDate = editionAgeReferenceDate(edition);

  const statusFilter = c.req.query("status");
  if (statusFilter !== undefined && statusFilter !== "" && !competitorStatus.safeParse(statusFilter).success) {
    fail(400, "VALIDATION_ERROR", ["status"]);
  }
  const query = searchable((c.req.query("search") ?? "").trim());

  const rows = await loadStaffCompetitors(c.var.getDb(), edition.id);

  const counts = { pending: 0, confirmed: 0, rejected: 0, withdrawn: 0 };
  for (const row of rows) {
    counts[row.status] += 1;
  }

  const shown = rows.filter((row) => {
    if (statusFilter !== undefined && statusFilter !== "" && row.status !== statusFilter) {
      return false;
    }
    if (query === "") {
      return true;
    }
    const text = [row.firstName, row.lastName, row.bib, row.email, row.phone, row.club ?? "", row.city].join(" ");
    return searchable(text).includes(query);
  });

  // Pending sign-ups first: those are the ones waiting for the desk. Then by bib.
  shown.sort((a, b) => {
    const aPending = a.status === "pending" ? 0 : 1;
    const bPending = b.status === "pending" ? 0 : 1;
    return aPending - bPending || a.bib - b.bib;
  });

  return sendJson(
    c,
    staffCompetitorList,
    {
      year: edition.year,
      ageReferenceDate: referenceDate,
      counts,
      competitors: shown.map((row) => toStaffCompetitor(edition, row, referenceDate)),
    },
    "private",
  );
});

// Register someone at the desk. The same form as the public sign-up, without the honeypot or
// the email step: the climber is standing there (decision 30). They start as `pending` too, so
// the usual Confirm (with the parental consent check) still applies.
staffRoutes.post("/editions/:year/staff/competitors", async (c) => {
  const edition = await editionFromRequest(c);
  refuseIfFinalized(edition);
  const body = await readBody(c, signupFields);

  const gymGrades = await loadGymGrades(c.var.getDb(), edition.id);
  const problem = checkGradeAndAge(
    body,
    gymGrades.map((grade) => grade.code),
    editionAgeReferenceDate(edition),
  );
  if (problem !== null) {
    if (problem.code === "VALIDATION_ERROR") {
      fail(400, "VALIDATION_ERROR", problem.fields);
    }
    fail(400, problem.code);
  }

  const staff = c.var.staff!;
  const created = await staffTransaction(c, (tx) =>
    createCompetitor(tx, {
      edition,
      fields: body,
      registeredBy: staff.id,
      emailVerified: false,
      consentAt: new Date(),
    }),
  );
  return sendOneCompetitor(c, edition, created.bib, 201);
});

// Every field is optional: send only what changes.
const competitorChangeBody = z
  .object({
    firstName: signupFields.shape.firstName,
    lastName: signupFields.shape.lastName,
    gender: signupFields.shape.gender,
    birthDate: signupFields.shape.birthDate,
    email: signupFields.shape.email,
    phone: signupFields.shape.phone,
    club: signupFields.shape.club,
    city: signupFields.shape.city,
    experience: signupFields.shape.experience,
    gradeScale: signupFields.shape.gradeScale,
    gradeValue: signupFields.shape.gradeValue,
    parentalConsent: z.boolean(),
    personChanges: z.enum(["apply", "dismiss"]),
    status: competitorStatus,
  })
  .partial();

staffRoutes.patch("/editions/:year/staff/competitors/:bib", async (c) => {
  const edition = await editionFromRequest(c);
  refuseIfFinalized(edition);
  const bib = Number(c.req.param("bib"));
  if (!Number.isInteger(bib)) {
    fail(404, "COMPETITOR_NOT_FOUND");
  }
  const body = await readBody(c, competitorChangeBody);

  // A grade change must name a grade from its scale.
  if (body.gradeScale !== undefined && body.gradeScale !== null) {
    const gymGrades = await loadGymGrades(c.var.getDb(), edition.id);
    const allowed: readonly string[] =
      body.gradeScale === "font" ? FONT_GRADES : gymGrades.map((grade) => grade.code);
    if (body.gradeValue === undefined || body.gradeValue === null || !allowed.includes(body.gradeValue)) {
      fail(400, "VALIDATION_ERROR", ["gradeValue"]);
    }
  }
  // A birthday in the future or more than 110 years ago is a typo.
  if (body.birthDate !== undefined) {
    const age = ageOn(body.birthDate, editionAgeReferenceDate(edition));
    if (age < 0 || age > 110) {
      fail(400, "VALIDATION_ERROR", ["birthDate"]);
    }
  }

  const staff = c.var.staff!;
  await staffTransaction(c, (tx) => changeCompetitor(tx, edition, bib, body, staff.id));
  return sendOneCompetitor(c, edition, bib, 200);
});

// How many climbers chose each grade, per category, so route setters can set boulders that fit
// the field (decision N). Pending and confirmed climbers count: before the competition most
// sign-ups are still pending.
staffRoutes.get("/editions/:year/staff/grade-overview", async (c) => {
  const edition = await editionFromRequest(c);
  const db = c.var.getDb();
  const rows = await loadStaffCompetitors(db, edition.id);
  const gymGrades = await loadGymGrades(db, edition.id);
  const counted = rows.filter((row) => row.status === "pending" || row.status === "confirmed");

  return sendJson(
    c,
    gradeOverview,
    {
      year: edition.year,
      categories: edition.categories.map((theCategory) => {
        const climbers = counted.filter((row) => row.categoryId === theCategory.id);
        const countOf = (scale: "font" | "gym", value: string) =>
          climbers.filter((row) => row.gradeScale === scale && row.gradeValue === value).length;
        return {
          code: theCategory.code,
          climbers: climbers.length,
          font: FONT_GRADES.map((grade) => ({ grade, count: countOf("font", grade) })),
          gym: gymGrades.map((grade) => ({
            code: grade.code,
            nameEn: grade.nameEn,
            nameTr: grade.nameTr,
            colorHex: grade.colorHex,
            count: countOf("gym", grade.code),
          })),
          unknown: climbers.filter((row) => row.gradeScale === null).length,
        };
      }),
    },
    "private",
  );
});
