import type { Trade } from "@/lib/trades/types";

// Shared by the trade list and its side panel. A word, not a pill: green and
// red say how the trade ended, and everything else stays in ink.
export function ResultBadge({ result, status }: { result: Trade["result"]; status: Trade["status"] }) {
  const colors: Record<Trade["result"], string> = {
    open: "text-zinc-600 dark:text-zinc-400",
    win: "text-profit",
    loss: "text-loss",
    break_even: "text-zinc-600 dark:text-zinc-400",
  };
  // A resting order has no result yet. Its row stores "open" (the enum's
  // neutral value) but showing that reads as a live position; the badge
  // follows the status instead.
  // "break_even" is the stored value, not a word to show anyone.
  const label = status === "pending" ? "pending" : result === "break_even" ? "break even" : result;
  return <span className={`inline-block first-letter:uppercase ${colors[result]}`}>{label}</span>;
}
