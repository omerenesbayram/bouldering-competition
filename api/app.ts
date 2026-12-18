// The whole API lives behind this one Hono app.
//
// It must never import anything from Next.js or React: that is what lets a mobile app or a
// different web UI use the same API later, and what lets this app run on its own server one day.
// Next.js only forwards requests to it (see app/api/v1/[[...route]]/route.ts).

import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { RateLimiter } from "./auth/rate-limit";
import { getDb, type Database } from "./db/client";
import { logEmail, type SendEmail } from "./email/send-email";
import type { ApiEnv, RateLimits } from "./env";
import { ApiFailure } from "./http";
import { buildOpenApiDocument } from "./openapi";
import { authRoutes } from "./routes/auth";
import { publicRoutes } from "./routes/public";
import { registrationRoutes } from "./routes/registration";
import { staffRoutes } from "./routes/staff";

// Every error the API returns has this shape. `code` is stable and meant for programs (the UI
// translates it into English or Turkish); `message` is a plain-English hint for developers.
export type ApiError = {
  error: {
    code: string;
    message: string;
    // VALIDATION_ERROR only: which fields of the request were wrong.
    fields?: string[];
  };
};

export type ApiOptions = {
  // Where handlers get the database from. The real app uses the shared connection; tests pass
  // a transaction they roll back afterwards.
  getDatabase?: () => Database;
  // How emails are sent. The real app prints them to the log (decision 33); tests collect them.
  sendEmail?: SendEmail;
  // The website's address, for links in emails. Default: PUBLIC_SITE_URL, else localhost.
  siteUrl?: string;
};

const MINUTE = 60 * 1000;

export function createApi(options: ApiOptions = {}) {
  const getDatabase = options.getDatabase ?? getDb;
  const sendEmail = options.sendEmail ?? logEmail;
  // The link in an email must point at our own site. It comes from configuration, never from
  // the request: the Host header of a request can be anything its sender wants, and a link
  // built from it could send a climber to someone else's site.
  const siteUrl = (options.siteUrl ?? process.env.PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/+$/, "");

  // Rate limits (docs/04-architecture.md, Security). Each API instance has its own counts.
  const rateLimits: RateLimits = {
    // A family or a club may sign up from one connection, so this is generous.
    signupPerIp: new RateLimiter(20, 60 * MINUTE),
    // Stops someone filling a stranger's inbox with confirmation emails.
    signupPerEmail: new RateLimiter(3, 60 * MINUTE),
    // Password guessing.
    loginPerIp: new RateLimiter(10, 15 * MINUTE),
  };

  const api = new Hono<ApiEnv>().basePath("/api/v1");

  // Make the database (and the other shared things) reachable from every handler as c.var.
  // getDb is a function, so a request that never touches the database (like /health) never
  // opens a connection.
  api.use(async (c, next) => {
    c.set("getDb", getDatabase);
    c.set("sendEmail", sendEmail);
    c.set("rateLimits", rateLimits);
    c.set("siteUrl", siteUrl);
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
  api.route("/", registrationRoutes);
  api.route("/auth", authRoutes);
  api.route("/", staffRoutes);

  api.notFound((c) => {
    const body: ApiError = {
      error: { code: "NOT_FOUND", message: `No endpoint at ${c.req.method} ${c.req.path}` },
    };
    return c.json(body, 404);
  });

  api.onError((err, c) => {
    // Errors we raise on purpose carry their own status code and error code (api/http.ts).
    if (err instanceof ApiFailure) {
      const body: ApiError = { error: { code: err.code, message: err.code } };
      if (err.fields !== undefined) {
        body.error.fields = err.fields;
      }
      return c.json(body, err.status);
    }
    // Other HTTPExceptions (from Hono itself) carry a status, and maybe a message.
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
