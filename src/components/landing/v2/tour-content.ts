// The tabbed tour's copy (Phase 3B of docs/design-audit.md), rewritten on
// 2026-12-31 to sell the result, not the features (Alon): each tab is
// something the trader finds out, free ones first. Plain data, so tour-content.test.ts can hold the badges to
// the app's real paid gates: a tab marked FREE that the app locks loses a
// customer, one marked PAID that it doesn't loses a signup.
//
// Every bullet is a claim: check it against the app before changing it.

export type TourVisual = "rules" | "excursion" | "patterns" | "import" | "review";

export interface TourTab {
  id: string;
  /** The tab's own label. */
  label: string;
  headline: string;
  bullets: [string, string, string];
  paid: boolean;
  /** On a free tab: the part of the same subject that is paid. */
  paidNote?: string;
  visual: TourVisual;
}

export const TOUR_TABS: TourTab[] = [
  {
    id: "patterns",
    label: "What works",
    headline: "Know which setup is carrying your account",
    bullets: [
      "Stop guessing which trades suit you: after ten closed trades you see your best setup, free.",
      "You also see your most costly mistake and how often you followed your rules.",
      "Each finding shows how many trades it rests on, so you don’t change your trading over a fluke.",
    ],
    paid: false,
    paidNote: "Find My Edge, the full ranking by setup, ticker, day, hold time and mood, is part of the paid plan, coming soon.",
    visual: "patterns",
  },
  {
    id: "rules",
    label: "What costs you",
    headline: "Catch the mistake that keeps costing you",
    bullets: [
      "Moved stops, sized-up positions and early exits are caught without you tagging them.",
      "See how your trades do with each mistake and without it, so you know which one to fix first.",
      "Write your rules once and every trade shows whether you kept them. A rule the app can’t check is left out, not counted as a pass.",
    ],
    paid: false,
    visual: "rules",
  },
  {
    id: "import",
    label: "Your time",
    headline: "Spend your evening reviewing, not typing",
    bullets: [
      "Snap an Interactive Brokers stock trade and the form fills itself in.",
      "The app’s own reader does it; nothing goes to an AI service unless you choose to.",
      "Any other broker or market works by hand, and you can export to Excel (XLSX) whenever you like.",
    ],
    paid: false,
    visual: "import",
  },
  {
    id: "mae-mfe",
    label: "Your exits",
    headline: "Find out if you’re selling too early",
    bullets: [
      "See how much of each move you kept, and how much you left behind.",
      "See how far each trade went against you first, so you can tell a stop that’s too tight from an idea that was wrong.",
      "Traders call these numbers MAE and MFE. You don’t have to work them out.",
    ],
    paid: true,
    visual: "excursion",
  },
  {
    id: "ai-review",
    label: "Skill or luck",
    headline: "Know if you traded well or just got lucky",
    bullets: [
      "Each closed trade is scored out of 100 on how you traded it, not on whether it won.",
      "A lucky winner can still score poorly, so bad habits don’t hide behind a good result.",
      "It’s an AI review that runs on your own AI key. Free provider tiers are plenty.",
    ],
    paid: true,
    visual: "review",
  },
];

// The sample review card's score and its six sub-scores, in the real card's
// order (src/components/ai-review/trade-review-card.tsx). Shared by the tour
// and How it works so the two can't disagree.
export const REVIEW_SCORE = 78;
export const REVIEW_BREAKDOWN: [string, number][] = [
  ["Setup", 84],
  ["Entry", 82],
  ["Risk", 91],
  ["Exit", 61],
  ["Plan", 75],
  ["Discipline", 70],
];
