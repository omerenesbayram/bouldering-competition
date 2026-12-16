"use client";

// The fields of the sign-up form (docs/01-requirements.md, "Sign-up form"). Used by the public
// sign-up page and by staff registering someone at the desk, so both ask exactly the same.
//
// The component only shows the fields and reports changes; the page that uses it keeps the
// values and sends them. All checks (age, grade, consent) happen in the API; `invalid` lists the
// fields the API refused, so they can be marked.

import type { ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { RegistrationInfo, SignupForm } from "@/lib/api-types";

export function emptySignupForm(): SignupForm {
  return {
    firstName: "",
    lastName: "",
    gender: "",
    birthDate: "",
    phone: "",
    email: "",
    city: "",
    club: "",
    experience: "",
    gradeScale: null,
    gradeValue: null,
    consent: false,
  };
}

// The grade is one choice across two lists plus "don't know", so it is kept in the form as a
// scale and a value; the radio buttons use a combined value like "font:6B+" or "gym:blue".
function gradeKey(form: SignupForm): string {
  return form.gradeScale === null ? "none" : `${form.gradeScale}:${form.gradeValue}`;
}

const inputClass = "w-full rounded border bg-white px-3 py-2 text-base";

function borderFor(invalid: boolean) {
  return invalid ? " border-red-500" : " border-zinc-300";
}

// One labelled field. `htmlFor` ties the label to its input, so tapping the label focuses it.
function Field(props: { id: string; label: string; hint?: string; invalid: boolean; children: ReactNode }) {
  const t = useTranslations("Signup");
  return (
    <div>
      <label htmlFor={props.id} className="mb-1 block text-sm font-medium">
        {props.label}
      </label>
      {props.children}
      {props.hint !== undefined && <p className="mt-1 text-xs text-zinc-500">{props.hint}</p>}
      {props.invalid && <p className="mt-1 text-xs text-red-700">{t("checkField")}</p>}
    </div>
  );
}

export default function SignupFields(props: {
  info: RegistrationInfo;
  value: SignupForm;
  onChange: (next: SignupForm) => void;
  invalid: string[]; // field names the API refused
  // Put before every element id and radio group name, so two of these forms can be on one page.
  idPrefix?: string;
  // The public form and the desk word the consent box differently. null: no consent box (staff
  // editing an existing competitor, who agreed when they signed up).
  consentLabel: ReactNode | null;
}) {
  const { info, value, onChange, invalid } = props;
  const prefix = props.idPrefix ?? "";
  const t = useTranslations("Signup");
  const locale = useLocale();

  // Returns an onChange handler that updates one text field.
  function text(field: "firstName" | "lastName" | "birthDate" | "phone" | "email" | "city" | "club") {
    return (event: { target: { value: string } }) => onChange({ ...value, [field]: event.target.value });
  }
  const isInvalid = (field: string) => invalid.includes(field);

  function chooseGrade(key: string) {
    if (key === "none") {
      onChange({ ...value, gradeScale: null, gradeValue: null });
      return;
    }
    const [scale, grade] = key.split(":");
    onChange({ ...value, gradeScale: scale as "font" | "gym", gradeValue: grade });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={prefix + "firstName"} label={t("firstName")} invalid={isInvalid("firstName")}>
          <input id={prefix + "firstName"} required autoComplete="given-name" value={value.firstName}
            onChange={text("firstName")} className={inputClass + borderFor(isInvalid("firstName"))} />
        </Field>
        <Field id={prefix + "lastName"} label={t("lastName")} invalid={isInvalid("lastName")}>
          <input id={prefix + "lastName"} required autoComplete="family-name" value={value.lastName}
            onChange={text("lastName")} className={inputClass + borderFor(isInvalid("lastName"))} />
        </Field>
      </div>

      <fieldset>
        <legend className="mb-1 text-sm font-medium">{t("gender")}</legend>
        <div className="flex gap-4">
          {(["female", "male"] as const).map((gender) => (
            <label key={gender} className="flex items-center gap-2">
              <input type="radio" name={prefix + "gender"} required value={gender} checked={value.gender === gender}
                onChange={() => onChange({ ...value, gender })} />
              {t(`genderOption.${gender}`)}
            </label>
          ))}
        </div>
        <p className="mt-1 text-xs text-zinc-500">{t("genderHint")}</p>
        {isInvalid("gender") && <p className="mt-1 text-xs text-red-700">{t("checkField")}</p>}
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={prefix + "birthDate"} label={t("birthDate")} invalid={isInvalid("birthDate")}
          hint={t("minimumAge", { age: info.minimumAge })}>
          <input id={prefix + "birthDate"} type="date" required autoComplete="bday" value={value.birthDate}
            onChange={text("birthDate")} className={inputClass + borderFor(isInvalid("birthDate"))} />
        </Field>
        <Field id={prefix + "phone"} label={t("phone")} invalid={isInvalid("phone")}>
          <input id={prefix + "phone"} type="tel" required autoComplete="tel" value={value.phone}
            onChange={text("phone")} className={inputClass + borderFor(isInvalid("phone"))} />
        </Field>
        <Field id={prefix + "email"} label={t("email")} invalid={isInvalid("email")}>
          <input id={prefix + "email"} type="email" required autoComplete="email" value={value.email}
            onChange={text("email")} className={inputClass + borderFor(isInvalid("email"))} />
        </Field>
        <Field id={prefix + "city"} label={t("city")} invalid={isInvalid("city")}>
          <input id={prefix + "city"} required autoComplete="address-level2" value={value.city}
            onChange={text("city")} className={inputClass + borderFor(isInvalid("city"))} />
        </Field>
        <Field id={prefix + "club"} label={t("club")} hint={t("optional")} invalid={isInvalid("club")}>
          <input id={prefix + "club"} value={value.club} onChange={text("club")}
            className={inputClass + borderFor(isInvalid("club"))} />
        </Field>
      </div>

      <fieldset>
        <legend className="mb-1 text-sm font-medium">{t("experience")}</legend>
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          {info.experienceOptions.map((option) => (
            <label key={option} className="flex items-center gap-2">
              <input type="radio" name={prefix + "experience"} required value={option} checked={value.experience === option}
                onChange={() => onChange({ ...value, experience: option })} />
              {t(`experienceOption.${option}`)}
            </label>
          ))}
        </div>
        {isInvalid("experience") && <p className="mt-1 text-xs text-red-700">{t("checkField")}</p>}
      </fieldset>

      <fieldset>
        <legend className="mb-1 text-sm font-medium">
          {t("grade")} <span className="font-normal text-zinc-500">({t("optional")})</span>
        </legend>
        <p className="mb-2 text-xs text-zinc-500">{t("gradeHint")}</p>

        <p className="mb-1 text-xs font-medium uppercase text-zinc-500">{t("gradeFont")}</p>
        <div className="mb-3 flex flex-wrap gap-1.5">
          {info.fontGrades.map((grade, index) => {
            // The ends of the list mean "this or easier" and "this or harder".
            let label = grade;
            if (index === 0) label = t("gradeOrEasier", { grade });
            if (index === info.fontGrades.length - 1) label = t("gradeOrHarder", { grade });
            const key = `font:${grade}`;
            return (
              <label key={key} className={"cursor-pointer rounded border px-2.5 py-1 text-sm " +
                (gradeKey(value) === key ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-300 bg-white")}>
                <input type="radio" name={prefix + "grade"} value={key} className="sr-only"
                  checked={gradeKey(value) === key} onChange={() => chooseGrade(key)} />
                {label}
              </label>
            );
          })}
        </div>

        {info.gymGrades.length > 0 && (
          <>
            <p className="mb-1 text-xs font-medium uppercase text-zinc-500">{t("gradeGym")}</p>
            <div className="mb-3 flex flex-wrap gap-1.5">
              {info.gymGrades.map((grade) => {
                const key = `gym:${grade.code}`;
                return (
                  <label key={key} className={"flex cursor-pointer items-center gap-1.5 rounded border px-2.5 py-1 text-sm " +
                    (gradeKey(value) === key ? "border-zinc-900 bg-zinc-900 text-white" : "border-zinc-300 bg-white")}>
                    <input type="radio" name={prefix + "grade"} value={key} className="sr-only"
                      checked={gradeKey(value) === key} onChange={() => chooseGrade(key)} />
                    <span className="size-3 rounded-full border border-black/20" style={{ backgroundColor: grade.colorHex }} />
                    {locale === "tr" ? grade.nameTr : grade.nameEn}
                  </label>
                );
              })}
            </div>
          </>
        )}

        <label className="flex items-center gap-2 text-sm">
          <input type="radio" name={prefix + "grade"} value="none" checked={gradeKey(value) === "none"}
            onChange={() => chooseGrade("none")} />
          {t("gradeUnknown")}
        </label>
        {isInvalid("gradeValue") && <p className="mt-1 text-xs text-red-700">{t("checkField")}</p>}
      </fieldset>

      {props.consentLabel !== null && (
        <label className={"flex items-start gap-2 rounded border p-3 text-sm " +
          (isInvalid("consent") ? "border-red-500 bg-red-50" : "border-zinc-200 bg-white")}>
          <input type="checkbox" required className="mt-0.5" checked={value.consent}
            onChange={(event) => onChange({ ...value, consent: event.target.checked })} />
          <span>{props.consentLabel}</span>
        </label>
      )}
    </div>
  );
}

// Turns the form into what the API expects: no empty strings for "nothing chosen".
export function signupBody(form: SignupForm) {
  return {
    ...form,
    gender: form.gender === "" ? undefined : form.gender,
    experience: form.experience === "" ? undefined : form.experience,
    club: form.club.trim() === "" ? null : form.club,
  };
}
