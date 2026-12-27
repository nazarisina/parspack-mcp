/**
 * Date parsing (section 5.4): YYYY-MM-DD, "YYYY-MM-DD HH:mm:ss" (both UTC) and
 * ISO 8601 with fraction and zone. Anything else (0000-00-00, Jalali dates such
 * as 2025/11/17, "-0001-11-30...") is rejected.
 */
const DAY = 86_400_000;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DATETIME = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/;
const ISO = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/;

function valid(y: number, mo: number, d: number, h = 0, mi = 0, s = 0): boolean {
  if (y < 1 || mo < 1 || mo > 12 || d < 1 || h > 23 || mi > 59 || s > 59) return false;
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}

export function parseDate(value: unknown): number | undefined {
  if (typeof value !== "string") return undefined;
  const v = value.trim();
  let m = DATE.exec(v);
  if (m) {
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    return valid(y, mo, d) ? Date.UTC(y, mo - 1, d) : undefined;
  }
  m = DATETIME.exec(v);
  if (m) {
    const [y, mo, d, h, mi, s] = m.slice(1, 7).map(Number) as [number, number, number, number, number, number];
    return valid(y, mo, d, h, mi, s) ? Date.UTC(y, mo - 1, d, h, mi, s) : undefined;
  }
  m = ISO.exec(v);
  if (m) {
    const [y, mo, d, h, mi] = m.slice(1, 6).map(Number) as [number, number, number, number, number];
    const s = m[6] ? Number(m[6]) : 0;
    if (!valid(y, mo, d, h, mi, s)) return undefined;
    const t = Date.parse(v.replace(/([+-]\d{2})(\d{2})$/, "$1:$2"));
    return Number.isNaN(t) ? undefined : t;
  }
  return undefined;
}

/** ISO 8601 (UTC, milliseconds) of a parseable date, else undefined. */
export function isoDate(value: unknown): string | undefined {
  const t = parseDate(value);
  return t === undefined ? undefined : new Date(t).toISOString();
}

/** Whole days from `now` to `date` (negative when past). */
export function daysUntil(date: number, now: number): number {
  return Math.floor((date - now) / DAY);
}

/** Whole days from `date` to `now`. */
export function daysSince(date: number, now: number): number {
  return Math.floor((now - date) / DAY);
}

/** YYYY-MM-DD of a millisecond timestamp. */
export function ymd(t: number): string {
  return new Date(t).toISOString().slice(0, 10);
}
