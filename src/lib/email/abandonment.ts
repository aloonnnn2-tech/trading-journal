import { progressNote } from "@/lib/pattern-report/progress";
import { SITE_URL } from "@/lib/site";
import { REPORT_TRADES } from "@/lib/trades/backfill";
import type { EmailContent } from "./message";

/**
 * The three emails for people who stopped on the way to their first pattern
 * report. Pure: run-funnel.ts loads the numbers and does the sending.
 *
 * House rule: reward reviewing, never trading. These ask for trades already
 * made, and say so; no urgency, no guilt, no prices.
 */
export type AbandonmentKey = "report-ready" | "trades-away" | "log-one-trade";

export interface JournalState {
  signedUpAt: string;
  /** Last time in the app, as far as anything here can tell. */
  lastActiveAt: string;
  /** Any trade of their own, investments too. Demo ones never count. */
  ownTrades: number;
  /** When the newest of those was added. */
  lastTradeAt: string | null;
  /** The next four count exactly what the report's own progress bar does. */
  closed: number;
  open: number;
  leftOut: number;
  noDollar: number;
  /** Logged as an order that hasn't filled. */
  pending: number;
  reportSeen: boolean;
  /** Already got the earlier "Did something get in the way?" email. */
  nudgedBefore: boolean;
}

const DAY = 24 * 3600_000;
/** After the welcome series (days 0, 2 and 4), with a day to spare. */
export const LOG_ONE_AFTER_MS = 6 * DAY;
export const STUCK_AFTER_MS = 3 * DAY;
/** Away for longer than this is "cold": the comeback email's job, not these. */
export const ACTIVE_WITHIN_MS = 30 * DAY;

/** The one email this person is due, most important first; null for none. */
export function pickAbandonment(s: JournalState, now: Date): AbandonmentKey | null {
  const since = (iso: string) => now.getTime() - new Date(iso).getTime();
  // Written so that an unreadable date sends nothing.
  if (!(since(s.lastActiveAt) <= ACTIVE_WITHIN_MS)) return null;
  if (s.closed >= REPORT_TRADES) return s.reportSeen ? null : "report-ready";
  // Opened it once, then deleted trades: they know what the report is.
  if (s.reportSeen) return null;
  if (s.ownTrades === 0) {
    return !s.nudgedBefore && since(s.signedUpAt) >= LOG_ONE_AFTER_MS ? "log-one-trade" : null;
  }
  // Someone who logs investments alone, which the report leaves out, isn't on
  // the way to it.
  if (s.closed + s.open + s.leftOut + s.noDollar + s.pending === 0) return null;
  return s.lastTradeAt && since(s.lastTradeAt) >= STUCK_AFTER_MS ? "trades-away" : null;
}

export function abandonmentEmail(key: AbandonmentKey, s: JournalState): EmailContent {
  if (key === "report-ready") {
    return {
      subject: "Your winning patterns report is ready",
      before: [
        "Hey,",
        `You've logged ${s.closed} closed trades, so your winning patterns report is ready.`,
        "It looks at your own trades and shows your best setup, the mistake that costs you the most, and how often you followed your rules.",
      ],
      button: { label: "See your report", url: `${SITE_URL}/insights` },
      after: ["It's an early read for now. It gets clearer with every trade you add to your journal."],
    };
  }
  if (key === "trades-away") {
    const left = REPORT_TRADES - s.closed;
    const note = progressNote({ open: s.open, leftOut: s.leftOut, noDollar: s.noDollar, hasDemo: false });
    return {
      subject: `You're ${left} ${left === 1 ? "trade" : "trades"} away from your winning patterns report`,
      before: [
        "Hey,",
        `At ${REPORT_TRADES} closed trades, Trading Lenz shows you which setup works best for you and which mistake costs you the most. You have ${s.closed} so far.`,
        ...(note ? [note] : []),
        ...(s.pending > 0
          ? [s.pending === 1 ? "1 pending trade will count once it fills and closes." : `${s.pending} pending trades will count once they fill and close.`]
          : []),
        "You don't need to place any new trades for this. Older ones from your broker count too, and you can add several at once.",
      ],
      button: { label: "Add past trades", url: `${SITE_URL}/trades/import` },
      after: ["If something got in the way, just reply and tell us."],
    };
  }
  return {
    subject: "Start with one trade you've already made",
    before: [
      "Hey,",
      "Your Trading Lenz journal is still empty, so here's the easiest way to start.",
      "Pick one trade you've already closed, take a screenshot of it in your broker app and drop it in. Trading Lenz reads the ticker and prices, and you check them before saving.",
    ],
    button: { label: "Log one trade", url: `${SITE_URL}/dashboard` },
    after: ["If something didn't work, just reply and tell us."],
  };
}
