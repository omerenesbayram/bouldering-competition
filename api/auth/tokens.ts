// Random secret tokens, and the hash we store instead of them.
//
// Used for staff login sessions (the cookie) and for sign-up confirmation links (the emailed
// link). In both cases the database stores only the SHA-256 hash of the token: someone who reads
// the database still cannot log in or confirm a sign-up, because they cannot turn the hash back
// into the token.

import { createHash, randomBytes } from "node:crypto";

// 32 random bytes, written with URL-safe letters (base64url), so the token can sit in a link.
export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}
