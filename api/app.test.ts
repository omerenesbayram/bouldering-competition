import { describe, expect, it } from "vitest";
import { createApi } from "./app";

// Hono can answer a request in memory, with no server running - ideal for tests.
describe("API basics", () => {
  const api = createApi();

  it("answers the health check", async () => {
    const response = await api.request("/api/v1/health");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
  });

  it("returns a NOT_FOUND error code for unknown endpoints", async () => {
    const response = await api.request("/api/v1/does-not-exist");
    expect(response.status).toBe(404);
    const body = await response.json();
    expect(body.error.code).toBe("NOT_FOUND");
  });
});
