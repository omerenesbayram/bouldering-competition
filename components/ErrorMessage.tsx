"use client";

// Shows an API error code (e.g. COMPETITOR_NOT_FOUND) as a sentence in the page's language.
// Codes without a translation fall back to a generic message, so a new API error never shows a
// raw code to visitors.

import { useTranslations } from "next-intl";

export default function ErrorMessage({ code }: { code: string }) {
  const t = useTranslations("Errors");
  const message = t.has(code) ? t(code) : t("INTERNAL_ERROR");
  return (
    <p role="alert" className="rounded border border-red-200 bg-red-50 p-3 text-red-800">
      {message}
    </p>
  );
}
