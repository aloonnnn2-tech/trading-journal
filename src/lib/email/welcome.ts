import { SITE_URL } from "@/lib/site";
import { MAX_BATCH, REPORT_TRADES } from "@/lib/trades/backfill";
import type { EmailContent } from "./message";

/**
 * The welcome series: days 0, 2 and 4. Two versions of each, for someone with
 * an account and for someone who only asked for the checklist. Pure.
 */
export type WelcomeKey = "welcome-0" | "welcome-2" | "welcome-4";

/** The page the checklist popup promises (part 4 of the funnel). */
export const CHECKLIST_PATH = "/stop-loss-checklist";

const DAY = 24 * 3600_000;
/** [due from, never after], since the start. A "welcome" is never sent late,
 *  so nobody who joined before this was switched on gets one. */
const WINDOWS: [WelcomeKey, number, number][] = [
  ["welcome-0", 0, DAY],
  ["welcome-2", 2 * DAY, 7 * DAY],
  ["welcome-4", 4 * DAY, 10 * DAY],
];

export interface WelcomeState {
  /** The address was confirmed, or the checklist asked for. */
  startedAt: string;
  /** Emails already sent; the welcome from before the funnel is "welcome-0". */
  sent: ReadonlySet<string>;
  /** Closed trades that count toward the report. */
  closed: number;
}

export function pickWelcome({ startedAt, sent, closed }: WelcomeState, now: Date): WelcomeKey | null {
  const age = now.getTime() - new Date(startedAt).getTime();
  for (const [key, from, until] of WINDOWS) {
    if (sent.has(key) || !(age >= from && age <= until)) continue;
    // The series starts at its start or not at all.
    if (key !== "welcome-0" && !sent.has("welcome-0")) return null;
    // Already at the report: a welcome would ask for what they've just done.
    if (key === "welcome-0" && closed >= REPORT_TRADES) return null;
    // Day 4 explains the ten trades: pointless once they have them, or once
    // "X trades away" has said the same thing.
    if (key === "welcome-4" && (closed >= REPORT_TRADES || sent.has("trades-away"))) return null;
    return key;
  }
  return null;
}

const SIGN_UP = { label: "Start your journal", url: `${SITE_URL}/sign-up` };

const DAY_2_BODY = [
  `Typing in trades is the boring part, so you can skip it. Take a screenshot of a trade in your broker app and drop it in. Trading Lenz reads the ticker and prices, and you check them before anything is saved. You can add up to ${MAX_BATCH} screenshots at once.`,
];

const DAY_4_BODY = [
  "One trade tells you what happened. Ten start to show you what keeps happening.",
  `Once you have ${REPORT_TRADES} closed trades, Trading Lenz puts them side by side and shows you your best setup, the mistake that costs you the most, and how often you followed your own rules.`,
  "Ten is an early read, not a verdict. But it's often enough to spot one thing worth changing.",
];

/** `ownTrades`: trades logged so far; null for someone without an account. */
export function welcomeEmail(key: WelcomeKey, ownTrades: number | null): EmailContent {
  const hasAccount = ownTrades !== null;
  if (key === "welcome-0") {
    return hasAccount
      ? {
          subject: "Welcome to Trading Lenz",
          before: [
            "Hey,",
            "Thanks for signing up. Trading Lenz is a trading journal that checks each trade against your own rules, so you can see what works for you and which mistakes keep coming back.",
            ownTrades > 0
              ? "You've already started your journal, so the next step is a few more trades you've already closed. Screenshots from your broker app are enough."
              : "The best way to see it is with one trade you've already closed. A screenshot from your broker app is enough.",
          ],
          button:
            ownTrades > 0
              ? { label: "Add past trades", url: `${SITE_URL}/trades/import` }
              : { label: "Log your first trade", url: `${SITE_URL}/dashboard` },
          after: ["If anything is confusing, just reply."],
        }
      : {
          subject: "Your stop-loss checklist",
          before: ["Hey,", "Here's the stop-loss checklist you asked for. Read it before your next entry, or print it and keep it next to your screen."],
          button: { label: "Open the checklist", url: `${SITE_URL}${CHECKLIST_PATH}` },
          after: [
            "It comes from Trading Lenz, a trading journal that checks each trade against your own rules. Over the next few days we'll send you two short emails about how it works.",
          ],
        };
  }
  if (key === "welcome-2") {
    return hasAccount
      ? {
          subject: "You don't have to type your trades in",
          before: [
            "Hey,",
            ...DAY_2_BODY,
            "Want to see where it leads first? The sample report uses 15 made-up trades to show what you get from your own. None of them go into your journal.",
          ],
          button: { label: "See the sample report", url: `${SITE_URL}/sample-report` },
        }
      : {
          subject: "You don't have to type your trades in",
          before: [
            "Hey,",
            "A checklist helps before a trade. A journal shows you afterwards whether you stuck to it.",
            ...DAY_2_BODY,
            "There's also a sample report inside, with 15 made-up trades, so you can see what you'd get before adding any of your own.",
          ],
          button: SIGN_UP,
        };
  }
  return {
    subject: `Why ${REPORT_TRADES} trades is enough to start seeing patterns`,
    before: ["Hey,", ...DAY_4_BODY, "They don't have to be new trades. Ones you've already closed count too."],
    button: hasAccount ? { label: "Add past trades", url: `${SITE_URL}/trades/import` } : SIGN_UP,
  };
}
