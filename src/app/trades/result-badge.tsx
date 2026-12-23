import type { Trade } from "@/lib/trades/types";

// Shared by the trade list and its side panel.
export function ResultBadge({ result, status }: { result: Trade["result"]; status: Trade["status"] }) {
  const colors: Record<Trade["result"], string> = {
    open: "bg-zinc-200 dark:bg-zinc-700 text-zinc-700 dark:text-zinc-200",
    win: "bg-profit/15 text-profit dark:bg-profit/15",
    loss: "bg-loss/15 text-loss dark:bg-loss/15",
    break_even: "bg-zinc-200 dark:bg-zinc-700 text-zinc-700 dark:text-zinc-200",
  };
  // A resting order has no result yet. Its row stores "open" (the enum's
  // neutral value) but showing that reads as a live position; the badge
  // follows the status instead.
  // "break_even" is the stored value, not a word to show anyone.
  const label = status === "pending" ? "pending" : result === "break_even" ? "break even" : result;
  return <span className={`rounded-full px-2 py-0.5 text-xs first-letter:uppercase inline-block ${colors[result]}`}>{label}</span>;
}
