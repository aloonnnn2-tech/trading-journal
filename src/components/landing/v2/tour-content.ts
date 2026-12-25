// The tabbed tour's copy (Phase 3B of docs/design-audit.md), approved by Alon
// on 2026-09-27. Plain data, so tour-content.test.ts can hold the badges to
// the app's real paid gates: a tab marked FREE that the app locks loses a
// customer, one marked PAID that it doesn't loses a signup.
//
// Every bullet restates copy that was already on the homepage (the feature
// stories, What's included, How it works) -- no new claims.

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
    id: "rules",
    label: "Rules & mistakes",
    headline: "Hold yourself to your own plan",
    bullets: [
      "Write the rules you actually trade by, and every trade comes back pass or fail.",
      "A rule the app can’t check is left out of your score, not counted as a pass.",
      "Moved stops, sized-up positions and early exits are caught without you tagging them.",
    ],
    paid: false,
    visual: "rules",
  },
  {
    id: "mae-mfe",
    label: "MAE/MFE",
    headline: "See the heat you sat through",
    bullets: [
      "How far each trade went against you after entry, and how far it ran for you before you closed.",
      "How much of each move you actually captured.",
      "It tells a stop set too tight apart from a thesis that was wrong.",
    ],
    paid: true,
    visual: "excursion",
  },
  {
    id: "patterns",
    label: "Your patterns",
    headline: "Which of your setups is carrying the rest",
    bullets: [
      "Close ten trades and your first pattern report opens, free.",
      "Your best setup, your most costly mistake, and how often you followed your rules.",
      "Each finding shows how many trades it rests on, so a fluke can’t pass for a pattern.",
    ],
    paid: false,
    paidNote: "Find My Edge, the full ranking by setup, ticker, day, hold time and mood, is part of the paid plan, coming soon.",
    visual: "patterns",
  },
  {
    id: "import",
    label: "Import",
    headline: "Get a trade in without retyping it",
    bullets: [
      "Screenshot import, confirmed for Interactive Brokers stock trades.",
      "The app’s own reader parses it; nothing goes to an AI service unless you choose to.",
      "Manual entry for any broker or market, and export to Excel (XLSX).",
    ],
    paid: false,
    visual: "import",
  },
  {
    id: "ai-review",
    label: "AI review",
    headline: "Graded on execution, not outcome",
    bullets: [
      "Any closed trade scored out of 100 on setup, entry, risk, exit, plan and discipline.",
      "A winning trade can still score poorly.",
      "Runs on your own AI key. Free provider tiers are plenty.",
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
