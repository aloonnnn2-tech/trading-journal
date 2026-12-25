import { localDateParts } from "@/lib/dates/local-day";
import type { ReviewSource } from "./types";

// When to ask for a review (Alon, 2026-12-25): once the user has opened their
// first pattern report, or on their third active day, whichever comes first --
// and never on the day they signed up. Before that they haven't got anything
// from the app worth rating. Pure, so the rules are tested rather than hoped.
//
// Asking is a favour, so it errs toward leaving people alone: never twice
// in a session, "Not now" means 30 days, "Don't ask again" means never, and
// at most three asks in all -- and never over the tour or a dialog.

export const SNOOZE_DAYS = 30;
export const MAX_ASKS = 3;
export const ACTIVE_DAYS_TRIGGER = 3;

const DAY = 24 * 60 * 60 * 1000;

export interface PromptFacts {
  hasReview: boolean;
  dismissed: boolean;
  /** ISO string or null. */
  snoozedUntil: string | null;
  timesAsked: number;
  /** ISO string of the account's creation. */
  accountCreatedAt: string | null;
  /** When the pattern report was first opened. Undefined: unknown, because
   *  0085 isn't applied -- and then a review with either reason couldn't be
   *  saved either, so nobody is asked. */
  reportSeenAt: string | null | undefined;
  /** Starts of the user's sessions, ISO strings in any order. */
  sessionStarts: string[];
  /** IANA name; null reads as UTC, as everywhere else. */
  timezone: string | null;
}

function dayIn(timezone: string | null, at: Date): string {
  const { year, month, day } = localDateParts(at, timezone);
  return `${year}-${month}-${day}`;
}

/** Different calendar days the user was here, on their own clock. Today
 *  counts even if this visit's session isn't stored yet. */
export function activeDays(sessionStarts: string[], timezone: string | null, now: number = Date.now()): number {
  const days = new Set([dayIn(timezone, new Date(now))]);
  for (const start of sessionStarts) {
    const at = new Date(start);
    if (!Number.isNaN(at.getTime())) days.add(dayIn(timezone, at));
  }
  return days.size;
}

/** Why to ask now, or null. */
export function reviewTrigger(f: PromptFacts, now: number = Date.now()): ReviewSource | null {
  if (!mayAsk(f, now) || f.reportSeenAt === undefined) return null;
  // Not on the first day, whatever happened on it. An unknown sign-up date
  // could be today, so it waits too.
  const created = f.accountCreatedAt ? new Date(f.accountCreatedAt) : null;
  if (!created || Number.isNaN(created.getTime())) return null;
  if (dayIn(f.timezone, created) === dayIn(f.timezone, new Date(now))) return null;

  if (f.reportSeenAt) return "pattern_report";
  if (activeDays(f.sessionStarts, f.timezone, now) >= ACTIVE_DAYS_TRIGGER) return "third_day";
  return null;
}

/** The limits every ask obeys, whatever triggered it. */
export function mayAsk(f: Pick<PromptFacts, "hasReview" | "dismissed" | "snoozedUntil" | "timesAsked">, now: number = Date.now()): boolean {
  if (f.hasReview || f.dismissed) return false;
  if (f.timesAsked >= MAX_ASKS) return false;
  if (f.snoozedUntil) {
    const until = Date.parse(f.snoozedUntil);
    // Unreadable: leave the person alone rather than nag.
    if (Number.isNaN(until) || now < until) return false;
  }
  return true;
}

export function snoozeUntil(now: number = Date.now()): string {
  return new Date(now + SNOOZE_DAYS * DAY).toISOString();
}

/** Pages where a corner card is welcome: overviews, not forms. */
export function isPromptPage(pathname: string): boolean {
  return pathname === "/dashboard" || pathname === "/trades" || /^\/trades\/[0-9a-f-]{36}$/.test(pathname);
}
