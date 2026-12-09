// Which languages the site supports, and how they appear in URLs (/en/..., /tr/...).

import { defineRouting } from "next-intl/routing";

export const routing = defineRouting({
  locales: ["en", "tr"],
  // Used when a visitor's browser asks for neither English nor Turkish.
  defaultLocale: "en",
  // Always put the language in the URL, so a shared link opens in the language it was shared in.
  localePrefix: "always",
});
