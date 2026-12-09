// Runs before every page request. next-intl uses it to send visitors without a language in the
// URL (e.g. "/") to /en or /tr, based on their browser's preferred language.

import createMiddleware from "next-intl/middleware";
import { routing } from "./i18n/routing";

export default createMiddleware(routing);

export const config = {
  // Skip the API, Next.js internals, and files with an extension (favicon.ico, images...).
  matcher: ["/((?!api|_next|_vercel|.*\\..*).*)"],
};
