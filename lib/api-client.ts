// Calling the API from the browser.
//
// Pages never compute results or touch the database: they ask the API over HTTP, exactly like a
// mobile app would. The API lives on the same site under /api/v1, so a relative URL is enough.

const API_BASE = "/api/v1";

// Thrown when the API answers with an error. `code` is the API's error code
// (e.g. EDITION_NOT_FOUND), which the pages translate into English or Turkish.
export class ApiRequestError extends Error {
  code: string;
  status: number;
  // VALIDATION_ERROR only: the names of the form fields the API found wrong.
  fields: string[];

  constructor(code: string, status: number, fields: string[] = []) {
    super(code);
    this.code = code;
    this.status = status;
    this.fields = fields;
  }
}

// Turns an error answer into an ApiRequestError. The API's errors look like
// { error: { code, message, fields? } }; anything else (a proxy error page, say) gets a generic
// code.
async function errorFrom(response: Response): Promise<ApiRequestError> {
  let code = "INTERNAL_ERROR";
  let fields: string[] = [];
  try {
    const body = await response.json();
    if (typeof body?.error?.code === "string") {
      code = body.error.code;
    }
    if (Array.isArray(body?.error?.fields)) {
      fields = body.error.fields;
    }
  } catch {
    // Not JSON: keep the generic code.
  }
  return new ApiRequestError(code, response.status, fields);
}

// GET a JSON endpoint, e.g. getJson<EditionDetail>("/editions/2027").
// `<T>` is the type the caller expects back (from lib/api-types.ts).
export async function getJson<T>(path: string): Promise<T> {
  let response: Response;
  try {
    // cache: "no-store" - results change during a round, so never reuse an old answer in the
    // browser. (A CDN in front of the API still caches for a few seconds; see the API's
    // Cache-Control header.)
    response = await fetch(`${API_BASE}${path}`, { cache: "no-store" });
  } catch {
    // No connection at all (offline, server down).
    throw new ApiRequestError("NETWORK_ERROR", 0);
  }

  if (!response.ok) {
    throw await errorFrom(response);
  }

  return (await response.json()) as T;
}

// POST, PATCH or PUT a JSON body, e.g. sendJson<SignupVerified>("POST", "/.../verify", { token }).
// The staff login cookie goes along automatically (same site). Answers with no body (204) give
// undefined.
export async function sendJson<T>(method: "POST" | "PATCH" | "PUT", path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body ?? {}),
      cache: "no-store",
    });
  } catch {
    throw new ApiRequestError("NETWORK_ERROR", 0);
  }

  if (!response.ok) {
    throw await errorFrom(response);
  }
  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}
