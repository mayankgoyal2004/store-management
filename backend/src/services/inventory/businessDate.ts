/**
 * Timezone and business-date utilities for 24/7 retail outlets.
 *
 * Expiry / use-by date eligibility ALWAYS uses `getOutletCalendarDate()` (outlet-local
 * midnight) and never shifts by reporting cutoff.
 *
 * Accounting `businessDate` uses `getOutletBusinessDate()`, shifting back by `cutoffMinute`
 * minutes (0..1439) in the outlet's IANA time zone.
 */

interface LocalDateTimeParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

function getLocalPartsInTimeZone(instant: Date, timeZone: string): LocalDateTimeParts {
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    hourCycle: "h23",
  });
  const parts = formatter.formatToParts(instant);
  const map: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== "literal") {
      map[part.type] = part.value;
    }
  }
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: Number(map.hour) % 24,
    minute: Number(map.minute),
  };
}

export function formatIsoDateUtc(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Parse a YYYY-MM-DD date string into a UTC-midnight Date suitable for PostgreSQL DATE (`@db.Date`).
 */
export function parseIsoDateOnly(isoDate: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
    throw new Error(`Invalid YYYY-MM-DD date: ${isoDate}`);
  }
  const parsed = new Date(`${isoDate}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== isoDate) {
    throw new Error(`Invalid calendar date: ${isoDate}`);
  }
  return parsed;
}

/**
 * Returns the outlet-local calendar date string `YYYY-MM-DD` for an instant.
 * Used for conservative pilot expiry checks (`expiryDate > outletCalendarDate`).
 */
export function getOutletCalendarDateStr(instant: Date, timeZone: string): string {
  const p = getLocalPartsInTimeZone(instant, timeZone);
  return `${String(p.year).padStart(4, "0")}-${String(p.month).padStart(2, "0")}-${String(
    p.day
  ).padStart(2, "0")}`;
}

export function getOutletCalendarDate(instant: Date, timeZone: string): Date {
  return parseIsoDateOnly(getOutletCalendarDateStr(instant, timeZone));
}

/**
 * Returns the derived businessDate (as UTC-midnight Date for `@db.Date`) using the effective
 * outlet timezone and reporting cutoff in minutes after midnight (`0..1439`).
 */
export function getOutletBusinessDate(
  instant: Date,
  timeZone: string,
  cutoffMinute: number
): Date {
  const p = getLocalPartsInTimeZone(instant, timeZone);
  const localMinutes = p.hour * 60 + p.minute;
  if (localMinutes >= cutoffMinute) {
    return new Date(Date.UTC(p.year, p.month - 1, p.day));
  }
  // Subtract 1 calendar day cleanly via Date.UTC
  return new Date(Date.UTC(p.year, p.month - 1, p.day - 1));
}
