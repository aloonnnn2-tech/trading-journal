import type { ChecklistGroup } from "./checklist";

// The stop-loss checklist offered in the popup (/stop-loss-checklist). It
// follows the guide at /where-to-put-your-stop-loss: change one, check the
// other. Statements you can tick only when they are true.

export const STOP_LOSS_CHECKLIST: ChecklistGroup[] = [
  {
    heading: "Before you enter",
    items: [
      "I know the price where this idea is proven wrong, and that's what my stop is based on.",
      "My stop sits a little past the obvious level (swing low, moving average, round number), not right on it.",
      "It's further away than the stock's normal daily move. Many traders use 1.5 to 2 times the ATR.",
      "My size comes from the stop: if it's hit, I lose no more than my risk per trade, often 1% of the account or less.",
      "The stop is placed as an order, or written down.",
      "I've checked for earnings or news that could make the price jump past my stop.",
    ],
  },
  {
    heading: "While you're in the trade",
    items: [
      "I haven't moved my stop further away.",
      "If I move it to protect a gain, I'm following a rule I wrote before the trade.",
      "If the stop is hit, I'm out. No waiting for the price to come back.",
    ],
  },
  {
    heading: "After you're out",
    items: [
      "I logged the stop I planned and the stop I ended with.",
      "If I was stopped out, I checked where the price went next.",
      "I wrote down one thing to keep or change next time.",
    ],
  },
];
