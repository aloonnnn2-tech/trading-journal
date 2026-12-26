// The optional demo journal's lifecycle (Phase 4D of docs/design-audit.md;
// migration 0051 holds the state). No longer offered to new accounts since Dec
// 2026: the sample report (/sample-report) took its place. What is here serves
// the accounts that already have the demo journal.
//
//   null        not asked yet
//   declined    said no -- never offered again
//   active      the demo journal is in the account
//   done        switched to their own journal -- never offered again
//   unavailable 0051 isn't applied yet: the app behaves as if the demo
//               doesn't exist

export type DemoState = null | "declined" | "active" | "done" | "unavailable";

export function parseDemoState(value: unknown): Exclude<DemoState, "unavailable"> {
  return value === "declined" || value === "active" || value === "done" ? value : null;
}
