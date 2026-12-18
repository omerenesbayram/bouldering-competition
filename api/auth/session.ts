// Staff sessions: logging in, checking who is logged in, logging out (docs/04-architecture.md,
// "Staff login").
//
// Logging in creates a row in `session` and puts a random token in an httpOnly cookie (one that
// page scripts cannot read). Only the token's SHA-256 hash is stored. Every staff request sends
// the cookie back, and requireStaff() below looks the hash up.

import type { Context, MiddlewareHandler } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { and, eq, gt, lt, sql } from "drizzle-orm";
import type { Database } from "../db/client";
import { session, staffUser } from "../db/schema";
import type { ApiEnv, StaffMember } from "../env";
import { fail } from "../http";
import { hashToken, newToken } from "./tokens";

export const SESSION_COOKIE = "staff_session";

// Long enough for a whole competition day (docs/02-data-model.md, session).
export const SESSION_HOURS = 12;

// Creates a session for a staff member and sets the cookie. Also deletes expired sessions,
// which is the "cleaned up now and then".
export async function startSession(c: Context<ApiEnv>, staffUserId: string) {
  const db = c.var.getDb();
  await db.delete(session).where(lt(session.expiresAt, new Date()));

  const token = newToken();
  const expiresAt = new Date(Date.now() + SESSION_HOURS * 60 * 60 * 1000);
  await db.insert(session).values({ tokenHash: hashToken(token), staffUserId, expiresAt });

  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true, // page scripts cannot read it, so an injected script cannot steal it
    sameSite: "Lax", // not sent with requests that other websites start (except plain links)
    secure: new URL(c.req.url).protocol === "https:", // https only, once the site has https
    path: "/",
    maxAge: SESSION_HOURS * 60 * 60,
  });
  return expiresAt;
}

// Deletes the current session (if any) and the cookie.
export async function endSession(c: Context<ApiEnv>) {
  const token = getCookie(c, SESSION_COOKIE);
  if (token !== undefined) {
    await c.var.getDb().delete(session).where(eq(session.tokenHash, hashToken(token)));
  }
  deleteCookie(c, SESSION_COOKIE, { path: "/" });
}

// The staff member the request's cookie belongs to, or null. Expired sessions and deactivated
// staff do not count.
export async function currentStaff(c: Context<ApiEnv>): Promise<StaffMember | null> {
  const token = getCookie(c, SESSION_COOKIE);
  if (token === undefined || token === "") {
    return null;
  }
  const rows = await c.var
    .getDb()
    .select({
      id: staffUser.id,
      username: staffUser.username,
      name: staffUser.name,
      role: staffUser.role,
    })
    .from(session)
    .innerJoin(staffUser, eq(staffUser.id, session.staffUserId))
    .where(
      and(
        eq(session.tokenHash, hashToken(token)),
        gt(session.expiresAt, new Date()),
        eq(staffUser.active, true),
      ),
    );
  return rows[0] ?? null;
}

// Middleware for staff endpoints: stops the request with 401 UNAUTHENTICATED unless a staff
// member is logged in, and makes them available as c.var.staff. Referees and admins both pass;
// admin-only endpoints (later) add their own role check.
export const requireStaff: MiddlewareHandler<ApiEnv> = async (c, next) => {
  const staff = await currentStaff(c);
  if (staff === null) {
    fail(401, "UNAUTHENTICATED");
  }
  c.set("staff", staff);
  await next();
};

// Runs `work` in a transaction that first tells the audit-log trigger who is making the change
// (CLAUDE.md, "Audit"). Every staff request that writes must go through this.
export async function staffTransaction<T>(
  c: Context<ApiEnv>,
  work: (tx: Database) => Promise<T>,
): Promise<T> {
  const staff = c.var.staff;
  if (staff === undefined) {
    throw new Error("staffTransaction() needs requireStaff in front of the endpoint.");
  }
  return c.var.getDb().transaction(async (tx) => {
    // "true" = only for this transaction.
    await tx.execute(sql`select set_config('app.staff_user_id', ${staff.id}, true)`);
    return work(tx);
  });
}
