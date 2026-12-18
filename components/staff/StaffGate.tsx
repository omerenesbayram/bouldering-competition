"use client";

// Wraps every staff page: checks that someone is logged in (GET /auth/me) and sends visitors who
// are not to the login page, which brings them back here afterwards. It also draws the staff
// navigation (competitors, grades, log out).
//
// This is only for convenience: the API itself refuses staff requests without a login, so a page
// that skipped this check would still show no personal data.

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { sendJson } from "@/lib/api-client";
import type { StaffSession, StaffUser } from "@/lib/api-types";
import { useApi } from "@/lib/use-api";
import { useEdition } from "../edition/EditionProvider";
import ErrorMessage from "../ErrorMessage";
import Loading from "../Loading";

const StaffContext = createContext<StaffUser | null>(null);

// The logged-in staff member. Only usable below <StaffGate>.
export function useStaffUser(): StaffUser {
  const user = useContext(StaffContext);
  if (user === null) {
    throw new Error("useStaffUser() must be used inside <StaffGate>.");
  }
  return user;
}

export default function StaffGate({ children }: { children: ReactNode }) {
  const t = useTranslations("Staff");
  const edition = useEdition();
  const pathname = usePathname();
  const router = useRouter();
  const { data, error } = useApi<StaffSession>("/auth/me");
  const [loggingOut, setLoggingOut] = useState(false);

  const notLoggedIn = error?.code === "UNAUTHENTICATED";
  useEffect(() => {
    if (notLoggedIn) {
      router.replace(`/${edition.year}/staff/login?next=${encodeURIComponent(pathname)}`);
    }
  }, [notLoggedIn, router, edition.year, pathname]);

  if (data === undefined) {
    if (error !== undefined && !notLoggedIn) {
      return <ErrorMessage code={error.code} />;
    }
    return <Loading />;
  }

  async function logOut() {
    setLoggingOut(true);
    try {
      await sendJson("POST", "/auth/logout");
    } finally {
      router.replace(`/${edition.year}/staff/login`);
    }
  }

  const base = `/${edition.year}/staff`;
  const links = [
    { href: `${base}/competitors`, label: t("competitors") },
    { href: `${base}/grades`, label: t("grades") },
  ];

  return (
    <StaffContext.Provider value={data.user}>
      <div className="mb-4 flex flex-wrap items-center gap-2 rounded border border-zinc-200 bg-white p-2 text-sm">
        <span className="rounded bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">{t("badge")}</span>
        {links.map((link) => (
          <Link key={link.href} href={link.href}
            className={"rounded px-2 py-1 " + (pathname === link.href ? "bg-zinc-900 text-white" : "hover:bg-zinc-100")}>
            {link.label}
          </Link>
        ))}
        <span className="ml-auto text-zinc-500">{data.user.name}</span>
        <button type="button" onClick={logOut} disabled={loggingOut} className="rounded px-2 py-1 underline">
          {t("logout")}
        </button>
      </div>
      {children}
    </StaffContext.Provider>
  );
}
