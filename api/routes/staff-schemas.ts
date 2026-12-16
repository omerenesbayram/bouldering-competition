// The shapes of the staff endpoints' responses, written with zod.
//
// Unlike the public schemas these DO include personal data (email, phone, birthday, city,
// experience, grade): only logged-in staff can reach these endpoints. Responses still go
// through their schema (sendJson), so nothing unlisted is sent, and they are never cached.

import { z } from "zod";

const staffRole = z.enum(["referee", "admin"]);

// POST /auth/login and GET /auth/me
export const staffSession = z
  .object({
    user: z.object({
      username: z.string(),
      name: z.string(),
      role: staffRole,
    }),
  })
  .meta({ id: "StaffSession" });

export const competitorStatus = z.enum(["pending", "confirmed", "rejected", "withdrawn"]);

// One competitor with everything staff need at the desk.
export const staffCompetitor = z
  .object({
    bib: z.number().int(),
    status: competitorStatus,
    category: z.string(),
    firstName: z.string(),
    lastName: z.string(),
    gender: z.enum(["female", "male"]),
    birthDate: z.string(),
    age: z.number().int().describe("On the edition's age reference day"),
    minor: z.boolean().describe("Under 18: needs parental consent before confirming"),
    email: z.string(),
    emailVerified: z.boolean(),
    phone: z.string(),
    club: z.string().nullable(),
    city: z.string(),
    experience: z.string(),
    gradeScale: z.enum(["font", "gym"]).nullable(),
    gradeValue: z.string().nullable(),
    personChanges: z
      .object({
        firstName: z.string().optional(),
        lastName: z.string().optional(),
        birthDate: z.string().optional(),
        gender: z.enum(["female", "male"]).optional(),
      })
      .nullable()
      .describe("Details a returning climber typed that differ from their stored ones"),
    consentAt: z.string(),
    parentalConsentAt: z.string().nullable(),
    confirmedAt: z.string().nullable(),
    confirmedBy: z.string().nullable().describe("Staff name"),
    registeredBy: z.string().nullable().describe("Staff name; null for a self sign-up"),
    createdAt: z.string(),
  })
  .meta({ id: "StaffCompetitor" });

// GET /editions/{year}/staff/competitors
export const staffCompetitorList = z
  .object({
    year: z.number().int(),
    ageReferenceDate: z.string(),
    counts: z.object({
      pending: z.number().int(),
      confirmed: z.number().int(),
      rejected: z.number().int(),
      withdrawn: z.number().int(),
    }),
    competitors: z.array(staffCompetitor).describe("Pending first, then by bib"),
  })
  .meta({ id: "StaffCompetitorList" });

// POST and PATCH /editions/{year}/staff/competitors...
export const staffCompetitorSaved = z
  .object({ competitor: staffCompetitor })
  .meta({ id: "StaffCompetitorSaved" });

// GET /editions/{year}/staff/grade-overview
export const gradeOverview = z
  .object({
    year: z.number().int(),
    categories: z.array(
      z.object({
        code: z.string(),
        climbers: z.number().int().describe("Pending and confirmed climbers counted"),
        font: z.array(z.object({ grade: z.string(), count: z.number().int() })),
        gym: z.array(
          z.object({
            code: z.string(),
            nameEn: z.string(),
            nameTr: z.string(),
            colorHex: z.string(),
            count: z.number().int(),
          }),
        ),
        unknown: z.number().int().describe("Chose \"I don't know / prefer not to say\""),
      }),
    ),
  })
  .meta({ id: "GradeOverview" });
