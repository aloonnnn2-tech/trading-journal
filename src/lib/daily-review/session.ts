import { localDateParts, startOfLocalDayIso } from "@/lib/dates/local-day";

// Which US trading day the after-close review is about, and whether it can be
// answered now. Pure: the clock is passed in.

export const MARKET_TIMEZONE = "America/New_York";

/** Holds the date of the review the user hid. */
export const DISMISS_COOKIE = "tl-daily-review-off";

const HOUR = 3_600_000;
const OPEN = 9.5 * HOUR;
const CLOSE = 16 * HOUR;

/**
 * Days the NYSE is closed all day. From its own calendar, read 2026-12-25:
 * https://www.nyse.com/trade/hours-calendars (2026-2028) and the ICE press
 * release of 2026-12-22 (2027-2029). Extend it when a later year is
 * published: a missing date only means the card also shows on that holiday.
 * Early closes (13:00) are not listed: the card waits for 16:00 regardless.
 */
export const MARKET_HOLIDAYS: ReadonlySet<string> = new Set([
  "2026-01-01", "2026-01-19", "2026-02-16", "2026-04-03", "2026-05-25",
  "2026-06-19", "2026-07-03", "2026-09-07", "2026-11-26", "2026-12-25",
  "2027-01-01", "2027-01-18", "2027-02-15", "2027-03-26", "2027-05-31",
  "2027-06-18", "2027-07-05", "2027-09-06", "2027-11-25", "2027-12-24",
  // No New Year's Day holiday in 2028: January 1 is a Saturday.
  "2028-01-17", "2028-02-21", "2028-04-14", "2028-05-29",
  "2028-06-19", "2028-07-04", "2028-09-04", "2028-11-23", "2028-12-25",
  "2029-01-01", "2029-01-15", "2029-02-19", "2029-03-30", "2029-05-28",
  "2029-06-19", "2029-07-04", "2029-09-03", "2029-11-22", "2029-12-25",
]);

/** `YYYY-MM-DD` for a calendar day; `month` is 0-indexed and may overflow. */
export function dateKey(year: number, month: number, day: number): string {
  return new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10);
}

/** The calendar day showing on a clock in `timezone`. */
export function dateKeyIn(instant: Date, timezone: string | null): string {
  const { year, month, day } = localDateParts(instant, timezone);
  return dateKey(year, month, day);
}

export function isMarketDay(key: string): boolean {
  const weekday = new Date(`${key}T00:00:00Z`).getUTCDay();
  return weekday !== 0 && weekday !== 6 && !MARKET_HOLIDAYS.has(key);
}

export interface ReviewSession {
  /** The trading day under review, `YYYY-MM-DD` in New York. */
  date: string;
  /** When the market closed that day, as an ISO instant. */
  closedAt: string;
}

function sessionOn(key: string): { date: string; open: number; close: number } {
  const [year, month, day] = key.split("-").map(Number);
  // Clocks change on Sundays, never between midnight and the close of a
  // trading day, so adding hours to midnight is exact.
  const midnight = Date.parse(startOfLocalDayIso(year, month - 1, day, MARKET_TIMEZONE));
  return { date: key, open: midnight + OPEN, close: midnight + CLOSE };
}

/**
 * The trading day that can be reviewed at `now`: from its close until the
 * next open. Null while the market is open, and on days it doesn't open.
 */
export function reviewSession(now: Date): ReviewSession | null {
  const today = dateKeyIn(now, MARKET_TIMEZONE);
  if (!isMarketDay(today)) return null;
  const session = sessionOn(today);
  if (now.getTime() >= session.close) return { date: today, closedAt: new Date(session.close).toISOString() };
  if (now.getTime() >= session.open) return null;

  // Before the open: still the last trading day's review.
  const [year, month, day] = today.split("-").map(Number);
  for (let back = 1; back <= 10; back++) {
    const key = dateKey(year, month - 1, day - back);
    if (isMarketDay(key)) return { date: key, closedAt: new Date(sessionOn(key).close).toISOString() };
  }
  return null;
}

/** The clock the review goes by. Outside production DAILY_REVIEW_NOW can set
 *  it, so the card can be tried on a weekend or before the close. */
export function reviewNow(): Date {
  const set = process.env.NODE_ENV === "production" ? undefined : process.env.DAILY_REVIEW_NOW;
  const at = set ? new Date(set) : null;
  return at && !Number.isNaN(at.getTime()) ? at : new Date();
}

/** "Traded today?", or "Traded on Monday?" once it is no longer that day for the user. */
export function reviewQuestion(session: ReviewSession, now: Date, timezone: string | null): string {
  if (dateKeyIn(now, timezone) === session.date) return "Traded today?";
  const weekday = new Date(`${session.date}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
  return `Traded on ${weekday}?`;
}

/** "The US market closed at 11:00 PM your time." */
export function closedSentence(session: ReviewSession, timezone: string | null): string {
  const time = new Date(session.closedAt).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: timezone ?? MARKET_TIMEZONE,
  });
  return `The US market closed at ${time} ${timezone ? "your time" : "in New York"}.`;
}
