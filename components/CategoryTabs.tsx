"use client";

// Women / Men tabs. The chosen category is kept in the URL (?category=women), so a link to a
// leaderboard opens on the same tab, and the browser's back button works as expected.

import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { usePathname, useRouter } from "@/i18n/navigation";
import { useCategoryName, useEdition } from "./edition/EditionProvider";

// The category shown now: the one in the URL if it exists, otherwise the first one.
// Needs a <Suspense> boundary above it (reading the URL's query does, in Next.js).
export function useSelectedCategory(): string {
  const edition = useEdition();
  const searchParams = useSearchParams();
  const wanted = searchParams.get("category");
  const exists = edition.categories.some((category) => category.code === wanted);
  if (wanted !== null && exists) {
    return wanted;
  }
  return edition.categories[0]?.code ?? "";
}

export default function CategoryTabs() {
  const t = useTranslations("Edition");
  const edition = useEdition();
  const categoryName = useCategoryName();
  const selected = useSelectedCategory();
  const pathname = usePathname();
  const router = useRouter();

  return (
    <div role="tablist" aria-label={t("category")} className="mb-4 inline-flex rounded-lg bg-zinc-200 p-1">
      {edition.categories.map((category) => {
        const isSelected = category.code === selected;
        return (
          <button
            key={category.code}
            type="button"
            role="tab"
            aria-selected={isSelected}
            onClick={() => router.replace(`${pathname}?category=${category.code}`, { scroll: false })}
            className={
              "rounded-md px-4 py-1.5 text-sm font-medium " +
              (isSelected ? "bg-white shadow-sm" : "text-zinc-600 hover:text-zinc-900")
            }
          >
            {categoryName(category)}
          </button>
        );
      })}
    </div>
  );
}
