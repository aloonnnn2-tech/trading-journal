import { isDeepStrictEqual } from "node:util";
import type { Trade } from "./types";

// Did a save change anything about the trade? `updated_at` moves on every
// write, so it is left out. Decides whether a save counts as an edit
// ("trade_edited"). Server only: it uses node:util.
export function tradeChanged(before: Trade, after: Trade): boolean {
  const { updated_at: _before, ...was } = before;
  const { updated_at: _after, ...is } = after;
  return !isDeepStrictEqual(was, is);
}
