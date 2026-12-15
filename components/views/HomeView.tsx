"use client";

// The home page (/[locale]). It sends visitors straight to the current edition's overall
// leaderboard. If no edition is marked current (between seasons, say), it lists every
// published edition instead.

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import type { EditionList } from "@/lib/api-types";
import { useApi } from "@/lib/use-api";
import ErrorMessage from "../ErrorMessage";
import Loading from "../Loading";

export default function HomeView() {
  const t = useTranslations("Home");
  const router = useRouter();
  const { data, error, loading } = useApi<EditionList>("/editions");

  const current = data?.editions.find((edition) => edition.isCurrent);

  useEffect(() => {
    if (current !== undefined) {
      // replace, not push: the back button should not return to this in-between page.
      router.replace(`/${current.year}`);
    }
  }, [current, router]);

  if (loading || current !== undefined) {
    return <Loading />;
  }
  if (data === undefined) {
    return <ErrorMessage code={error?.code ?? "INTERNAL_ERROR"} />;
  }

  return (
    <main className="mx-auto w-full max-w-4xl p-4">
      <h1 className="mb-4 text-2xl font-semibold">{t("title")}</h1>
      {data.editions.length === 0 ? (
        <p className="text-zinc-600">{t("noEditions")}</p>
      ) : (
        <ul className="space-y-2">
          {data.editions.map((edition) => (
            <li key={edition.year}>
              <Link href={`/${edition.year}`} className="font-medium hover:underline">
                {edition.name}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
