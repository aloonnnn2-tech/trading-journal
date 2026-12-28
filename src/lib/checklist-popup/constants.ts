// Shared by the popup (browser) and its route (server). No imports, so the
// popup adds next to nothing to the pages it is on.

export const CHECKLIST_PATH = "/stop-loss-checklist";

/** Where the popup may appear: the homepage and the guides. Not the
 *  calculators, where people are in the middle of something. */
export const POPUP_PATHS = [
  "/",
  "/where-to-put-your-stop-loss",
  "/how-to-journal-a-swing-trade",
  "/what-is-an-r-multiple",
  "/trading-rules-examples",
] as const;
export type PopupPath = (typeof POPUP_PATHS)[number];

/** The hidden field only bots fill in. */
export const HONEYPOT_FIELD = "website";
export const MAX_EMAIL_LENGTH = 254;

/** Set once the popup has been shown, so it never is again in this browser. */
export const SEEN_KEY = "tl-checklist-popup";
