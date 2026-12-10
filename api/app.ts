// The whole API lives behind this one Hono app.
//
// It must never import anything from Next.js or React: that is what lets a mobile app or a
// different web UI use the same API later, and what lets this app run on its own server one day.
// Next.js only forwards requests to it (see app/api/v1/[[...route]]/route.ts).

import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { getDb, type Database } from "./db/client";
import type { ApiEnv } from "./env";
import { buildOpenApiDocument } from "./openapi";
import { publicRoutes } from "./routes/public";

// Every error the API returns has this shape. `code` is stable and meant for programs (the UI
// translates it into English or Turkish); `message` is a plain-English hint for developers.
export type ApiError = {
  error: {
    code: string;
    message: string;
  };
};

export type ApiOptions = {
  // Where handlers get the database from. The real app uses the shared connection; tests pass
  // a transaction they roll back afterwards.
  getDatabase?: () => Database;
};

export function createApi(options: ApiOptions = {}) {
  const getDatabase = options.getDatabase ?? getDb;
  const api = new Hono<ApiEnv>().basePath("/api/v1");

  // Make the database reachable from every handler as c.var.getDb(). It is a function, so a
  // request that never touches the database (like /health) never opens a connection.
  api.use(async (c, next) => {
    c.set("getDb", getDatabase);
    await next();
  });

  // A cheap endpoint to check that the API is up.
  api.get("/health", (c) => {
    return c.json({ status: "ok" });
  });

  // The machine-readable description of the API (OpenAPI 3.1).
  api.get("/openapi.json", (c) => {
    return c.json(buildOpenApiDocument());
  });

  api.route("/", publicRoutes);

  api.notFound((c) => {
    const body: ApiError = {
      error: { code: "NOT_FOUND", message: `No endpoint at ${c.req.method} ${c.req.path}` },
    };
    return c.json(body, 404);
  });

  api.onError((err, c) => {
    // Errors we raise on purpose (HTTPException) carry their own status code, and their message
    // is the error code, e.g. EDITION_NOT_FOUND.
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
