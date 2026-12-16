"use client";

// EN / TR buttons shown on every page. Switching keeps you on the same page, just in the other
// language (e.g. /en/2027/climbers/12 -> /tr/2027/climbers/12). The query part is kept too, so
// the chosen category tab (?category=women) stays selected.

import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { usePathname, useRouter } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";

export default function LanguageSwitch() {
  const t = useTranslations("LanguageSwitch");
  const currentLocale = useLocale();
  const pathname = usePathname(); // the current path WITHOUT the language prefix
  const router = useRouter();
  const query = useSearchParams().toString(); // e.g. "category=women", or "" when there is none
  const target = query === "" ? pathname : `${pathname}?${query}`;

  return (
    <nav aria-label={t("label")} className="flex gap-1 text-sm">
      {routing.locales.map((locale) => {
        const isCurrent = locale === currentLocale;
        return (
          <button
            key={locale}
            type="button"
            disabled={isCurrent}
            aria-current={isCurrent ? "true" : undefined}
            onClick={() => router.replace(target, { locale })}
            className={
              isCurrent
                ? "rounded px-2 py-1 font-semibold bg-zinc-900 text-white"
                : "rounded px-2 py-1 text-zinc-600 hover:bg-zinc-200"
            }
          >
            {locale.toUpperCase()}
          </button>
        );
      })}
    </nav>
  );
}
