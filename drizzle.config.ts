// Configuration for drizzle-kit, the tool that turns api/db/schema.ts into SQL migration files
// (npm run db:generate) and applies them to the database (npm run db:migrate).

import { existsSync } from "node:fs";
import { defineConfig } from "drizzle-kit";

// Next.js reads .env.local by itself; drizzle-kit does not, so load it here.
if (existsSync(".env.local")) {
  process.loadEnvFile(".env.local");
}

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error("DATABASE_URL is not set. Copy .env.example to .env.local and fill it in.");
}

export default defineConfig({
  dialect: "postgresql",
  schema: "./api/db/schema.ts",
  out: "./drizzle",
  dbCredentials: { url: databaseUrl },
});
