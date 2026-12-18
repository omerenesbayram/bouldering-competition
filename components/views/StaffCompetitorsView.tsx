"use client";

// /[locale]/[year]/staff/competitors - the registration desk.
//
// Staff find competitors (pending sign-ups at the top), confirm them, tick "parental consent
// received" for minors, edit details, and register people who did not sign up online. Every
// rule (who can be confirmed, ages, bibs) is checked by the API; this page shows its answers.

import { useEffect, useState, type FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ApiRequestError, sendJson } from "@/lib/api-client";
import type {
  CompetitorStatus,
  RegistrationInfo,
  SignupForm,
  StaffCompetitor,
  StaffCompetitorList,
  StaffCompetitorSaved,
} from "@/lib/api-types";
import { useApi } from "@/lib/use-api";
import { useCategoryName, useEdition } from "../edition/EditionProvider";
import ErrorMessage from "../ErrorMessage";
import Loading from "../Loading";
import SignupFields, { emptySignupForm, signupBody } from "../signup/SignupFields";
import StaffGate from "../staff/StaffGate";

// Other desks may confirm people at the same time, so the list refreshes now and then.
const DESK_REFRESH_MS = 30_000;

const STATUS_STYLES: Record<CompetitorStatus, string> = {
  pending: "bg-amber-100 text-amber-900",
  confirmed: "bg-emerald-100 text-emerald-800",
  rejected: "bg-red-100 text-red-800",
  withdrawn: "bg-zinc-200 text-zinc-700",
};

const STATUSES: CompetitorStatus[] = ["pending", "confirmed", "rejected", "withdrawn"];

// A competitor's details as form values, for the edit form.
function formFrom(competitor: StaffCompetitor): SignupForm {
  return {
    firstName: competitor.firstName,
    lastName: competitor.lastName,
    gender: competitor.gender,
    birthDate: competitor.birthDate,
    phone: competitor.phone,
    email: competitor.email,
    city: competitor.city,
    club: competitor.club ?? "",
    experience: competitor.experience,
    gradeScale: competitor.gradeScale,
    gradeValue: competitor.gradeValue,
    consent: true,
  };
}

function asError(caught: unknown): ApiRequestError {
  return caught instanceof ApiRequestError ? caught : new ApiRequestError("INTERNAL_ERROR", 0);
}

// ---------------------------------------------------------------------------------------------
// Registering someone at the desk
// ---------------------------------------------------------------------------------------------

function DeskRegistration({ info, onSaved }: { info: RegistrationInfo; onSaved: (competitor: StaffCompetitor) => void }) {
  const t = useTranslations("Desk");
  const edition = useEdition();
  const [form, setForm] = useState<SignupForm>(emptySignupForm());
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<ApiRequestError | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSending(true);
    setFailure(null);
    try {
      const saved = await sendJson<StaffCompetitorSaved>(
        "POST",
        `/editions/${edition.year}/staff/competitors`,
        signupBody(form),
      );
      setForm(emptySignupForm());
      onSaved(saved.competitor);
    } catch (caught) {
      setFailure(asError(caught));
    }
    setSending(false);
  }

  return (
    <form onSubmit={submit} className="mb-6 rounded border border-zinc-200 bg-white p-4">
      <h2 className="mb-3 text-lg font-semibold">{t("registerTitle")}</h2>
      <SignupFields
        info={info}
        value={form}
        onChange={setForm}
        invalid={failure?.code === "VALIDATION_ERROR" ? failure.fields : []}
        consentLabel={t("consentDesk")}
        idPrefix="desk-"
      />
      {failure !== null && (
        <div className="mt-3">
          <ErrorMessage code={failure.code} />
        </div>
      )}
      <button type="submit" disabled={sending}
        className="mt-3 rounded bg-zinc-900 px-4 py-2 font-medium text-white disabled:opacity-50">
        {t("register")}
      </button>
    </form>
  );
}

// ---------------------------------------------------------------------------------------------
// One competitor
// ---------------------------------------------------------------------------------------------

function CompetitorCard(props: {
  competitor: StaffCompetitor;
  info: RegistrationInfo;
  highlighted: boolean;
  onChanged: () => void;
}) {
  const { competitor, info } = props;
  const t = useTranslations("Desk");
  const tSignup = useTranslations("Signup");
  const locale = useLocale();
  const edition = useEdition();
  const categoryName = useCategoryName();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<ApiRequestError | null>(null);
  const [editing, setEditing] = useState<SignupForm | null>(null);

  // Sends a change to the API, then reloads the list.
  async function change(body: Record<string, unknown>) {
    setBusy(true);
    setFailure(null);
    try {
      await sendJson("PATCH", `/editions/${edition.year}/staff/competitors/${competitor.bib}`, body);
      setEditing(null);
      props.onChanged();
    } catch (caught) {
      setFailure(asError(caught));
    }
    setBusy(false);
  }

  function saveEdit(event: FormEvent) {
    event.preventDefault();
    if (editing === null) return;
    const { consent, ...fields } = signupBody(editing);
    void consent; // agreed when they signed up; not editable here
    void change(fields);
  }

  let grade = tSignup("gradeUnknown");
  if (competitor.gradeScale === "font" && competitor.gradeValue !== null) {
    grade = `Font ${competitor.gradeValue}`;
  } else if (competitor.gradeScale === "gym") {
    const gym = info.gymGrades.find((candidate) => candidate.code === competitor.gradeValue);
    grade = gym === undefined ? (competitor.gradeValue ?? "") : locale === "tr" ? gym.nameTr : gym.nameEn;
  }

  const needsConsent = competitor.minor && competitor.parentalConsentAt === null;
  const changes = competitor.personChanges;

  return (
    <li className={"rounded border bg-white p-3 " + (props.highlighted ? "border-emerald-500 ring-2 ring-emerald-200" : "border-zinc-200")}>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="w-12 text-xl font-bold tabular-nums">{competitor.bib}</span>
        <span className="font-semibold">
          {competitor.firstName} {competitor.lastName}
        </span>
        <span className="text-sm text-zinc-500">{categoryName(competitor.category)}</span>
        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLES[competitor.status]}`}>
          {t(`status.${competitor.status}`)}
        </span>
        {competitor.minor && (
          <span className="rounded-full bg-sky-100 px-2 py-0.5 text-xs font-medium text-sky-800">
            {t("minor", { age: competitor.age })}
          </span>
        )}
      </div>

      <dl className="mt-2 grid gap-x-4 gap-y-0.5 text-sm text-zinc-700 sm:grid-cols-2">
        <div><dt className="inline text-zinc-500">{t("born")}: </dt><dd className="inline">{competitor.birthDate} ({competitor.age})</dd></div>
        <div><dt className="inline text-zinc-500">{tSignup("phone")}: </dt><dd className="inline">{competitor.phone}</dd></div>
        <div>
          <dt className="inline text-zinc-500">{tSignup("email")}: </dt>
          <dd className="inline break-all">
            {competitor.email}
            {!competitor.emailVerified && <span className="text-zinc-500"> ({t("notVerified")})</span>}
          </dd>
        </div>
        <div><dt className="inline text-zinc-500">{tSignup("city")}: </dt><dd className="inline">{competitor.city}</dd></div>
        <div><dt className="inline text-zinc-500">{tSignup("club")}: </dt><dd className="inline">{competitor.club ?? "–"}</dd></div>
        <div><dt className="inline text-zinc-500">{tSignup("experience")}: </dt><dd className="inline">{tSignup(`experienceOption.${competitor.experience}`)}</dd></div>
        <div><dt className="inline text-zinc-500">{tSignup("grade")}: </dt><dd className="inline">{grade}</dd></div>
        <div className="text-zinc-500">
          {competitor.registeredBy === null ? t("selfSignup") : t("registeredBy", { name: competitor.registeredBy })}
          {competitor.confirmedBy !== null && ` · ${t("confirmedBy", { name: competitor.confirmedBy })}`}
        </div>
      </dl>

      {/* A returning climber typed a different name or birthday (decision 32): staff check it. */}
      {changes !== null && (
        <div className="mt-2 rounded border border-amber-200 bg-amber-50 p-2 text-sm">
          <p className="font-medium">{t("changesTitle")}</p>
          <ul className="list-disc pl-5">
            {changes.firstName !== undefined && <li>{tSignup("firstName")}: {changes.firstName}</li>}
            {changes.lastName !== undefined && <li>{tSignup("lastName")}: {changes.lastName}</li>}
            {changes.birthDate !== undefined && <li>{tSignup("birthDate")}: {changes.birthDate}</li>}
            {changes.gender !== undefined && <li>{tSignup("gender")}: {tSignup(`genderOption.${changes.gender}`)}</li>}
          </ul>
          <div className="mt-1 flex gap-2">
            <button type="button" disabled={busy} onClick={() => change({ personChanges: "apply" })} className="rounded border border-zinc-300 bg-white px-2 py-1">
              {t("applyChanges")}
            </button>
            <button type="button" disabled={busy} onClick={() => change({ personChanges: "dismiss" })} className="rounded border border-zinc-300 bg-white px-2 py-1">
              {t("dismissChanges")}
            </button>
          </div>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        {competitor.minor && (
          <label className={"flex items-center gap-2 rounded border px-2 py-1 " + (needsConsent ? "border-amber-400 bg-amber-50" : "border-zinc-300")}>
            <input type="checkbox" disabled={busy} checked={competitor.parentalConsentAt !== null}
              onChange={(event) => change({ parentalConsent: event.target.checked })} />
            {t("parentalConsent")}
          </label>
        )}
        {competitor.status !== "confirmed" && (
          <button type="button" disabled={busy || needsConsent} onClick={() => change({ status: "confirmed" })}
            title={needsConsent ? t("needsConsent") : undefined}
            className="rounded bg-emerald-700 px-3 py-1.5 font-medium text-white disabled:opacity-40">
            {t("confirm")}
          </button>
        )}
        {competitor.status !== "pending" && (
          <button type="button" disabled={busy} onClick={() => change({ status: "pending" })} className="rounded border border-zinc-300 px-3 py-1.5">
            {t("backToPending")}
          </button>
        )}
        {competitor.status !== "rejected" && (
          <button type="button" disabled={busy} onClick={() => change({ status: "rejected" })} className="rounded border border-zinc-300 px-3 py-1.5">
            {t("reject")}
          </button>
        )}
        {competitor.status !== "withdrawn" && (
          <button type="button" disabled={busy} onClick={() => change({ status: "withdrawn" })} className="rounded border border-zinc-300 px-3 py-1.5">
            {t("withdraw")}
          </button>
        )}
        <button type="button" onClick={() => setEditing(editing === null ? formFrom(competitor) : null)} className="ml-auto underline">
          {editing === null ? t("edit") : t("cancel")}
        </button>
      </div>

      {failure !== null && failure.code !== "VALIDATION_ERROR" && (
        <div className="mt-2">
          <ErrorMessage code={failure.code} />
        </div>
      )}

      {editing !== null && (
        <form onSubmit={saveEdit} className="mt-3 border-t border-zinc-200 pt-3">
          <SignupFields
            info={info}
            value={editing}
            onChange={setEditing}
            invalid={failure?.code === "VALIDATION_ERROR" ? failure.fields : []}
            consentLabel={null}
            idPrefix={`edit-${competitor.bib}-`}
          />
          <p className="mt-2 text-xs text-zinc-500">{t("editHint")}</p>
          <button type="submit" disabled={busy} className="mt-2 rounded bg-zinc-900 px-4 py-2 font-medium text-white disabled:opacity-50">
            {t("save")}
          </button>
        </form>
      )}
    </li>
  );
}

// ---------------------------------------------------------------------------------------------
// The page
// ---------------------------------------------------------------------------------------------

function Desk() {
  const t = useTranslations("Desk");
  const edition = useEdition();
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState(""); // `search`, after the staff member stops typing
  const [status, setStatus] = useState<CompetitorStatus | "">("");
  const [registering, setRegistering] = useState(false);
  const [justRegistered, setJustRegistered] = useState<StaffCompetitor | null>(null);

  // Wait until typing pauses for a moment before asking the API, instead of on every key.
  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const params = new URLSearchParams();
  if (query !== "") params.set("search", query);
  if (status !== "") params.set("status", status);
  const path = `/editions/${edition.year}/staff/competitors?${params.toString()}`;

  const list = useApi<StaffCompetitorList>(path, DESK_REFRESH_MS);
  const info = useApi<RegistrationInfo>(`/editions/${edition.year}/registration`);

  if (info.data === undefined || (list.data === undefined && list.loading)) {
    if (info.error !== undefined) return <ErrorMessage code={info.error.code} />;
    return <Loading />;
  }

  const data = list.data;

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <button type="button" onClick={() => setRegistering(!registering)}
          className="ml-auto rounded bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white">
          {registering ? t("cancel") : t("registerButton")}
        </button>
      </div>

      {justRegistered !== null && (
        <p role="status" className="mb-3 rounded border border-emerald-200 bg-emerald-50 p-3">
          {t("registered", { bib: justRegistered.bib, name: `${justRegistered.firstName} ${justRegistered.lastName}` })}
        </p>
      )}

      {registering && (
        <DeskRegistration
          info={info.data}
          onSaved={(competitor) => {
            setJustRegistered(competitor);
            setRegistering(false);
            setSearch(String(competitor.bib));
            list.reload();
          }}
        />
      )}

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input type="search" value={search} onChange={(event) => setSearch(event.target.value)}
          placeholder={t("search")} aria-label={t("search")}
          className="w-full max-w-xs rounded border border-zinc-300 bg-white px-3 py-1.5 text-sm" />
        <select value={status} onChange={(event) => setStatus(event.target.value as CompetitorStatus | "")}
          aria-label={t("statusFilter")} className="rounded border border-zinc-300 bg-white px-2 py-1.5 text-sm">
          <option value="">{t("allStatuses")}</option>
          {STATUSES.map((option) => (
            <option key={option} value={option}>
              {t(`status.${option}`)} {data !== undefined ? `(${data.counts[option]})` : ""}
            </option>
          ))}
        </select>
      </div>

      {list.error !== undefined && <ErrorMessage code={list.error.code} />}

      {data !== undefined && (
        <>
          <p className="mb-2 text-sm text-zinc-500">{t("ageNote", { date: data.ageReferenceDate })}</p>
          {data.competitors.length === 0 ? (
            <p className="text-zinc-500">{t("empty")}</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {data.competitors.map((competitor) => (
                <CompetitorCard
                  key={competitor.bib}
                  competitor={competitor}
                  info={info.data!}
                  highlighted={justRegistered?.bib === competitor.bib}
                  onChanged={list.reload}
                />
              ))}
            </ul>
          )}
        </>
      )}
    </>
  );
}

export default function StaffCompetitorsView() {
  return (
    <StaffGate>
      <Desk />
    </StaffGate>
  );
}
