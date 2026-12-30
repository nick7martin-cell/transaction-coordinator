/** Business calendar for Handled. The server runs in UTC, so never read the year from a bare Date. */
export const APP_TIME_ZONE = "America/Chicago";

/** First year tracked in Handled. It always stays available in year pickers. */
export const FIRST_TRACKED_YEAR = 2026;

const centralDateFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: APP_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Calendar date (YYYY-MM-DD) in Central time. */
export function centralIsoDate(at: Date = new Date()): string {
  const parts: Record<string, string> = {};
  for (const part of centralDateFormat.formatToParts(at)) parts[part.type] = part.value;
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/**
 * Today's Central date at local noon. Compare it with other local-noon dates
 * (`new Date(iso + "T12:00:00")`) and read it with getFullYear()/getMonth().
 */
export function centralToday(): Date {
  return new Date(centralIsoDate() + "T12:00:00");
}

export function currentYear(): number {
  return parseInt(centralIsoDate().slice(0, 4), 10);
}

export function yearOfIsoDate(value: string | null | undefined): number | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}/.test(value)) return null;
  const year = parseInt(value.slice(0, 4), 10);
  return year >= 2000 && year <= 2100 ? year : null;
}

/** Central-time year of a database timestamp. Timestamps without a zone are stored in UTC. */
export function yearOfTimestamp(value: string | null | undefined): number | null {
  if (!value) return null;
  const iso = value.trim().replace(" ", "T");
  const hasZone = /(?:Z|[+-]\d{2}(?::?\d{2})?)$/i.test(iso.slice(10));
  const at = new Date(hasZone ? iso : iso + "Z");
  return Number.isNaN(at.getTime()) ? null : yearOfIsoDate(centralIsoDate(at));
}

/** Year from a `?year=` query value. Null when the value is invalid. */
export function parseYearParam(value: string | null): number | null {
  if (!value) return currentYear();
  if (!/^\d{4}$/.test(value)) return null;
  return parseInt(value, 10);
}

/** Contiguous years from the earliest to the latest, newest first. */
export function yearRange(years: Iterable<number | null>): number[] {
  let first = currentYear();
  let last = first;
  for (const year of years) {
    if (year == null) continue;
    first = Math.min(first, year);
    last = Math.max(last, year);
  }
  const out: number[] = [];
  for (let y = last; y >= first; y--) out.push(y);
  return out;
}
