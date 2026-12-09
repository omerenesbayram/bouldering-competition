import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Keep the API independent of the UI, and the UI independent of the API's internals.
  {
    // The UI must call the API over HTTP, never import its code.
    files: ["app/**", "components/**", "lib/**", "i18n/**"],
    ignores: ["app/api/v1/**/route.ts"], // the one bridge file that mounts the API
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["@/api/*", "**/api/*"],
              message: "The UI talks to the API over HTTP only. Do not import from api/.",
            },
          ],
        },
      ],
    },
  },
  {
    // The API must not depend on Next.js or React, so it can run on its own later.
    files: ["api/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["next", "next/*", "next-intl", "next-intl/*", "react", "react-dom", "@/app/*", "@/components/*", "@/lib/*", "@/i18n/*"],
              message: "api/ must stay independent of Next.js and React.",
            },
          ],
        },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
