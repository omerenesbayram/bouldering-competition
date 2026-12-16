"use client";

// One round: its leaderboard and its boulders, per category. Refreshes every few seconds while
// the round's results can change.

import { useParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import type { RoundBoulders, RoundKind, RoundLeaderboard } from "@/lib/api-types";
import { formatDateTime, formatPoints } from "@/lib/format";
import { canChange, LIVE_REFRESH_MS, useApi } from "@/lib/use-api";
import CategoryTabs, { useSelectedCategory } from "../CategoryTabs";
import { useEdition } from "../edition/EditionProvider";
import ErrorMessage from "../ErrorMessage";
import Loading from "../Loading";
import { BoulderLink, ClimberLink, Points, ResultsNotice } from "../results";
import StatusBadge from "../StatusBadge";

const KINDS: RoundKind[] = ["open", "semi", "final"];

// Reads the round from the address (/rounds/open). An unknown round shows "round not found".
export default function RoundView() {
  const params = useParams<{ kind: string }>();
  const kind = KINDS.find((candidate) => candidate === params.kind);
  if (kind === undefined) {
    return <ErrorMessage code="ROUND_NOT_FOUND" />;
  }
  return <RoundContent kind={kind} />;
}

function RoundContent({ kind }: { kind: RoundKind }) {
  const t = useTranslations("Round");
  const locale = useLocale();
  const edition = useEdition();
  const category = useSelectedCategory();

  const round = edition.rounds.find((candidate) => candidate.kind === kind);
  const refreshMs = round !== undefined && canChange(round.status) ? LIVE_REFRESH_MS : null;
  // Both requests are skipped (null) when the edition has no such round.
  const base = round === undefined ? null : `/editions/${edition.year}/rounds/${kind}`;
  const leaderboard = useApi<RoundLeaderboard>(base === null ? null : `${base}/leaderboard`, refreshMs);
  const boulders = useApi<RoundBoulders>(base === null ? null : `${base}/boulders`, refreshMs);

  if (round === undefined) {
    return <ErrorMessage code="ROUND_NOT_FOUND" />;
  }

  const entries = leaderboard.data?.categories.find((entry) => entry.code === category)?.entries ?? [];
  const boulderStats = boulders.data?.categories.find((entry) => entry.code === category)?.boulders ?? [];
  const isOpen = kind === "open";

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">{t(`name.${kind}`)}</h1>
        <StatusBadge status={round.status} />
      </div>
      {round.startsAt !== null && (
        <p className="mb-2 text-sm text-zinc-600">
          {formatDateTime(locale, round.startsAt)}
          {round.endsAt !== null && ` – ${formatDateTime(locale, round.endsAt)}`}
        </p>
      )}
      {isOpen && round.potPoints !== null && round.flashBonusMultiplier !== null && (
        // The site should explain the open round's scoring (docs/03-scoring.md).
        <div className="mb-4 rounded bg-white p-3 text-sm text-zinc-700 shadow-sm">
          <p>
            {t("openExplanation", {
              pot: formatPoints(locale, round.potPoints),
              multiplier: formatPoints(locale, round.flashBonusMultiplier),
            })}
          </p>
          <p className="mt-1">{t("openScoresDrop")}</p>
        </div>
      )}

      <CategoryTabs />

      {leaderboard.loading && <Loading />}
      {leaderboard.data === undefined && leaderboard.error !== undefined && (
        <ErrorMessage code={leaderboard.error.code} />
      )}
      {leaderboard.data !== undefined && (
        <>
          {/* "Provisional" only means something once there are results to show. */}
          <ResultsNotice provisional={leaderboard.data.provisional && entries.length > 0} refreshError={leaderboard.error} />
          {entries.length === 0 ? (
            <p className="text-zinc-500">{t("noClimbers")}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse bg-white text-sm">
                <thead>
                  <tr className="border-b text-left text-xs uppercase text-zinc-500">
                    <th className="w-12 p-2">{t("rank")}</th>
                    <th className="p-2">{t("climber")}</th>
                    <th className="p-2 text-right">{t("points")}</th>
                    <th className="p-2 text-right">{t("tops")}</th>
                    {isOpen ? (
                      <th className="p-2 text-right">{t("flashes")}</th>
                    ) : (
                      <>
                        <th className="p-2 text-right">{t("zones")}</th>
                        <th className="hidden p-2 text-right sm:table-cell">{t("attemptsToTopsZones")}</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {entries.map((entry) => (
                    <tr
                      key={entry.climber.bib}
                      className={"border-b border-zinc-100 " + (entry.advanced ? "bg-emerald-50/60" : "")}
                    >
                      <td className="p-2 font-semibold tabular-nums">{entry.rank}</td>
                      <td className="p-2">
                        <ClimberLink climber={entry.climber} />
                        {/* On phones the green row is enough; the label needs room. */}
                        {entry.advanced && (
                          <span className="ml-2 hidden whitespace-nowrap rounded bg-emerald-100 px-1.5 py-0.5 text-xs text-emerald-800 sm:inline">
                            {leaderboard.data!.provisional ? t("wouldAdvance") : t("advanced")}
                          </span>
                        )}
                      </td>
                      <td className="p-2 text-right font-semibold">
                        <Points value={entry.score} />
                      </td>
                      <td className="p-2 text-right tabular-nums">{entry.tops}</td>
                      {isOpen ? (
                        <td className="p-2 text-right tabular-nums">{entry.flashes}</td>
                      ) : (
                        <>
                          <td className="p-2 text-right tabular-nums">{entry.zones}</td>
                          <td className="hidden p-2 text-right tabular-nums text-zinc-600 sm:table-cell">
                            {entry.topAttempts} / {entry.zoneAttempts}
                          </td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      <h2 className="mt-8 mb-3 text-xl font-semibold">{t("boulders")}</h2>
      {boulders.loading && <Loading />}
      {boulders.data === undefined && boulders.error !== undefined && <ErrorMessage code={boulders.error.code} />}
      {boulders.data !== undefined && boulderStats.length === 0 && <p className="text-zinc-500">{t("noBoulders")}</p>}
      {boulderStats.length > 0 && (
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4">
          {boulderStats.map((boulder) => (
            <li key={boulder.label} className="rounded bg-white p-3 text-sm shadow-sm">
              <BoulderLink label={boulder.label} color={boulder.color} />
              <p className="mt-1 text-zinc-600">
                {t("topsCount", { count: boulder.tops })}
                {isOpen ? ` · ${t("flashesCount", { count: boulder.flashes })}` : ` · ${t("zonesCount", { count: boulder.zones ?? 0 })}`}
              </p>
              {boulder.value !== null && (
                <p className="mt-1 font-semibold">
                  {t("value")}: <Points value={boulder.value} />
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
