"use client";

// The public sign-up form (/[locale]/[year]/register), then "check your email".
//
// Sending the form registers nothing yet: the API emails a link, and the climber is registered
// only when they open it and press "Confirm my sign-up" (VerifyView). The answer is the same
// whether or not the email is already registered, so this page never shows that either.

import { useState, type FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { ApiRequestError, sendJson } from "@/lib/api-client";
import type { RegistrationInfo, SignupForm } from "@/lib/api-types";
import { formatDateTime } from "@/lib/format";
import { useApi } from "@/lib/use-api";
import { useEdition } from "../edition/EditionProvider";
import ErrorMessage from "../ErrorMessage";
import Loading from "../Loading";
import SignupFields, { emptySignupForm, signupBody } from "../signup/SignupFields";

export default function RegisterView() {
  const t = useTranslations("Signup");
  const locale = useLocale();
  const edition = useEdition();
  const { data: info, error, loading } = useApi<RegistrationInfo>(`/editions/${edition.year}/registration`);

  const [form, setForm] = useState<SignupForm>(emptySignupForm());
  const [website, setWebsite] = useState(""); // the honeypot; people never see it
  const [sending, setSending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [failure, setFailure] = useState<ApiRequestError | null>(null);

  if (loading) {
    return <Loading />;
  }
  if (info === undefined) {
    return <ErrorMessage code={error?.code ?? "INTERNAL_ERROR"} />;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSending(true);
    setFailure(null);
    try {
      await sendJson("POST", `/editions/${edition.year}/registrations`, {
        ...signupBody(form),
        locale,
        website,
      });
      setSentTo(form.email.trim());
      window.scrollTo(0, 0);
    } catch (caught) {
      setFailure(caught instanceof ApiRequestError ? caught : new ApiRequestError("INTERNAL_ERROR", 0));
    }
    setSending(false);
  }

  // After sending: "check your email".
  if (sentTo !== null) {
    return (
      <div className="max-w-xl">
        <h1 className="mb-3 text-2xl font-semibold">{t("checkEmailTitle")}</h1>
        <p className="mb-2">{t("checkEmailText", { email: sentTo })}</p>
        <p className="mb-4 text-sm text-zinc-600">{t("checkEmailHint")}</p>
        <button type="button" className="text-sm underline" onClick={() => setSentTo(null)}>
          {t("checkEmailAgain")}
        </button>
      </div>
    );
  }

  if (!info.open) {
    return (
      <div className="max-w-xl">
        <h1 className="mb-3 text-2xl font-semibold">{t("title")}</h1>
        <p className="rounded border border-zinc-200 bg-white p-3">
          {info.opensAt !== null && new Date(info.opensAt) > new Date()
            ? t("notOpenYet", { date: formatDateTime(locale, info.opensAt) })
            : t("closed")}
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="max-w-xl">
      <h1 className="mb-1 text-2xl font-semibold">{t("title")}</h1>
      <p className="mb-3 text-zinc-600">{info.name}</p>
      {info.closesAt !== null && (
        <p className="mb-3 text-sm text-zinc-600">{t("closesAt", { date: formatDateTime(locale, info.closesAt) })}</p>
      )}

      {/* Minors are told up front (decision I). */}
      <div className="mb-4 rounded border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
        <p>{t("ageRules", { minimum: info.minimumAge, adult: info.adultAge })}</p>
      </div>

      <SignupFields
        info={info}
        value={form}
        onChange={setForm}
        invalid={failure?.code === "VALIDATION_ERROR" ? failure.fields : []}
        consentLabel={t.rich("consentPublic", {
          privacy: (chunks) => (
            <Link href="/privacy" target="_blank" className="underline">
              {chunks}
            </Link>
          ),
        })}
      />

      {/* The honeypot: hidden from people (and screen readers), but bots fill in every field. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 overflow-hidden">
        <label>
          Website
          <input tabIndex={-1} autoComplete="off" value={website} onChange={(event) => setWebsite(event.target.value)} />
        </label>
      </div>

      {failure !== null && (
        <div className="mt-4">
          <ErrorMessage code={failure.code} />
        </div>
      )}

      <button type="submit" disabled={sending}
        className="mt-4 w-full rounded bg-zinc-900 px-4 py-3 font-medium text-white disabled:opacity-50 sm:w-auto">
        {sending ? t("sending") : t("submit")}
      </button>
    </form>
  );
}
