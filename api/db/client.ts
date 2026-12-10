// The one database connection the API uses.
//
// `postgres` is the driver (it talks to Postgres); Drizzle sits on top and gives typed queries.
// The connection is created lazily, on first use, so that code which never touches the database
// (for example the scoring tests) does not need DATABASE_URL.

import type { PgDatabase } from "drizzle-orm/pg-core";
import { drizzle, type PostgresJsQueryResultHKT } from "drizzle-orm/postgres-js";
import postgres from "postgres";

// The type of anything our queries can run on: the normal connection, or a transaction opened
// on it. Code that reads or writes takes a `Database` argument instead of calling getDb()
// itself, so the tests can hand it a transaction that is rolled back afterwards.
// (The second part, Record<string, unknown>, says "no relations schema registered" - we write
// queries with select/join instead of Drizzle's relational query API.)
export type Database = PgDatabase<PostgresJsQueryResultHKT, Record<string, unknown>>;

let client: postgres.Sql | undefined;
let database: Database | undefined;

export function getDb(): Database {
  if (database === undefined) {
    const url = process.env.DATABASE_URL;
    if (!url) {
      throw new Error("DATABASE_URL is not set. Copy .env.example to .env.local and fill it in.");
    }
    // A small pool is plenty: one app server, a handful of concurrent requests.
    client = postgres(url, { max: 10 });
    database = drizzle(client);
  }
  return database;
}

// Closes the connection. The web server never needs this; one-off scripts (like the seed) call
// it at the end, otherwise Node keeps waiting on the open connection and never exits.
export async function closeDb() {
  if (client !== undefined) {
    await client.end();
    client = undefined;
    database = undefined;
  }
}
