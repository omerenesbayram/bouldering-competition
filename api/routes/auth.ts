// Staff login: POST /auth/login, POST /auth/logout, GET /auth/me.
// There is no public sign-up for staff; admins create the accounts.

import { Hono } from "hono";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { hashPassword, verifyPassword } from "../auth/password";
import { currentStaff, endSession, startSession } from "../auth/session";
import { staffUser } from "../db/schema";
import type { ApiEnv } from "../env";
import { clientIp, fail, readBody, sendJson } from "../http";
import { staffSession } from "./staff-schemas";

export const authRoutes = new Hono<ApiEnv>();

// Compared against when the username does not exist, so a wrong username takes as long as a
// wrong password. Otherwise the answer time would tell a guesser which usernames exist.
let dummyHash: Promise<string> | undefined;
function getDummyHash() {
  dummyHash ??= hashPassword("not-a-real-password");
  return dummyHash;
}

authRoutes.post("/login", async (c) => {
  if (!c.var.rateLimits.loginPerIp.attempt(clientIp(c))) {
    fail(429, "RATE_LIMITED");
  }
  const body = await readBody(
    c,
    z.object({
      username: z.string().trim().toLowerCase().min(1).max(100),
      password: z.string().min(1).max(200),
    }),
  );

  const rows = await c.var.getDb().select().from(staffUser).where(eq(staffUser.username, body.username));
  const user = rows[0];

  const passwordOk = await verifyPassword(body.password, user?.passwordHash ?? (await getDummyHash()));
  // One answer for "no such user", "wrong password" and "deactivated", so a guesser cannot tell.
  if (user === undefined || !passwordOk || !user.active) {
    fail(401, "LOGIN_FAILED");
  }

  await startSession(c, user.id);
  c.var.rateLimits.loginPerIp.reset(clientIp(c));
  return sendJson(
    c,
    staffSession,
    { user: { username: user.username, name: user.name, role: user.role } },
    "private",
  );
});

authRoutes.post("/logout", async (c) => {
  await endSession(c);
  c.header("Cache-Control", "no-store");
  return c.body(null, 204);
});

authRoutes.get("/me", async (c) => {
  const staff = await currentStaff(c);
  if (staff === null) {
    fail(401, "UNAUTHENTICATED");
  }
  return sendJson(
    c,
    staffSession,
    { user: { username: staff.username, name: staff.name, role: staff.role } },
    "private",
  );
});
