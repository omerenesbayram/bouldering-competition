// The bridge between Next.js and the API.
//
// Next.js receives every request under /api/v1/... and hands it, unchanged, to the Hono app in
// `api/`. This is the ONLY file on the web side allowed to import from `api/` (an ESLint rule in
// eslint.config.mjs enforces that). Everything else in the UI talks to the API over HTTP.

import { api } from "@/api/app";

function handle(request: Request): Response | Promise<Response> {
  return api.fetch(request);
}

export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;
