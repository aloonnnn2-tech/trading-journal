import type { TourName } from "./steps";

// Starting a tour from the "?" menu. Apart from the tour itself, so the menu
// doesn't bring all of its code along to every page.

export const REPLAY_EVENT = "trading-lens:replay-tour";

// Kept until the tour takes it: its code loads beside the page, so a quick
// click can come before there is anything listening.
let requested: TourName | null = null;

export function startTour(tour: TourName = "basics") {
  requested = tour;
  window.dispatchEvent(new CustomEvent(REPLAY_EVENT));
}

/** The tour asked for, once. */
export function takeRequestedTour(): TourName | null {
  const tour = requested;
  requested = null;
  return tour;
}
