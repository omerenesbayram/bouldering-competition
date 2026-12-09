// Staff password hashing.
//
// Passwords are never stored, only a bcrypt hash. bcrypt is slow on purpose (the "cost" below),
// so someone who steals the database cannot quickly try millions of guesses. bcryptjs is a plain
// JavaScript version: slower than the native one, but it needs no compiler to install, and a
// login now and then does not need the speed.

import bcrypt from "bcryptjs";

// Each +1 doubles the work. 12 takes a few hundred milliseconds per hash - fine for a login.
const COST = 12;

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, COST);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}
