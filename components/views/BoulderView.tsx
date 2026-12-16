"use client";

// One boulder's page: its round, how many climbers topped (and flashed or zoned) it, what a top
// is worth right now (open round), and every climber's result on it.

import { useParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import type { BoulderDetail } from "@/lib/api-types";
import { formatPoints } from "@/lib/format";
import { canChange, LIVE_REFRESH_MS, useApi } from "@/lib/use-api";
import { useCategoryName, useEdition } from "../edition/EditionProvider";
import ErrorMessage from "../ErrorMessage";
import Loading from "../Loading";
import { ClimberLink, HoldColor, Points, ResultBadge, ResultsNotice } from "../results";
import StatusBadge from "../StatusBadge";

// Reads the boulder's label from the address (/boulders/O-12). Next.js gives it still
// URL-encoded (a space as %20), so it is decoded once here. The API answers BOULDER_NOT_FOUND
// for an unknown one.
export default function BoulderView() {
  const params = useParams<{ label: string }>();
  // decodeURIComponent throws on a malformed address (a stray "%", say). Use the label as it is
  // then: the API answers BOULDER_NOT_FOUND, which the page shows as a message.
  let label = params.label;
  try {
    label = decodeURIComponent(params.label);
  } catch {
    // Keep the raw label.
  }
  return <BoulderContent label={label} />;
}

function BoulderContent({ label }: { label: string }) {
  const t = useTranslations("Boulder");
  const tRound = useTranslations("Round");
  const locale = useLocale();
  const edition = useEdition();
  const categoryName = useCategoryName();

  // The boulder's round is only known from the answer, so refresh while any round's results can
  // change (the edition itself refreshes, so this stops once every round is finalized).
  const anyRoundChanging = edition.rounds.some((round) => canChange(round.status));
  const { data, error, loading } = useApi<BoulderDetail>(
    `/editions/${edition.year}/boulders/${encodeURIComponent(label)}`,
    anyRoundChanging ? LIVE_REFRESH_MS : null,
  );

  if (loading) {
    return <Loading />;
  }
  if (data === undefined) {
    return <ErrorMessage code={error?.code ?? "INTERNAL_ERROR"} />;
  }

  const isOpen = data.round.kind === "open";

  return (
    <>
      <div className="mb-1 flex flex-wrap items-center gap-3">
        <h1 className="flex items-center gap-2 text-2xl font-semibold">
          <HoldColor color={data.color} />
          {t("title", { label: data.label })}
        </h1>
        <StatusBadge status={data.round.status} />
      </div>
      <p className="mb-4 text-zinc-600">
        <Link href={`/${edition.year}/rounds/${data.round.kind}`} className="hover:underline">
          {tRound(`name.${data.round.kind}`)}
        </Link>
        {data.category !== null && ` · ${categoryName(data.category)}`}
      </p>
      {/* Results (and an open-round top's value) can still change until the round is finalized. */}
      <ResultsNotice provisional={canChange(data.round.status)} refreshError={error} />

      {data.categories.map((category) => (
        <section key={category.code} className="mb-6 rounded bg-white p-4 shadow-sm">
          {/* Open-round boulders are climbed by every category: one section each. */}
          {isOpen && <h2 className="mb-2 text-lg font-semibold">{categoryName(category.code)}</h2>}
          <p className="mb-3 text-sm text-zinc-700">
            {tRound("topsCount", { count: category.tops })}
            {isOpen
              ? ` · ${tRound("flashesCount", { count: category.flashes })}`
              : ` · ${tRound("zonesCount", { count: category.zones ?? 0 })}`}
            {category.value !== null && (
              <>
                {" · "}
                <span className="font-semibold">
                  {t("valueNow", { points: formatPoints(locale, category.value) })}
                </span>
              </>
            )}
          </p>
          {category.results.length === 0 ? (
            <p className="text-sm text-zinc-500">{isOpen ? t("noTops") : t("noResults")}</p>
          ) : (
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b text-left text-xs uppercase text-zinc-500">
                  <th className="p-2">{tRound("climber")}</th>
                  <th className="p-2">{t("result")}</th>
                  <th className="p-2 text-right">{tRound("points")}</th>
                </tr>
              </thead>
              <tbody>
                {category.results.map((result) => (
                  <tr key={result.climber.bib} className="border-b border-zinc-100">
                    <td className="p-2">
                      <ClimberLink climber={result.climber} />
                    </td>
                    <td className="p-2">
                      <ResultBadge
                        round={data.round.kind}
                        result={result.result}
                        attempts={result.attempts}
                        zoneAttempt={result.zoneAttempt}
                        topAttempt={result.topAttempt}
                      />
                    </td>
                    <td className="p-2 text-right">
                      <Points value={result.points} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      ))}
    </>
  );
}
