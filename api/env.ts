// What every request handler in the API can reach through `c.var`.
//
// Handlers get the database from here (c.var.getDb()) instead of importing it directly, so the
// tests can give the API a transaction that is rolled back afterwards (see createApi in app.ts).
// The email sender and the rate limits come from here for the same reason: tests read the sent
// emails, and each test API starts with fresh limits.

import type { RateLimiter } from "./auth/rate-limit";
import type { Database } from "./db/client";
import type { SendEmail } from "./email/send-email";

// The logged-in staff member, set by requireStaff (api/auth/session.ts).
export type StaffMember = {
  id: string;
  username: string;
  name: string;
  role: "referee" | "admin";
};

export type RateLimits = {
  signupPerIp: RateLimiter;
  signupPerEmail: RateLimiter;
  loginPerIp: RateLimiter;
};

export type ApiEnv = {
  Variables: {
    getDb: () => Database;
    sendEmail: SendEmail;
    rateLimits: RateLimits;
    // The address of the website, used to build the link in emails, e.g. http://localhost:3000
    siteUrl: string;
    // Only on staff endpoints, after requireStaff.
    staff?: StaffMember;
  };
};
