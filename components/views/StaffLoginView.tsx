"use client";

// /[locale]/[year]/staff/login - staff log in with their username and password. The API sets a
// cookie that later staff requests send back.

import { useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import { ApiRequestError, sendJson } from "@/lib/api-client";
import { useEdition } from "../edition/EditionProvider";
import ErrorMessage from "../ErrorMessage";

// The router below adds the current language itself, so "/en/2027/..." would become
// "/en/en/2027/..." (a 404). Links from outside the page (bookmarks, a typed address) can carry
// the language, so drop it here.
function withoutLocale(path: string): string {
  for (const locale of routing.locales) {
    if (path === `/${locale}`) {
      return "/";
    }
    if (path.startsWith(`/${locale}/`)) {
      return path.slice(locale.length + 1);
    }
  }
  return path;
}

export default function StaffLoginView() {
  const t = useTranslations("Staff");
  const edition = useEdition();
  const router = useRouter();
  const nextParam = useSearchParams().get("next");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  // Where to go after logging in. Only a path on this site: a full address in ?next= could
  // otherwise send staff to another website after they log in.
  const next =
    nextParam !== null && nextParam.startsWith("/") && !nextParam.startsWith("//")
      ? withoutLocale(nextParam)
      : `/${edition.year}/staff/competitors`;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSending(true);
    setFailure(null);
    try {
      await sendJson("POST", "/auth/login", { username, password });
      router.replace(next);
    } catch (caught) {
      setFailure(caught instanceof ApiRequestError ? caught.code : "INTERNAL_ERROR");
      setSending(false);
    }
  }

  return (
    <form onSubmit={submit} className="mx-auto flex max-w-sm flex-col gap-3">
      <h1 className="text-2xl font-semibold">{t("loginTitle")}</h1>
      <label className="flex flex-col gap-1 text-sm font-medium">
        {t("username")}
        <input required autoComplete="username" autoCapitalize="none" value={username}
          onChange={(event) => setUsername(event.target.value)}
          className="rounded border border-zinc-300 bg-white px-3 py-2 text-base font-normal" />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">
        {t("password")}
        <input required type="password" autoComplete="current-password" value={password}
          onChange={(event) => setPassword(event.target.value)}
          className="rounded border border-zinc-300 bg-white px-3 py-2 text-base font-normal" />
      </label>
      {failure !== null && <ErrorMessage code={failure} />}
      <button type="submit" disabled={sending}
        className="rounded bg-zinc-900 px-4 py-3 font-medium text-white disabled:opacity-50">
        {sending ? t("loggingIn") : t("login")}
      </button>
    </form>
  );
}
