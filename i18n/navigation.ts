// Language-aware versions of Next.js's Link, redirect and router helpers.
// Use these instead of the ones from "next/link" / "next/navigation" so links keep the language.

import { createNavigation } from "next-intl/navigation";
import { routing } from "./routing";

export const { Link, redirect, usePathname, useRouter, getPathname } = createNavigation(routing);
