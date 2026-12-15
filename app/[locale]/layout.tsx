// The outermost layout for every page. The language ([locale]) is the first part of every URL,
// so this layout is also where the <html lang="..."> attribute and the translations are set up.

import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { routing } from "@/i18n/routing";
import LanguageSwitch from "@/components/LanguageSwitch";
import "../globals.css";

// Build one version of the site per language ahead of time.
export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: LayoutProps<"/[locale]">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Metadata" });
  return { title: t("title"), description: t("description") };
}

export default async function LocaleLayout({ children, params }: LayoutProps<"/[locale]">) {
  const { locale } = await params;

  // /fr/... or any other unsupported language is a 404.
  if (!hasLocale(routing.locales, locale)) {
    notFound();
  }

  // Lets server components below read the language without making the page dynamic.
  setRequestLocale(locale);

  return (
    <html lang={locale} className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-zinc-50 text-zinc-900">
        <NextIntlClientProvider>
          <header className="flex justify-end p-4">
            {/* The switch reads the current address, which for pages like /2027/climbers/12 is
                only known in the browser; <Suspense> lets the rest of the page be built ahead. */}
            <Suspense fallback={null}>
              <LanguageSwitch />
            </Suspense>
          </header>
          {children}
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
