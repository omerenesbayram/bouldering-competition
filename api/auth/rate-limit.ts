// A simple rate limit: at most `limit` attempts per key in a time window.
//
// Used against sign-up spam (per IP address and per email) and password guessing on the staff
// login. The counts are kept in memory, which is right for one app server; they are lost on a
// restart, which only makes the limit a little more forgiving.
//
// "Fixed window": the first attempt for a key starts a window of `windowMs`; when it is over,
// the count starts again from zero.

export class RateLimiter {
  private readonly limit: number;
  private readonly windowMs: number;
  private readonly windows = new Map<string, { count: number; resetsAt: number }>();

  constructor(limit: number, windowMs: number) {
    this.limit = limit;
    this.windowMs = windowMs;
  }

  // Counts one attempt for `key`. Returns false when the key is over its limit (the attempt is
  // then refused, and not counted).
  attempt(key: string, now: number = Date.now()): boolean {
    this.forgetOldWindows(now);

    const window = this.windows.get(key);
    if (window === undefined) {
      this.windows.set(key, { count: 1, resetsAt: now + this.windowMs });
      return true;
    }
    if (window.count >= this.limit) {
      return false;
    }
    window.count += 1;
    return true;
  }

  // Forgets one key, e.g. after a successful login, so a staff member who mistyped a few times
  // starts fresh.
  reset(key: string) {
    this.windows.delete(key);
  }

  // Drops windows that are over, so the map does not grow forever.
  private forgetOldWindows(now: number) {
    for (const [key, window] of this.windows) {
      if (window.resetsAt <= now) {
        this.windows.delete(key);
      }
    }
  }
}
