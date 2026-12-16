"use client";

// The edition's navigation bar: overall leaderboard, one link per round, registered climbers,
// and "Sign up" while registration is open. The current page's link is highlighted. A quiet
// "Staff" link at the end leads to the staff login.

import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";
import type { EditionDetail } from "@/lib/api-types";
import StatusBadge from "../StatusBadge";

export default function EditionNav({ edition }: { edition: EditionDetail }) {
  const t = useTranslations("Edition");
  const tRound = useTranslations("Round");
  const pathname = usePathname(); // without the language prefix, e.g. /2027/rounds/open

  const base = `/${edition.year}`;
  const links = [
    { href: base, label: t("overall"), status: undefined },
    ...edition.rounds.map((round) => ({
      href: `${base}/rounds/${round.kind}`,
      label: tRound(`name.${round.kind}`),
      status: round.status,
    })),
    { href: `${base}/climbers`, label: t("climbers"), status: undefined },
  ];
  if (edition.registrationOpen) {
    links.push({ href: `${base}/register`, label: t("signUp"), status: undefined });
  }

  return (
    <div className="border-b border-zinc-200 bg-white">
      <div className="mx-auto w-full max-w-4xl px-4 pt-2">
        <div className="flex items-baseline justify-between gap-2">
          <Link href={base} className="text-lg font-semibold">
            {edition.name}
          </Link>
          <Link href={`${base}/staff/competitors`} className="text-xs text-zinc-500 hover:underline">
            {t("staff")}
          </Link>
        </div>
        <nav aria-label={t("navigation")} className="-mx-1 mt-2 flex gap-1 overflow-x-auto pb-2">
          {links.map((link) => {
            const isCurrent = pathname === link.href;
            return (
              <Link
                key={link.href}
                href={link.href}
                aria-current={isCurrent ? "page" : undefined}
                className={
                  "flex shrink-0 items-center gap-1.5 rounded px-3 py-1.5 text-sm " +
                  (isCurrent ? "bg-zinc-900 text-white" : "text-zinc-700 hover:bg-zinc-100")
                }
              >
                {link.label}
                {link.status === "live" && <StatusBadge status="live" compact />}
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
