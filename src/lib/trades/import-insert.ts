import type { SupabaseClient } from "@supabase/supabase-js";
import { log } from "@/lib/observability/log";
import { isRowLimitError } from "@/lib/limits";

const BATCH = 500;
/** Extra requests one import may spend finding the rows a batch was refused for. */
const MAX_SPLITS = 100;

export interface InsertOutcome {
  /** Positions in `rows` of what was saved. */
  saved: number[];
  /** Positions of rows the database won't take as they are. */
  refused: number[];
  /** How many weren't saved because the database couldn't be reached. */
  failed: number;
  /** The account's cap on trades (0067) was met; the rest weren't tried. */
  limitReached: boolean;
}

/** A value the database refuses (22xxx: bad data, 23xxx: broken constraint). */
const isBadRow = (error: { code?: string }) => /^2[23]/.test(error.code ?? "");

/**
 * Saves imported trades a batch at a time. A batch is one statement, so one
 * bad row refuses all 500: that batch is halved until the bad row stands
 * alone, and the others are saved.
 */
export async function insertTrades(supabase: SupabaseClient, rows: Record<string, unknown>[]): Promise<InsertOutcome> {
  const out: InsertOutcome = { saved: [], refused: [], failed: 0, limitReached: false };
  let splits = 0;

  async function insert(from: number, to: number): Promise<void> {
    if (out.limitReached || from >= to) return;
    const { error } = await supabase.from("trades").insert(rows.slice(from, to));
    const positions = () => Array.from({ length: to - from }, (_, i) => from + i);
    if (!error) out.saved.push(...positions());
    else if (isRowLimitError(error)) out.limitReached = true;
    else if (!isBadRow(error)) {
      log.error("import.batch_failed", { error });
      out.failed += to - from;
    } else if (to - from === 1 || splits >= MAX_SPLITS) {
      log.error("import.rows_refused", { error });
      out.refused.push(...positions());
    } else {
      splits += 1;
      const middle = Math.ceil((from + to) / 2);
      await insert(from, middle);
      await insert(middle, to);
    }
  }

  for (let i = 0; i < rows.length; i += BATCH) await insert(i, Math.min(i + BATCH, rows.length));
  return out;
}

export const REFUSED_MESSAGE = "not saved: one of its values is too long or out of range";
export const NOTHING_SAVED_MESSAGE = "Couldn't save these trades. Nothing was saved. Try again in a moment.";
export const failedMessage = (n: number) =>
  `${n} ${n === 1 ? "trade wasn't" : "trades weren't"} saved. Import the same rows again: the ones already saved are skipped.`;
