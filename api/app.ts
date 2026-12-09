// The whole API lives behind this one Hono app.
//
// It must never import anything from Next.js or React: that is what lets a mobile app or a
// different web UI use the same API later, and what lets this app run on its own server one day.
// Next.js only forwards requests to it (see app/api/v1/[[...route]]/route.ts).

import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";

// Every error the API returns has this shape. `code` is stable and meant for programs (the UI
// translates it into English or Turkish); `message` is a plain-English hint for developers.
export type ApiError = {
  error: {
    code: string;
    message: string;
  };
};

export function createApi() {
  const api = new Hono().basePath("/api/v1");

  // A cheap endpoint to check that the API is up.
  api.get("/health", (c) => {
    return c.json({ status: "ok" });
  });

  api.notFound((c) => {
    const body: ApiError = {
      error: { code: "NOT_FOUND", message: `No endpoint at ${c.req.method} ${c.req.path}` },
    };
    return c.json(body, 404);
  });

  api.onError((err, c) => {
    // Errors we raise on purpose (HTTPException) carry their own status code.
    if (err instanceof HTTPException) {
      const body: ApiError = {
        error: { code: err.message || "HTTP_ERROR", message: err.message },
      };
      return c.json(body, err.status);
    }

    // Anything else is a bug. Log it on the server, but do not leak details to the caller.
    console.error(err);
    const body: ApiError = {
      error: { code: "INTERNAL_ERROR", message: "Something went wrong on the server." },
    };
    return c.json(body, 500);
  });

  return api;
}

// One shared instance, used by the Next.js route that mounts the API.
export const api = createApi();
