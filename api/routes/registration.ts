// The public sign-up (decisions 13, 30-34): the form's options, submitting the form, and
// confirming it from the emailed link.
//
//   1. GET  /editions/{year}/registration           what the form needs, and whether it is open
//   2. POST /editions/{year}/registrations          saves a signup_request and emails a link
//   3. POST /editions/{year}/registrations/verify   { token } from the link: registers them
//
// Nothing is registered until step 3: no person, no competitor, no bib.

import { Hono } from "hono";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { hashToken, newToken } from "../auth/tokens";
import { signupRequest } from "../db/schema";
import { alreadyRegisteredEmail, confirmSignupEmail } from "../email/templates";
import type { ApiEnv } from "../env";
import { clientIp, fail, readBody, sendJson } from "../http";
import {
  createCompetitor,
  deleteOldSignupRequests,
  editionAgeReferenceDate,
  findEntryByEmail,
  loadGymGrades,
} from "../registration/competitors";
import {
  ADULT_AGE,
  checkGradeAndAge,
  EXPERIENCE_OPTIONS,
  FONT_GRADES,
  MINIMUM_AGE,
  publicSignupBody,
  registrationIsOpen,
  signupFields,
  SIGNUP_LINK_HOURS,
} from "../registration/rules";
import { editionFromRequest, isoOrNull } from "./public";
import { registrationInfo, signupAccepted, signupVerified } from "./public-schemas";

export const registrationRoutes = new Hono<ApiEnv>();

// What is stored in signup_request.form_data: the checked form, plus the page's language.
const storedForm = signupFields.extend({ locale: z.enum(["en", "tr"]) });

// ---------------------------------------------------------------------------------------------
// 1. The form's options
// ---------------------------------------------------------------------------------------------

registrationRoutes.get("/editions/:year/registration", async (c) => {
  const edition = await editionFromRequest(c);
  const gymGrades = await loadGymGrades(c.var.getDb(), edition.id);

  return sendJson(
    c,
    registrationInfo,
    {
      year: edition.year,
      name: edition.name,
      open: registrationIsOpen(edition),
      opensAt: isoOrNull(edition.registrationOpensAt),
      closesAt: isoOrNull(edition.registrationClosesAt),
      minimumAge: MINIMUM_AGE,
      adultAge: ADULT_AGE,
      ageReferenceDate: editionAgeReferenceDate(edition),
      categories: edition.categories.map((theCategory) => ({
        code: theCategory.code,
        gender: theCategory.gender,
        nameEn: theCategory.nameEn,
        nameTr: theCategory.nameTr,
      })),
      experienceOptions: [...EXPERIENCE_OPTIONS],
      fontGrades: [...FONT_GRADES],
      gymGrades: gymGrades.map((grade) => ({
        code: grade.code,
        nameEn: grade.nameEn,
        nameTr: grade.nameTr,
        colorHex: grade.colorHex,
      })),
    },
    "live",
  );
});

// ---------------------------------------------------------------------------------------------
// 2. Submitting the form
// ---------------------------------------------------------------------------------------------

registrationRoutes.post("/editions/:year/registrations", async (c) => {
  const edition = await editionFromRequest(c);
  if (!registrationIsOpen(edition)) {
    fail(409, "REGISTRATION_CLOSED");
  }

  const limits = c.var.rateLimits;
  if (!limits.signupPerIp.attempt(clientIp(c))) {
    fail(429, "RATE_LIMITED");
  }

  const body = await readBody(c, publicSignupBody);

  // The honeypot: a field hidden from people. Only a bot fills it in. Answer exactly as for a
  // real sign-up, so the bot learns nothing, but do nothing.
  if (body.website !== undefined && body.website.trim() !== "") {
    return sendJson(c, signupAccepted, { status: "check_email" }, "private", 202);
  }

  const db = c.var.getDb();
  const gymGrades = await loadGymGrades(db, edition.id);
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

  if (!limits.signupPerEmail.attempt(body.email)) {
    fail(429, "RATE_LIMITED");
  }

  await deleteOldSignupRequests(db);

  // Already registered in this edition: no new request, but an email that says so, with the
  // bib. The answer below is the same either way (decision 34).
  const existing = await findEntryByEmail(db, edition.id, body.email);
  if (existing !== null) {
    await c.var.sendEmail(
      alreadyRegisteredEmail({
        to: body.email,
        locale: body.locale,
        firstName: existing.firstName,
        editionName: edition.name,
        bib: existing.bib,
      }),
    );
    return sendJson(c, signupAccepted, { status: "check_email" }, "private", 202);
  }

  // Save the request with the hash of a new random token, and email the token in a link.
  const token = newToken();
  const formData = storedForm.parse(body); // drops the honeypot field
  await db.insert(signupRequest).values({
    competitionId: edition.id,
    email: body.email,
    formData,
    tokenHash: hashToken(token),
    expiresAt: new Date(Date.now() + SIGNUP_LINK_HOURS * 60 * 60 * 1000),
  });

  const link = `${c.var.siteUrl}/${body.locale}/${edition.year}/register/verify?token=${encodeURIComponent(token)}`;
  await c.var.sendEmail(
    confirmSignupEmail({
      to: body.email,
      locale: body.locale,
      firstName: body.firstName,
      editionName: edition.name,
      link,
      hours: SIGNUP_LINK_HOURS,
    }),
  );

  return sendJson(c, signupAccepted, { status: "check_email" }, "private", 202);
});

// ---------------------------------------------------------------------------------------------
// 3. Confirming from the emailed link
// ---------------------------------------------------------------------------------------------

// The verify page sends the token when the climber presses "Confirm my sign-up". Opening the
// link alone does nothing, because some mail programs open links by themselves to scan them.
registrationRoutes.post("/editions/:year/registrations/verify", async (c) => {
  const edition = await editionFromRequest(c);
  const body = await readBody(c, z.object({ token: z.string().min(1).max(200) }));

  const result = await c.var.getDb().transaction(async (tx) => {
    // Lock the request's row, so a double click cannot use the link twice at the same time.
    const rows = await tx
      .select()
      .from(signupRequest)
      .where(
        and(
          eq(signupRequest.tokenHash, hashToken(body.token)),
          eq(signupRequest.competitionId, edition.id),
        ),
      )
      .for("update");
    const request = rows[0];
    if (request === undefined) {
      fail(400, "TOKEN_INVALID");
    }
    if (request.usedAt !== null) {
      fail(400, "TOKEN_USED");
    }
    if (request.expiresAt <= new Date()) {
      fail(400, "TOKEN_EXPIRED");
    }
    if (!registrationIsOpen(edition)) {
      fail(409, "REGISTRATION_CLOSED");
    }

    const form = storedForm.parse(request.formData);
    const created = await createCompetitor(tx, {
      edition,
      fields: form,
      registeredBy: null,
      emailVerified: true,
      consentAt: request.createdAt, // the box was ticked when the form was sent
    });

    await tx.update(signupRequest).set({ usedAt: new Date() }).where(eq(signupRequest.id, request.id));
    return created;
  });

  return sendJson(
    c,
    signupVerified,
    { year: edition.year, bib: result.bib, category: result.category, minor: result.minor },
    "private",
  );
});
