"use client";

// The privacy notice (KVKK). A plain summary of what the sign-up collects, why, who sees it and
// for how long. The organisers should have the final wording checked before the first edition.

import { useTranslations } from "next-intl";

export default function PrivacyView() {
  const t = useTranslations("Privacy");
  const sections = ["what", "why", "who", "public", "howLong", "rights"] as const;
  return (
    <main className="mx-auto w-full max-w-2xl p-4">
      <h1 className="mb-4 text-2xl font-semibold">{t("title")}</h1>
      {sections.map((section) => (
        <section key={section} className="mb-4">
          <h2 className="mb-1 font-semibold">{t(`${section}.title`)}</h2>
          <p className="text-zinc-700">{t(`${section}.text`)}</p>
        </section>
      ))}
    </main>
  );
}
