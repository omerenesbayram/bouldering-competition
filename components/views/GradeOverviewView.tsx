"use client";

// /[locale]/[year]/staff/grades - how many climbers chose each grade, per category, so route
// setters can set boulders that fit the field (decision N).

import { useLocale, useTranslations } from "next-intl";
import type { GradeOverview } from "@/lib/api-types";
import { useApi } from "@/lib/use-api";
import CategoryTabs, { useSelectedCategory } from "../CategoryTabs";
import { useEdition } from "../edition/EditionProvider";
import ErrorMessage from "../ErrorMessage";
import Loading from "../Loading";
import StaffGate from "../staff/StaffGate";

// One row: a label, a bar as long as the share of climbers, and the count.
function CountRow({ label, count, total, swatch }: { label: string; count: number; total: number; swatch?: string }) {
  const percent = total === 0 ? 0 : Math.round((count / total) * 100);
  return (
    <tr className="border-b border-zinc-100">
      <td className="w-32 p-2">
        <span className="flex items-center gap-1.5">
          {swatch !== undefined && (
            <span className="size-3 rounded-full border border-black/20" style={{ backgroundColor: swatch }} />
          )}
          {label}
        </span>
      </td>
      <td className="p-2">
        <div className="h-3 rounded bg-zinc-800" style={{ width: `${percent}%`, minWidth: count > 0 ? "0.25rem" : 0 }} />
      </td>
      <td className="w-20 p-2 text-right tabular-nums">
        {count} <span className="text-xs text-zinc-500">({percent}%)</span>
      </td>
    </tr>
  );
}

function Overview() {
  const t = useTranslations("Grades");
  const locale = useLocale();
  const edition = useEdition();
  const category = useSelectedCategory();
  const { data, error, loading } = useApi<GradeOverview>(`/editions/${edition.year}/staff/grade-overview`);

  if (loading) return <Loading />;
  if (data === undefined) return <ErrorMessage code={error?.code ?? "INTERNAL_ERROR"} />;

  const entry = data.categories.find((candidate) => candidate.code === category);
  if (entry === undefined) return null;

  return (
    <>
      <p className="mb-3 text-sm text-zinc-600">{t("counted", { count: entry.climbers })}</p>
      <div className="grid gap-6 md:grid-cols-2">
        <section>
          <h2 className="mb-2 font-semibold">{t("font")}</h2>
          <table className="w-full border-collapse bg-white text-sm">
            <tbody>
              {entry.font.map((row) => (
                <CountRow key={row.grade} label={row.grade} count={row.count} total={entry.climbers} />
              ))}
            </tbody>
          </table>
        </section>
        <section>
          <h2 className="mb-2 font-semibold">{t("gym")}</h2>
          <table className="w-full border-collapse bg-white text-sm">
            <tbody>
              {entry.gym.map((row) => (
                <CountRow key={row.code} label={locale === "tr" ? row.nameTr : row.nameEn}
                  count={row.count} total={entry.climbers} swatch={row.colorHex} />
              ))}
              <CountRow label={t("unknown")} count={entry.unknown} total={entry.climbers} />
            </tbody>
          </table>
        </section>
      </div>
    </>
  );
}

export default function GradeOverviewView() {
  const t = useTranslations("Grades");
  return (
    <StaffGate>
      <h1 className="mb-3 text-2xl font-semibold">{t("title")}</h1>
      <CategoryTabs />
      <Overview />
    </StaffGate>
  );
}
