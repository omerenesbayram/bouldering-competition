// The one database connection the API uses.
//
// `postgres` is the driver (it talks to Postgres); Drizzle sits on top and gives typed queries.
// The connection is created lazily, on first use, so that code which never touches the database
// (for example the scoring tests) does not need DATABASE_URL.

import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

let client: postgres.Sql | undefined;
let database: ReturnType<typeof drizzle> | undefined;

export function getDb() {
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
