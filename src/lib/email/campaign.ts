import type { Segment, SendMark } from "./segment";

/**
 * When a weekly email may go out: the tip (tips.ts), or, in a week with newly
 * closed trades, the person's own numbers (stats.ts). One or the other, so
 * never more than one a week. Engaged people only. Pure.
 */
const DAY = 24 * 3600_000;
/** The welcome series and the first-trade reminder come first. */
export const CAMPAIGNS_AFTER_MS = 7 * DAY;
/** Tuesday to Thursday (UTC): three days, so a longer list still gets through
 *  at a few emails an hour. */
const CAMPAIGN_DAYS = [2, 3, 4];
/** Longer than those three days and shorter than the gap to the next ones,
 *  which makes it exactly one a week. */
const CAMPAIGN_GAP_MS = 4 * DAY;

export interface CampaignState {
  segment: Segment;
  startedAt: string;
  sends: readonly SendMark[];
}

export const isTip = (key: string): key is `tip-${string}` => key.startsWith("tip-");
export const isStats = (key: string): key is `stats-${string}` => key.startsWith("stats-");

export function campaignOpen({ segment, startedAt, sends }: CampaignState, now: Date): boolean {
  if (segment !== "engaged" || !CAMPAIGN_DAYS.includes(now.getUTCDay())) return false;
  const since = (iso: string) => now.getTime() - Date.parse(iso);
  // Written so that an unreadable date sends nothing.
  if (!(since(startedAt) >= CAMPAIGNS_AFTER_MS)) return false;
  // "Your report is ready" has just shown them the same numbers.
  return sends
    .filter((s) => isTip(s.email_key) || isStats(s.email_key) || s.email_key === "report-ready")
    .every((s) => since(s.created_at) >= CAMPAIGN_GAP_MS);
}
