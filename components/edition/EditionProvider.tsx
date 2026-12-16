"use client";

// Loads the edition in the URL (/[locale]/[year]/...) once for every page under it, and shares
// it through React context: its name, categories and rounds with their status. Pages use it to
// name categories and to know whether a round is live (and so whether to keep refreshing).
//
// It also draws the edition's navigation bar, and shows a "not found" message for a year that
// has no published edition.

import { createContext, useContext, useState, type ReactNode } from "react";
import { useParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import type { CategoryInfo, EditionDetail, RoundKind } from "@/lib/api-types";
import { useApi } from "@/lib/use-api";
import EditionNav from "./EditionNav";
import ErrorMessage from "../ErrorMessage";
import Loading from "../Loading";

const EditionContext = createContext<EditionDetail | null>(null);

// For pages: the current edition. Only usable below <EditionProvider>, which renders its
// children only once the edition has loaded - so this never returns null there.
export function useEdition(): EditionDetail {
  const edition = useContext(EditionContext);
  if (edition === null) {
    throw new Error("useEdition() must be used inside <EditionProvider>.");
  }
  return edition;
}

// The category's name in the page's language.
export function useCategoryName(): (category: CategoryInfo | string) => string {
  const edition = useEdition();
  const locale = useLocale();
  return (category) => {
    const info =
      typeof category === "string"
        ? edition.categories.find((candidate) => candidate.code === category)
        : category;
    if (info === undefined) {
      return String(category);
    }
    return locale === "tr" ? info.nameTr : info.nameEn;
  };
}

// The status of one round, or undefined if the edition has no such round.
export function useRoundStatus(kind: RoundKind) {
  const edition = useEdition();
  return edition.rounds.find((candidate) => candidate.kind === kind)?.status;
}

// Until the edition is finalized, check it every 30 seconds, so the pages notice a round going
// live (and start refreshing their results) without a reload. A finalized edition cannot change.
const EDITION_REFRESH_MS = 30_000;

export default function EditionProvider({ children }: { children: ReactNode }) {
  const t = useTranslations("Edition");
  const params = useParams<{ year: string }>();
  const year = params.year;

  // Whether the edition we last received was finalized. It has to be kept in state: useApi needs
  // the refresh interval before the answer that decides it is known.
  const [finalized, setFinalized] = useState(false);
  const { data, error, loading } = useApi<EditionDetail>(
    `/editions/${year}`,
    finalized ? null : EDITION_REFRESH_MS,
  );
  // React's way to update state from what this render received (not in an effect): it re-renders
  // at once with the new value. While another year loads, data is undefined, so polling resumes.
  const isFinalized = data?.status === "finalized";
  if (isFinalized !== finalized) {
    setFinalized(isFinalized);
  }

  if (data === undefined) {
    if (loading) {
      return <Loading />;
    }
    return (
      <main className="mx-auto w-full max-w-4xl p-4">
        <ErrorMessage code={error?.code ?? "INTERNAL_ERROR"} />
        {error?.code === "EDITION_NOT_FOUND" && (
          <p className="mt-2 text-zinc-600">
            {/* t.rich turns <home>...</home> in the text into a link. */}
            {t.rich("tryAnotherYear", {
              home: (chunks) => (
                <Link href="/" className="underline">
                  {chunks}
                </Link>
              ),
            })}
          </p>
        )}
      </main>
    );
  }

  return (
    <EditionContext.Provider value={data}>
      <EditionNav edition={data} />
      <main className="mx-auto w-full max-w-4xl flex-1 p-4">{children}</main>
    </EditionContext.Provider>
  );
}
