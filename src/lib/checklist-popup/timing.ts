/**
 * When the popup may show. Pure, so "gentle" is something a test can hold it
 * to. Desktop: after 20 seconds, or on the way out. Phones: much later, and
 * only for someone who is really reading.
 */
export interface Visit {
  /** Seconds this page has been open and visible. */
  seconds: number;
  /** How far down the page they have got, 0 to 1. */
  scrolled: number;
  phone: boolean;
  /** The mouse left through the top of the window. */
  leaving: boolean;
  /** Typing in a field, or another dialog is open. */
  busy: boolean;
}

export const DESKTOP_SECONDS = 20;
export const PHONE_SECONDS = 45;
export const PHONE_SCROLLED = 0.5;
/** Leaving sooner than this is a wrong click, not a visit. */
export const EXIT_MIN_SECONDS = 5;

export function shouldShow({ seconds, scrolled, phone, leaving, busy }: Visit): boolean {
  if (busy) return false;
  if (phone) return seconds >= PHONE_SECONDS && scrolled >= PHONE_SCROLLED;
  return seconds >= DESKTOP_SECONDS || (leaving && seconds >= EXIT_MIN_SECONDS);
}
