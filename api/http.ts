// Small helpers every route file uses: sending a response through its zod schema, stopping a
// request with an error code, and reading a JSON request body.

import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { z } from "zod";
import type { ApiEnv } from "./env";

// ---------------------------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------------------------

// Stops the request with an HTTP status and an API error code (e.g. 409 ALREADY_REGISTERED).
// The onError handler in app.ts turns it into { error: { code, message, fields? } }.
//
// `fields` is only used by VALIDATION_ERROR: the names of the form fields that were wrong, so a
// form can point at them.
export class ApiFailure extends HTTPException {
  code: string;
  fields: string[] | undefined;

  constructor(status: ContentfulStatusCode, code: string, fields?: string[]) {
    super(status, { message: code });
    this.code = code;
    this.fields = fields;
  }
}

export function fail(status: ContentfulStatusCode, code: string, fields?: string[]): never {
  throw new ApiFailure(status, code, fields);
}

export function notFound(code: string): never {
  fail(404, code);
}

// ---------------------------------------------------------------------------------------------
// Responses
// ---------------------------------------------------------------------------------------------

// How long a cache in front of the API (a CDN, later) may reuse a public response.
//   "live": 3 seconds - pages poll every ~5 seconds while a round is live, and on finals night a
//           CDN then answers almost every request without reaching the server.
//   "settled": 5 minutes - finalized results change only if an admin reopens a round.
//   "private": never cached anywhere. For staff answers (personal data) and for answers to a
//              POST, which are about one visitor only.
export type Freshness = "live" | "settled" | "private";

// Sends `data` after passing it through `schema`. parse() checks the shape and drops every field
// the schema does not list, so a field that is not in the schema can never be sent by accident.
export function sendJson<Schema extends z.ZodType>(
  c: Context<ApiEnv>,
  schema: Schema,
  data: z.input<Schema>,
  freshness: Freshness,
  status: ContentfulStatusCode = 200,
) {
  const body = schema.parse(data);
  if (freshness === "private") {
    c.header("Cache-Control", "no-store");
  } else {
    const seconds = freshness === "live" ? 3 : 300;
    c.header("Cache-Control", `public, max-age=0, s-maxage=${seconds}`);
  }
  return c.json(body as object, status);
}

// ---------------------------------------------------------------------------------------------
// Request bodies
// ---------------------------------------------------------------------------------------------

// Reads the JSON body and checks it against `schema`. Anything wrong answers
// 400 VALIDATION_ERROR with the names of the wrong fields.
//
// Only JSON is accepted. That is also part of the protection against other websites sending
// requests with a staff member's cookie: a browser will not send a cross-site JSON request
// without asking our server first (a "CORS preflight"), and we never say yes.
export async function readBody<Schema extends z.ZodType>(
  c: Context<ApiEnv>,
  schema: Schema,
): Promise<z.output<Schema>> {
  const contentType = c.req.header("content-type") ?? "";
  if (!contentType.toLowerCase().startsWith("application/json")) {
    fail(415, "JSON_REQUIRED");
  }

  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    fail(400, "VALIDATION_ERROR");
  }

  const result = schema.safeParse(raw);
  if (!result.success) {
    // Each issue has a path like ["birthDate"]; its first part is the field name.
    const fields = new Set<string>();
    for (const issue of result.error.issues) {
      const first = issue.path[0];
      if (first !== undefined) {
        fields.add(String(first));
      }
    }
    fail(400, "VALIDATION_ERROR", [...fields]);
  }
  return result.data;
}

// The visitor's IP address, for rate limits. Next.js (and later a hosting proxy) puts it in the
// X-Forwarded-For header; the first address in it is the visitor's. Without the header (tests,
// or a server with no proxy in front) every visitor shares the key "unknown".
export function clientIp(c: Context<ApiEnv>): string {
  const forwarded = c.req.header("x-forwarded-for");
  if (forwarded !== undefined && forwarded.trim() !== "") {
    return forwarded.split(",")[0].trim();
  }
  return "unknown";
}
