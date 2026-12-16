"use client";

// Small building blocks shared by the results pages.

import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import type { BoulderResultKind, PublicClimber, RoundKind } from "@/lib/api-types";
import { formatPoints } from "@/lib/format";
import type { ApiRequestError } from "@/lib/api-client";
import { useEdition } from "./edition/EditionProvider";

// A climber's name linking to their page, with their bib number.
export function ClimberLink({ climber }: { climber: PublicClimber }) {
  const edition = useEdition();
  return (
    <Link href={`/${edition.year}/climbers/${climber.bib}`} className="font-medium hover:underline">
      {climber.firstName} {climber.lastName}
      <span className="ml-1.5 text-xs font-normal text-zinc-500">#{climber.bib}</span>
    </Link>
  );
}

// A boulder's label linking to its page, with a dot in its hold colour.
export function BoulderLink({ label, color }: { label: string; color: string | null }) {
  const edition = useEdition();
  // Encoded, so a label with "/", "?", "#" or "%" stays one part of the address; BoulderView
  // decodes it again.
  return (
    <Link href={`/${edition.year}/boulders/${encodeURIComponent(label)}`} className="inline-flex items-center gap-1.5 font-medium hover:underline">
      <HoldColor color={color} />
      {label}
    </Link>
  );
}

// A round dot in the boulder's hold colour. Colours are stored as plain colour names ("yellow"),
// which browsers understand directly.
export function HoldColor({ color }: { color: string | null }) {
  const t = useTranslations("Colors");
  if (color === null) {
    return null;
  }
  return (
    <span
      title={t.has(color) ? t(color) : color}
      className="inline-block size-3 shrink-0 rounded-full border border-zinc-300"
      style={{ backgroundColor: color }}
    />
  );
}

// A climber's result on one boulder, as a short coloured label.
//   open round:  Flash / Top / – (no top)
//   semi/final:  Top 3 (topped on attempt 3) / Zone 2 / – with the attempts made
export function ResultBadge({
  round,
  result,
  attempts,
  zoneAttempt,
  topAttempt,
}: {
  round: RoundKind;
  result: BoulderResultKind;
  attempts: number | null;
  zoneAttempt: number | null;
  topAttempt: number | null;
}) {
  const t = useTranslations("Result");

  let text = "–";
  let style = "bg-zinc-100 text-zinc-500";
  if (result === "flash") {
    text = t("flash");
    style = "bg-yellow-200 text-yellow-900";
  } else if (result === "top") {
    // Open round: just "Top". Never show an attempt count there - it is not recorded.
    text = round === "open" || topAttempt === null ? t("top") : t("topOnAttempt", { attempt: topAttempt });
    style = "bg-emerald-100 text-emerald-800";
  } else if (result === "zone") {
    text = zoneAttempt === null ? t("zone") : t("zoneOnAttempt", { attempt: zoneAttempt });
    style = "bg-sky-100 text-sky-800";
  }

  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${style}`}>{text}</span>
      {round !== "open" && attempts !== null && (
        <span className="text-xs text-zinc-500">{t("attempts", { count: attempts })}</span>
      )}
    </span>
  );
}

export function Points({ value }: { value: number }) {
  const locale = useLocale();
  return <span className="tabular-nums">{formatPoints(locale, value)}</span>;
}

// A note above results that can still change: "provisional", and a warning when the last
// refresh failed (the page keeps showing the last results it got).
export function ResultsNotice({
  provisional,
  refreshError,
}: {
  provisional: boolean;
  refreshError: ApiRequestError | undefined;
}) {
  const t = useTranslations("Common");
  return (
    <>
      {refreshError !== undefined && (
        <p role="status" className="mb-3 rounded bg-amber-50 p-2 text-sm text-amber-800">
          {t("refreshFailed")}
        </p>
      )}
      {provisional && <p className="mb-3 text-sm text-zinc-500">{t("provisional")}</p>}
    </>
  );
}
