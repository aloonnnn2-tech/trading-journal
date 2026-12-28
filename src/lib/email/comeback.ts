import { CHECKLIST_PATH } from "@/lib/checklist-popup/constants";
import { SITE_URL } from "@/lib/site";
import { MAX_BATCH, REPORT_TRADES } from "@/lib/trades/backfill";
import type { JournalState } from "./abandonment";
import type { EmailContent } from "./message";
import type { Segment } from "./segment";

/**
 * The one email to someone who has gone cold. After it, nothing more unless
 * they come back, and it says so. Pure.
 *
 * Never for anyone who got the win-back email sent by hand: the ones already
 * known are skipped here, and run-funnel.ts asks the mailbox right before
 * sending.
 */
export function pickComeback(segment: Segment, winbackSentAt: string | null | undefined): "comeback" | null {
  return segment === "cold" && !winbackSentAt ? "comeback" : null;
}

const LAST_ONE = "This is a one-time note. If now isn't the time, you don't need to do anything, and we won't email you again unless you come back.";

/** `journal` is null for someone who only asked for the checklist. */
export function comebackEmail(journal: JournalState | null): EmailContent {
  if (!journal) {
    return {
      subject: "Your stop-loss checklist, in case it got lost",
      before: ["Hey,", "A while ago you asked us for the stop-loss checklist. Here it is again, in case the first email got buried."],
      button: { label: "Open the checklist", url: `${SITE_URL}${CHECKLIST_PATH}` },
      after: [LAST_ONE],
    };
  }
  if (journal.ownTrades === 0) {
    return {
      subject: "See what Trading Lenz would show you",
      before: [
        "Hey,",
        "You signed up for Trading Lenz a while ago and your journal is still empty. That's fine. You can see what it does without adding anything.",
        "The sample report uses 15 made-up trades to show what you'd get from your own: the best setup, the most expensive mistake, and how often the rules were followed.",
      ],
      button: { label: "See the sample report", url: `${SITE_URL}/sample-report` },
      after: ["If something put you off, just reply and tell us.", LAST_ONE],
    };
  }
  const trades = journal.ownTrades === 1 ? "The trade you logged is" : `The ${journal.ownTrades} trades you logged are`;
  if (journal.closed >= REPORT_TRADES && !journal.reportSeen) {
    return {
      subject: "Your trades are still here, and so is your report",
      before: [
        "Hey,",
        `It's been a while since you opened Trading Lenz. ${trades} still there, and that's enough for your winning patterns report, which you haven't opened yet.`,
        "It shows your best setup, the mistake that costs you the most, and how often you followed your rules.",
      ],
      button: { label: "See your report", url: `${SITE_URL}/insights` },
      after: [LAST_ONE],
    };
  }
  return {
    subject: "Your trading journal is still here",
    before: [
      "Hey,",
      `It's been a while since you opened Trading Lenz. ${trades} still there, just as you left ${journal.ownTrades === 1 ? "it" : "them"}.`,
      `If adding trades was the slow part, you can drop in up to ${MAX_BATCH} broker screenshots at once. Trades you closed while you were away count too.`,
    ],
    button: { label: "Open your journal", url: `${SITE_URL}/dashboard` },
    after: ["If something got in the way, just reply and tell us.", LAST_ONE],
  };
}
