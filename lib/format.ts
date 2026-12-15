// Formatting numbers and dates for display, in the page's language.
// Turkish writes decimals with a comma (333,33), English with a point (333.33).

// Points: up to 2 decimals in the open round (333.33), 1 in semi/final (24.8), no trailing zeros.
export function formatPoints(locale: string, points: number): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(points);
}

// Round dates are shown in the gym's time zone, whatever time zone the visitor's phone is in.
export function formatDateTime(locale: string, iso: string): string {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Istanbul",
  }).format(new Date(iso));
}
