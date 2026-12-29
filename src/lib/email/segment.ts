/**
 * Engaged or cold. Engaged: used the app, opened one of our emails or clicked
 * in one within the last 30 days. Everyone else is cold: they get the comeback
 * email once, and no campaigns. Pure; run-funnel.ts loads the dates.
 */
export type Segment = "engaged" | "cold";

export const COLD_AFTER_MS = 30 * 24 * 3600_000;

/** What is known about one email that was sent (email_sends, 0086). */
export interface SendMark {
  email_key: string;
  created_at: string;
  opened_at: string | null;
  clicked_at: string | null;
}

/**
 * The last sign of life, starting from `since` (last time in the app, or when
 * the checklist was asked for).
 *
 * Once the comeback email is out, opening it, or anything before it, no longer
 * counts: it says we'll stop unless they come back, and mail apps that load
 * pictures by themselves would otherwise "open" it for them. A click counts.
 */
export function lastEngagedAt(since: string, sends: readonly SendMark[]): string {
  const comeback = sends.find((s) => s.email_key === "comeback");
  let last = since;
  for (const s of sends) {
    const openCounts = !comeback || Date.parse(s.created_at) > Date.parse(comeback.created_at);
    for (const at of [openCounts ? s.opened_at : null, s.clicked_at]) {
      if (at && Date.parse(at) > Date.parse(last)) last = at;
    }
  }
  return last;
}

export function segmentOf(lastEngaged: string, now: Date): Segment {
  return now.getTime() - Date.parse(lastEngaged) > COLD_AFTER_MS ? "cold" : "engaged";
}
