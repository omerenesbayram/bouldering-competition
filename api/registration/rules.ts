// The sign-up rules that need no database: the form's fields and their checks, the grade lists,
// and the age rules (decisions I and O). Pure functions, tested in rules.test.ts.

import { z } from "zod";

// ---------------------------------------------------------------------------------------------
// Fixed lists
// ---------------------------------------------------------------------------------------------

// Climbers must be at least this old (decision I).
export const MINIMUM_AGE = 13;
// Under this age a parent must sign a consent form at the desk before staff can confirm them.
export const ADULT_AGE = 18;

// Years of climbing (decision L), in the order the form shows them.
export const EXPERIENCE_OPTIONS = ["lt1", "y1_2", "y3_5", "y6_10", "gt10"] as const;

// Font grades on the form, easiest first. "5" is shown as "5 or easier" and "8A+" as "8A+ or
// harder". They are an international scale, so they live in code; the gym's colour grades
// change per edition and live in the gym_grade table.
export const FONT_GRADES = [
  "5", "5+", "6A", "6A+", "6B", "6B+", "6C", "6C+", "7A", "7A+", "7B", "7B+", "7C", "7C+", "8A", "8A+",
] as const;

// How long an emailed confirmation link works (decision 30).
export const SIGNUP_LINK_HOURS = 24;

// Used or expired sign-up requests are deleted this many days after they were made, so typed
// personal data does not pile up (docs/02-data-model.md, signup_request).
export const SIGNUP_REQUEST_KEEP_DAYS = 3;

// ---------------------------------------------------------------------------------------------
// The form
// ---------------------------------------------------------------------------------------------

// Text that must not be empty. trim() first, so "   " counts as empty.
function requiredText(max: number) {
  return z.string().trim().min(1).max(max);
}

// The fields of the sign-up form, used both by the public form and by staff at the desk.
// Grade and age need the edition, so they are checked after this, in checkGradeAndAge().
export const signupFields = z.object({
  firstName: requiredText(100),
  lastName: requiredText(100),
  gender: z.enum(["female", "male"]),
  birthDate: z.iso.date(), // "2001-05-30"
  // Digits, spaces, + ( ) - only; at least 7 digits' worth of characters.
  phone: z
    .string()
    .trim()
    .min(7)
    .max(30)
    .regex(/^[0-9+()\-\s]+$/),
  // Lower-cased and trimmed before it is checked, because the email identifies the person
  // (decision 31): "Ali@Mail.com " and "ali@mail.com" are the same climber.
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  city: requiredText(100),
  // Optional: an empty box means "no club".
  club: z
    .string()
    .trim()
    .max(100)
    .nullish()
    .transform((value) => (value === undefined || value === null || value === "" ? null : value)),
  experience: z.enum(EXPERIENCE_OPTIONS),
  // Both null = "I don't know / prefer not to say".
  gradeScale: z.enum(["font", "gym"]).nullable(),
  gradeValue: z.string().trim().max(20).nullable(),
  // The KVKK privacy consent box (decision J) must be ticked.
  consent: z.literal(true),
});

export type SignupFields = z.output<typeof signupFields>;

// The public form adds the page's language (for the email) and a honeypot: a field hidden from
// people that only bots fill in.
export const publicSignupBody = signupFields.extend({
  locale: z.enum(["en", "tr"]),
  website: z.string().max(500).optional(),
});

export type Locale = "en" | "tr";

// ---------------------------------------------------------------------------------------------
// Dates and ages
// ---------------------------------------------------------------------------------------------

// The gym is in Turkey, so "which day is it" is answered in Turkish time.
const GYM_TIME_ZONE = "Europe/Istanbul";

// The calendar day of `moment` in the gym's time zone, as "YYYY-MM-DD".
export function gymDate(moment: Date): string {
  // The "en-CA" format happens to be YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: GYM_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(moment);
}

// The day ages are measured on (open question O, default): the first day of the open round.
// If the open round has no start date yet, today.
export function ageReferenceDate(openRoundStartsAt: Date | null, now: Date = new Date()): string {
  return gymDate(openRoundStartsAt ?? now);
}

// Age in whole years on `onDate`. Both dates are "YYYY-MM-DD".
export function ageOn(birthDate: string, onDate: string): number {
  const [birthYear, birthMonth, birthDay] = birthDate.split("-").map(Number);
  const [year, month, day] = onDate.split("-").map(Number);
  let age = year - birthYear;
  // Not had this year's birthday yet on that day?
  const beforeBirthday = month < birthMonth || (month === birthMonth && day < birthDay);
  if (beforeBirthday) {
    age -= 1;
  }
  return age;
}

// ---------------------------------------------------------------------------------------------
// Checks that need the edition
// ---------------------------------------------------------------------------------------------

// What went wrong, as an API error: either a VALIDATION_ERROR on some fields, or a rule's code.
export type RuleProblem = { code: "VALIDATION_ERROR"; fields: string[] } | { code: "AGE_TOO_YOUNG" };

// Checks the grade against the lists, and the age against the minimum. Returns null if fine.
//   gymGradeCodes: the edition's colour grades
//   referenceDate: from ageReferenceDate()
export function checkGradeAndAge(
  fields: SignupFields,
  gymGradeCodes: string[],
  referenceDate: string,
): RuleProblem | null {
  // Grade: both empty, or a scale with a value from that scale's list.
  if (fields.gradeScale === null) {
    if (fields.gradeValue !== null && fields.gradeValue !== "") {
      return { code: "VALIDATION_ERROR", fields: ["gradeValue"] };
    }
  } else {
    const allowed: readonly string[] = fields.gradeScale === "font" ? FONT_GRADES : gymGradeCodes;
    if (fields.gradeValue === null || !allowed.includes(fields.gradeValue)) {
      return { code: "VALIDATION_ERROR", fields: ["gradeValue"] };
    }
  }

  // A birthday in the future, or one that makes someone older than any climber, is a typo.
  const age = ageOn(fields.birthDate, referenceDate);
  if (age < 0 || age > 110) {
    return { code: "VALIDATION_ERROR", fields: ["birthDate"] };
  }
  if (age < MINIMUM_AGE) {
    return { code: "AGE_TOO_YOUNG" };
  }
  return null;
}

// ---------------------------------------------------------------------------------------------
// Registration window
// ---------------------------------------------------------------------------------------------

// Is the public sign-up form open? Only for a published edition, and only between the opening
// and closing times. An edition without both times set is not open yet.
export function registrationIsOpen(
  edition: { status: string; registrationOpensAt: Date | null; registrationClosesAt: Date | null },
  now: Date = new Date(),
): boolean {
  if (edition.status !== "active") {
    return false;
  }
  if (edition.registrationOpensAt === null || edition.registrationClosesAt === null) {
    return false;
  }
  return edition.registrationOpensAt <= now && now < edition.registrationClosesAt;
}

// ---------------------------------------------------------------------------------------------
// A returning climber's details (decision 32)
// ---------------------------------------------------------------------------------------------

export type PersonDetails = {
  firstName: string;
  lastName: string;
  birthDate: string;
  gender: "female" | "male";
};

// The details typed on the form that differ from what we already have for this person. They
// are not applied automatically, because they identify the person: staff check them at the desk.
// Returns null when nothing differs.
export function personChanges(
  stored: PersonDetails,
  typed: PersonDetails,
): Partial<PersonDetails> | null {
  const changes: Partial<PersonDetails> = {};
  if (stored.firstName !== typed.firstName) {
    changes.firstName = typed.firstName;
  }
  if (stored.lastName !== typed.lastName) {
    changes.lastName = typed.lastName;
  }
  if (stored.birthDate !== typed.birthDate) {
    changes.birthDate = typed.birthDate;
  }
  if (stored.gender !== typed.gender) {
    changes.gender = typed.gender;
  }
  return Object.keys(changes).length === 0 ? null : changes;
}
