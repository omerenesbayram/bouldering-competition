"use client";

// The edition's home page: the overall ranking per category. Finalists first, then
// semi-finalists, then everyone else by open-round rank (computed by the API).

import { useTranslations } from "next-intl";
import type { OverallLeaderboard } from "@/lib/api-types";
import { canChange, LIVE_REFRESH_MS, useApi } from "@/lib/use-api";
import CategoryTabs, { useSelectedCategory } from "../CategoryTabs";
import { useEdition } from "../edition/EditionProvider";
import ErrorMessage from "../ErrorMessage";
import Loading from "../Loading";
import { ClimberLink, ResultsNotice } from "../results";

export default function OverallView() {
  const t = useTranslations("Overall");
  const tRound = useTranslations("Round");
  const edition = useEdition();
  const category = useSelectedCategory();

  // Refresh while any round's results can change.
  const anyRoundChanging = edition.rounds.some((round) => canChange(round.status));
  const { data, error, loading } = useApi<OverallLeaderboard>(
    `/editions/${edition.year}/leaderboard`,
    anyRoundChanging ? LIVE_REFRESH_MS : null,
  );

  const entries = data?.categories.find((entry) => entry.code === category)?.entries ?? [];

  return (
    <>
      <h1 className="mb-3 text-2xl font-semibold">{t("title")}</h1>
      <CategoryTabs />
      {loading && <Loading />}
      {data === undefined && error !== undefined && <ErrorMessage code={error.code} />}
      {data !== undefined && (
        <>
          <ResultsNotice provisional={data.provisional} refreshError={error} />
          {entries.length === 0 ? (
            <p className="text-zinc-500">{t("empty")}</p>
          ) : (
            <table className="w-full border-collapse bg-white text-sm">
              <thead>
                <tr className="border-b text-left text-xs uppercase text-zinc-500">
                  <th className="w-12 p-2">{t("rank")}</th>
                  <th className="p-2">{t("climber")}</th>
                  <th className="hidden p-2 sm:table-cell">{t("club")}</th>
                  <th className="p-2">{t("reached")}</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((entry) => (
                  <tr key={entry.climber.bib} className="border-b border-zinc-100">
                    <td className="p-2 font-semibold tabular-nums">{entry.rank}</td>
                    <td className="p-2">
                      <ClimberLink climber={entry.climber} />
                    </td>
                    <td className="hidden p-2 text-zinc-600 sm:table-cell">{entry.climber.club ?? ""}</td>
                    <td className="p-2 text-zinc-600">{tRound(`name.${entry.lastRound}`)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </>
  );
}
