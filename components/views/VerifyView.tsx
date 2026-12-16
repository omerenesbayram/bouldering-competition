"use client";

// /[locale]/[year]/register/verify?token=... - opened from the link in the confirmation email.
//
// Opening the page registers nobody: the climber has to press "Confirm my sign-up". Some mail
// programs open links by themselves to scan them, and that must not complete a sign-up
// (docs/04-architecture.md, "Email").

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { ApiRequestError, sendJson } from "@/lib/api-client";
import type { SignupVerified } from "@/lib/api-types";
import { useCategoryName, useEdition } from "../edition/EditionProvider";
import ErrorMessage from "../ErrorMessage";

export default function VerifyView() {
  const t = useTranslations("Verify");
  const edition = useEdition();
  const categoryName = useCategoryName();
  const token = useSearchParams().get("token") ?? "";

  const [sending, setSending] = useState(false);
  const [result, setResult] = useState<SignupVerified | null>(null);
  const [failure, setFailure] = useState<string | null>(token === "" ? "TOKEN_INVALID" : null);

  async function confirm() {
    setSending(true);
    setFailure(null);
    try {
      setResult(await sendJson<SignupVerified>("POST", `/editions/${edition.year}/registrations/verify`, { token }));
    } catch (caught) {
      setFailure(caught instanceof ApiRequestError ? caught.code : "INTERNAL_ERROR");
    }
    setSending(false);
  }

  // The button stays only while pressing it can still work: before the first try, or after a
  // failure that may pass (no connection, a server hiccup). A bad, used or expired link stays bad.
  const canTryAgain =
    token !== "" && (failure === null || failure === "NETWORK_ERROR" || failure === "INTERNAL_ERROR");

  if (result !== null) {
    return (
      <div className="max-w-xl">
        <h1 className="mb-3 text-2xl font-semibold">{t("doneTitle")}</h1>
        <p className="mb-4 rounded border border-emerald-200 bg-emerald-50 p-4">
          {t("bib")} <span className="text-3xl font-bold">{result.bib}</span>
          <span className="ml-2 text-zinc-600">{categoryName(result.category)}</span>
        </p>
        <p className="mb-2">{t("nextStep")}</p>
        {result.minor && (
          <p className="mb-2 rounded border border-amber-200 bg-amber-50 p-3 text-amber-900">{t("bringParent")}</p>
        )}
        <p className="text-sm text-zinc-600">
          {t.rich("listHint", {
            list: (chunks) => (
              <Link href={`/${edition.year}/climbers`} className="underline">
                {chunks}
              </Link>
            ),
          })}
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-xl">
      <h1 className="mb-3 text-2xl font-semibold">{t("title")}</h1>
      {failure !== null && (
        <div className="mb-4">
          <ErrorMessage code={failure} />
          {(failure === "TOKEN_EXPIRED" || failure === "TOKEN_INVALID") && (
            <p className="mt-2 text-sm">
              <Link href={`/${edition.year}/register`} className="underline">
                {t("signUpAgain")}
              </Link>
            </p>
          )}
        </div>
      )}
      {canTryAgain && (
        <>
          <p className="mb-4">{t("intro", { edition: edition.name })}</p>
          <button type="button" onClick={confirm} disabled={sending}
            className="w-full rounded bg-zinc-900 px-4 py-3 font-medium text-white disabled:opacity-50 sm:w-auto">
            {sending ? t("confirming") : t("confirm")}
          </button>
        </>
      )}
    </div>
  );
}
