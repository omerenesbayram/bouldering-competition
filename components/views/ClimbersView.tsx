"use client";

// The registered climbers list: every confirmed climber of the edition, per category, with a
// search box (by name, bib or club). Pending sign-ups are not shown - the API leaves them out.

import { useState } from "react";
import { useTranslations } from "next-intl";
import type { CompetitorList } from "@/lib/api-types";
import { useApi } from "@/lib/use-api";
import CategoryTabs, { useSelectedCategory } from "../CategoryTabs";
import { useEdition } from "../edition/EditionProvider";
import ErrorMessage from "../ErrorMessage";
import Loading from "../Loading";
import { ClimberLink } from "../results";

// The list changes only when staff confirm a sign-up, so a refresh every minute is plenty.
const CLIMBERS_REFRESH_MS = 60_000;

export default function ClimbersView() {
  const t = useTranslations("Climbers");
  const edition = useEdition();
  const category = useSelectedCategory();
  const [search, setSearch] = useState("");

  const { data, error, loading } = useApi<CompetitorList>(
    `/editions/${edition.year}/competitors`,
    edition.status === "active" ? CLIMBERS_REFRESH_MS : null,
  );

  const all = data?.categories.find((entry) => entry.code === category)?.climbers ?? [];

  // Case-insensitive search, in the page's language rules (Turkish İ/i, I/ı).
  const query = search.trim().toLocaleLowerCase();
  const shown = all.filter((climber) => {
    if (query === "") {
      return true;
    }
    const text = `${climber.firstName} ${climber.lastName} ${climber.bib} ${climber.club ?? ""}`;
    return text.toLocaleLowerCase().includes(query);
  });

  return (
    <>
      <h1 className="mb-3 text-2xl font-semibold">{t("title")}</h1>
      <CategoryTabs />
      {loading && <Loading />}
      {data === undefined && error !== undefined && <ErrorMessage code={error.code} />}
      {data !== undefined && (
        <>
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t("search")}
              aria-label={t("search")}
              className="w-full max-w-xs rounded border border-zinc-300 bg-white px-3 py-1.5 text-sm"
            />
            <span className="text-sm text-zinc-500">{t("count", { count: all.length })}</span>
          </div>
          {shown.length === 0 ? (
            <p className="text-zinc-500">{query === "" ? t("empty") : t("noMatch")}</p>
          ) : (
            <table className="w-full border-collapse bg-white text-sm">
              <thead>
                <tr className="border-b text-left text-xs uppercase text-zinc-500">
                  <th className="p-2">{t("climber")}</th>
                  <th className="p-2">{t("club")}</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((climber) => (
                  <tr key={climber.bib} className="border-b border-zinc-100">
                    <td className="p-2">
                      <ClimberLink climber={climber} />
                    </td>
                    <td className="p-2 text-zinc-600">{climber.club ?? ""}</td>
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
