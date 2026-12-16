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

  constructor(code: string, status: number) {
    super(code);
    this.code = code;
    this.status = status;
  }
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
    // The API's errors look like { error: { code, message } }. Anything else (a proxy error page,
    // say) gets a generic code.
    let code = "INTERNAL_ERROR";
    try {
      const body = await response.json();
      if (typeof body?.error?.code === "string") {
        code = body.error.code;
      }
    } catch {
      // Not JSON: keep the generic code.
    }
    throw new ApiRequestError(code, response.status);
  }

  return (await response.json()) as T;
}
