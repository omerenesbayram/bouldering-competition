"use client";

import { useTranslations } from "next-intl";

export default function Loading() {
  const t = useTranslations("Common");
  return (
    <p role="status" className="p-4 text-zinc-500">
      {t("loading")}
    </p>
  );
}
