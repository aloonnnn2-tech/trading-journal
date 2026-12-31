// What the anonymous public counter may count: one number per day and key,
// nothing about the visitor. This list mirrors the one inside
// record_public_view (latest: migration 0088), and the route refuses anything
// else. A key with a "#" is an action on that page rather than a view of it.

export const GAP_RISK_COUNTS = {
  view: "/gap-risk-calculator",
  /** First time a visitor's own numbers give a valid result. */
  used: "/gap-risk-calculator#used",
  signUpResults: "/gap-risk-calculator#signup-results",
  signUpFooter: "/gap-risk-calculator#signup-footer",
} as const;

export const PUBLIC_COUNT_KEYS = [
  "/",
  "/paid-plan",
  "/privacy",
  "/terms",
  "/cookies",
  "/contact",
  GAP_RISK_COUNTS.view,
  GAP_RISK_COUNTS.used,
  GAP_RISK_COUNTS.signUpResults,
  GAP_RISK_COUNTS.signUpFooter,
] as const;

export type PublicCountKey = (typeof PUBLIC_COUNT_KEYS)[number];

/** Adds one to today's total for `key`. Sends only the key, stores nothing on
 *  the device. Best-effort: a failed count must never affect the page. */
export function countPublic(key: PublicCountKey): void {
  fetch("/api/analytics/public-view", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    keepalive: true,
    body: JSON.stringify({ path: key }),
  }).catch(() => {});
}
