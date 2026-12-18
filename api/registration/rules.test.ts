// Tests for the sign-up rules that need no database.

import { describe, expect, it } from "vitest";
import {
  ageOn,
  ageReferenceDate,
  checkGradeAndAge,
  personChanges,
  registrationIsOpen,
  signupFields,
} from "./rules";

const validForm = signupFields.parse({
  firstName: " Deniz ",
  lastName: "Kaya",
  gender: "female",
  birthDate: "2010-04-01",
  phone: "+90 555 123 45 67",
  email: " Deniz@Example.com",
  city: "İzmir",
  club: "",
  experience: "lt1",
  gradeScale: null,
  gradeValue: null,
  consent: true,
});

describe("sign-up form", () => {
  it("trims text, lower-cases the email and turns an empty club into none", () => {
    expect(validForm.firstName).toBe("Deniz");
    expect(validForm.email).toBe("deniz@example.com");
    expect(validForm.club).toBeNull();
  });

  it("refuses the form without the consent box", () => {
    expect(signupFields.safeParse({ ...validForm, consent: false }).success).toBe(false);
  });
});

describe("ages", () => {
  it("counts whole years, the birthday itself included", () => {
    expect(ageOn("2014-04-01", "2027-04-01")).toBe(13);
    expect(ageOn("2014-04-02", "2027-04-01")).toBe(12);
    expect(ageOn("2009-04-01", "2027-04-01")).toBe(18);
    expect(ageOn("2009-12-31", "2027-04-01")).toBe(17);
  });

  it("measures on the first day of the open round, in Turkish time", () => {
    // 22:30 UTC on 31 March is already 1 April in Istanbul (UTC+3).
    expect(ageReferenceDate(new Date("2027-03-31T22:30:00Z"))).toBe("2027-04-01");
    // No start date yet: today.
    expect(ageReferenceDate(null, new Date("2026-12-16T12:00:00Z"))).toBe("2026-12-16");
  });

  it("refuses climbers under 13 and impossible birthdays", () => {
    // Born 1 April 2010: 12 the day before their 13th birthday, 13 on it.
    expect(checkGradeAndAge(validForm, [], "2023-03-31")).toEqual({ code: "AGE_TOO_YOUNG" });
    expect(checkGradeAndAge(validForm, [], "2023-04-01")).toBeNull();
    expect(checkGradeAndAge({ ...validForm, birthDate: "2030-01-01" }, [], "2027-04-01")).toEqual({
      code: "VALIDATION_ERROR",
      fields: ["birthDate"],
    });
  });
});

describe("grades", () => {
  it("accepts a grade only from its own scale", () => {
    const font = { ...validForm, gradeScale: "font" as const, gradeValue: "6B+" };
    const gym = { ...validForm, gradeScale: "gym" as const, gradeValue: "blue" };
    expect(checkGradeAndAge(font, ["blue"], "2027-04-01")).toBeNull();
    expect(checkGradeAndAge(gym, ["blue"], "2027-04-01")).toBeNull();
    expect(checkGradeAndAge({ ...font, gradeValue: "blue" }, ["blue"], "2027-04-01")).not.toBeNull();
    expect(checkGradeAndAge({ ...gym, gradeValue: "6B+" }, ["blue"], "2027-04-01")).not.toBeNull();
    expect(checkGradeAndAge({ ...validForm, gradeValue: "6B+" }, [], "2027-04-01")).not.toBeNull();
  });
});

describe("registration window", () => {
  const edition = {
    status: "active",
    registrationOpensAt: new Date("2027-01-15T06:00:00Z"),
    registrationClosesAt: new Date("2027-03-20T20:59:00Z"),
  };

  it("is open only between the two times, for a published edition", () => {
    expect(registrationIsOpen(edition, new Date("2027-02-01T00:00:00Z"))).toBe(true);
    expect(registrationIsOpen(edition, new Date("2027-01-01T00:00:00Z"))).toBe(false);
    expect(registrationIsOpen(edition, new Date("2027-03-20T20:59:00Z"))).toBe(false);
    expect(registrationIsOpen({ ...edition, status: "draft" }, new Date("2027-02-01T00:00:00Z"))).toBe(false);
    expect(registrationIsOpen({ ...edition, registrationOpensAt: null }, new Date("2027-02-01T00:00:00Z"))).toBe(false);
  });
});

describe("returning climber's details", () => {
  const stored = { firstName: "Deniz", lastName: "Kaya", birthDate: "1995-03-10", gender: "female" as const };

  it("lists only what differs", () => {
    expect(personChanges(stored, stored)).toBeNull();
    expect(personChanges(stored, { ...stored, lastName: "Yılmaz", birthDate: "1995-03-11" })).toEqual({
      lastName: "Yılmaz",
      birthDate: "1995-03-11",
    });
  });
});
