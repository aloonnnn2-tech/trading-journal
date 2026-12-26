import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAllRows } from "@/lib/supabase/fetch-all";

// "Already in your journal": the same symbol, side, entry day, exit day and
// both prices, and the same size when both have one. The import page marks
// these rows and the server leaves them out, by this one rule.

export interface ComparableTrade {
  ticker?: unknown;
  direction?: unknown;
  entry_date?: unknown;
  exit_date?: unknown;
  entry_price?: unknown;
  exit_price?: unknown;
  shares?: unknown;
}

/** Sizes on file for each trade key. Plain arrays: the page is sent it. */
export type JournalIndex = Record<string, (number | null)[]>;

const day = (v: unknown) => (typeof v === "string" ? v.slice(0, 10) : "");
const price = (v: unknown) => (v == null || v === "" || !Number.isFinite(Number(v)) ? "" : String(Number(v)));
const size = (v: unknown) => (price(v) === "" ? null : Math.abs(Number(v)));

/** Null when there is too little to call two trades the same one. */
export function tradeKey(t: ComparableTrade): string | null {
  const ticker = String(t.ticker ?? "").trim().toUpperCase();
  const entry = price(t.entry_price);
  if (!ticker || !entry || !(day(t.entry_date) || day(t.exit_date))) return null;
  return [ticker, t.direction ?? "", day(t.entry_date), entry, day(t.exit_date), price(t.exit_price)].join("|");
}

export function indexTrades(trades: ComparableTrade[]): JournalIndex {
  const index: JournalIndex = {};
  for (const t of trades) {
    const key = tradeKey(t);
    if (key) (index[key] ??= []).push(size(t.shares));
  }
  return index;
}

export function isInJournal(t: ComparableTrade, index: JournalIndex): boolean {
  const key = tradeKey(t);
  if (!key || !Object.prototype.hasOwnProperty.call(index, key)) return false;
  const shares = size(t.shares);
  return index[key].some((s) => s === null || shares === null || Math.abs(s - shares) < 1e-6);
}

/** Every trade of the caller's, reduced to what the rule compares. */
export async function loadJournalIndex(supabase: SupabaseClient): Promise<JournalIndex> {
  const rows = await fetchAllRows<ComparableTrade>((from, to) =>
    supabase
      .from("trades")
      .select("ticker, direction, entry_date, exit_date, entry_price, exit_price, shares")
      .not("entry_price", "is", null)
      .order("id", { ascending: true })
      .range(from, to),
  );
  return indexTrades(rows);
}
