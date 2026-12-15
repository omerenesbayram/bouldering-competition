"use client";

// A small label for a round's status. "Live" gets a pulsing dot so it stands out.

import { useTranslations } from "next-intl";
import type { RoundStatus } from "@/lib/api-types";

const STYLES: Record<RoundStatus, string> = {
  upcoming: "bg-zinc-100 text-zinc-600",
  live: "bg-red-100 text-red-700",
  closed: "bg-amber-100 text-amber-800",
  finalized: "bg-emerald-100 text-emerald-800",
};

export default function StatusBadge({ status, compact = false }: { status: RoundStatus; compact?: boolean }) {
  const t = useTranslations("Round.status");

  if (compact) {
    // Just the dot, for tight places like the navigation bar. The text is for screen readers.
    return (
      <span className="relative flex size-2">
        <span className="absolute inline-flex size-full animate-ping rounded-full bg-red-400 opacity-75" />
        <span className="relative inline-flex size-2 rounded-full bg-red-500" />
        <span className="sr-only">{t(status)}</span>
      </span>
    );
  }

  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ${STYLES[status]}`}>
      {status === "live" && <span className="size-1.5 animate-pulse rounded-full bg-red-500" />}
      {t(status)}
    </span>
  );
}
