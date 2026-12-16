"use client";

// One climber's page: who they are, and for every round they climbed in, their rank, score and
// their result on each boulder.

import { useParams } from "next/navigation";
import { useTranslations } from "next-intl";
import type { CompetitorDetail } from "@/lib/api-types";
import { canChange, LIVE_REFRESH_MS, useApi } from "@/lib/use-api";
import { useCategoryName, useEdition } from "../edition/EditionProvider";
import ErrorMessage from "../ErrorMessage";
import Loading from "../Loading";
import { BoulderLink, Points, ResultBadge, ResultsNotice } from "../results";
import StatusBadge from "../StatusBadge";

// Reads the bib number from the address (/climbers/42). The API answers COMPETITOR_NOT_FOUND
// for an unknown one.
export default function ClimberView() {
  const params = useParams<{ bib: string }>();
  return <ClimberContent bib={params.bib} />;
}

function ClimberContent({ bib }: { bib: string }) {
  const t = useTranslations("Climber");
  const tRound = useTranslations("Round");
  const edition = useEdition();
  const categoryName = useCategoryName();

  const anyRoundChanging = edition.rounds.some((round) => canChange(round.status));
  const { data, error, loading } = useApi<CompetitorDetail>(
    `/editions/${edition.year}/competitors/${encodeURIComponent(bib)}`,
    anyRoundChanging ? LIVE_REFRESH_MS : null,
  );

  if (loading) {
    return <Loading />;
  }
  if (data === undefined) {
    return <ErrorMessage code={error?.code ?? "INTERNAL_ERROR"} />;
  }

  const { climber } = data;

  return (
    <>
      <h1 className="text-2xl font-semibold">
        {climber.firstName} {climber.lastName}
      </h1>
      <p className="mb-4 text-zinc-600">
        #{climber.bib} · {categoryName(climber.category)}
        {climber.club !== null && ` · ${climber.club}`}
      </p>
      <ResultsNotice provisional={false} refreshError={error} />

      {data.rounds.length === 0 && <p className="text-zinc-500">{t("noResults")}</p>}

      {data.rounds.map((round) => (
        <section key={round.kind} className="mb-6 rounded bg-white p-4 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <h2 className="text-lg font-semibold">{tRound(`name.${round.kind}`)}</h2>
            <StatusBadge status={round.status} />
          </div>
          <dl className="mb-3 flex flex-wrap gap-x-6 gap-y-1 text-sm">
            <div>
              <dt className="inline text-zinc-500">{tRound("rank")}: </dt>
              <dd className="inline font-semibold">{round.rank}</dd>
            </div>
            <div>
              <dt className="inline text-zinc-500">{tRound("points")}: </dt>
              <dd className="inline font-semibold">
                <Points value={round.score} />
              </dd>
            </div>
            <div>
              <dt className="inline text-zinc-500">{tRound("tops")}: </dt>
              <dd className="inline">{round.tops}</dd>
            </div>
            {round.kind === "open" ? (
              <div>
                <dt className="inline text-zinc-500">{tRound("flashes")}: </dt>
                <dd className="inline">{round.flashes}</dd>
              </div>
            ) : (
              <div>
                <dt className="inline text-zinc-500">{tRound("zones")}: </dt>
                <dd className="inline">{round.zones}</dd>
              </div>
            )}
            {/* A <dl> may only hold <div>, <dt> and <dd>, so the badge is a <dd> too; its <dt>
                is for screen readers only. */}
            {round.advanced && (
              <div>
                <dt className="sr-only">{tRound("advancedLabel")}</dt>
                <dd className="inline rounded bg-emerald-100 px-1.5 py-0.5 text-xs text-emerald-800">
                  {round.provisional ? tRound("wouldAdvance") : tRound("advanced")}
                </dd>
              </div>
            )}
          </dl>
          {round.provisional && <p className="mb-2 text-xs text-zinc-500">{t("provisional")}</p>}
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b text-left text-xs uppercase text-zinc-500">
                <th className="p-2">{t("boulder")}</th>
                <th className="p-2">{t("result")}</th>
                <th className="p-2 text-right">{tRound("points")}</th>
              </tr>
            </thead>
            <tbody>
              {round.boulders.map((boulder) => (
                <tr key={boulder.label} className="border-b border-zinc-100">
                  <td className="p-2">
                    <BoulderLink label={boulder.label} color={boulder.color} />
                  </td>
                  <td className="p-2">
                    <ResultBadge
                      round={round.kind}
                      result={boulder.result}
                      attempts={boulder.attempts}
                      zoneAttempt={boulder.zoneAttempt}
                      topAttempt={boulder.topAttempt}
                    />
                  </td>
                  <td className="p-2 text-right">
                    <Points value={boulder.points} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </>
  );
}
