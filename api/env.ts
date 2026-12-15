// What every request handler in the API can reach through `c.var`.
//
// Handlers get the database from here (c.var.getDb()) instead of importing it directly, so the
// tests can give the API a transaction that is rolled back afterwards (see createApi in app.ts).

import type { Database } from "./db/client";

export type ApiEnv = {
  Variables: {
    getDb: () => Database;
  };
};
