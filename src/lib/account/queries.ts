import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { MONTHLY_COST_NOTE_PREFIX, isMonthlyCostNote } from "@/lib/monthly-costs/due";
import { isMissingColumnError } from "@/lib/supabase/errors";
import { summarizePartialExits } from "@/lib/trades/partial-exits";
import type { TradeDirection } from "@/lib/trades/types";

interface CommittedRow {
  mode: string;
  entry_price: number | null;
  shares: number | null;
  lots?: number | null;
  position_size: number | null;
  custom_fields: Record<string, unknown> | null;
  direction: TradeDirection | null;
  partial_exits?: unknown;
}

export interface AccountTransaction {
  id: string;
  user_id: string;
  amount: number;
  note: string | null;
  created_at: string;
}

export interface AccountBalance {
  /** Net of all manual deposits/withdrawals. */
  deposited: number;
  /** Realized P/L summed across every trade that has a computed dollar_pl. */
  tradePL: number;
  /** deposited + tradePL — the cash currently in the account. */
  balance: number;
  /** Capital tied up in open positions plus reserved for pending orders (see
   *  costOf/investmentCostOf below) -- trade-mode positions by
   *  position_size/entry_price*shares, investment-mode positions by
   *  average_cost*total_shares. Pending orders already have a position_size
   *  set aside for them (see scripts/seed-fake-data.mjs), so they reserve
   *  cash the same as an open position, not just once filled. */
  committedCash: number;
  /** balance - committedCash — what's actually free to put into a new trade. */
  availableCash: number;
  /** False until the user records their first deposit; the feature stays
   *  dormant before that. */
  hasTransactions: boolean;
}

// Error codes for "table doesn't exist": PGRST205 is what Supabase's
// PostgREST actually returns when the table is absent from its schema cache
// (verified against this project's live instance); 42P01 is raw Postgres's
// undefined_table, kept as a belt-and-suspenders match. If the app deploys
// before migration 0016 has been run against Supabase, the ledger table is
// missing -- treat that as "no transactions yet" so the dashboard and trade
// creation keep working instead of 500ing.
const MISSING_TABLE_CODES = new Set(["PGRST205", "42P01"]);
const isMissingTable = (error: { code?: string }) =>
  MISSING_TABLE_CODES.has(error.code ?? "");

// What an open position "costs" -- prefers position_size (the number the
// user explicitly allocated to the trade); falls back to entry_price * shares
// (same basis dollar_pl is computed from) when position_size was never set,
// e.g. for trades logged before this field existed or via CSV import.
//
// A trade sized in lots is on margin: entry x units is its full value (0.05
// lots of EURUSD is about $5,800), not cash tied up. It counts only the margin
// the user entered, which position_size holds. Mirrored in dashboard_stats (0084).
function costOf(trade: {
  position_size: number | null;
  entry_price: number | null;
  shares: number | null;
  lots?: number | null;
}): number {
  if (trade.position_size != null) return Number(trade.position_size);
  if (trade.lots != null) return 0;
  if (trade.entry_price != null && trade.shares != null) {
    return Number(trade.entry_price) * Number(trade.shares);
  }
  return 0;
}

// Investment-mode equivalent of costOf() -- investment trades don't have
// entry_price/shares/position_size (that whole card is hidden in
// TradeCard.tsx for isInvestment), so an open position's cost basis lives
// instead in the seeded default custom fields "Average Cost"
// (average_cost) and "Total Shares" (total_shares), per
// supabase/migrations/0002_seed_default_fields.sql. Falls back to 0 (same
// as costOf) if either has been cleared, renamed away from, or was never
// filled in -- silently under-counting is consistent with how costOf
// already treats an incomplete trade-mode position.
function investmentCostOf(customFields: Record<string, unknown> | null): number {
  const avgCost = Number(customFields?.average_cost);
  const totalShares = Number(customFields?.total_shares);
  if (Number.isFinite(avgCost) && Number.isFinite(totalShares)) return avgCost * totalShares;
  return 0;
}

// Balance is always derived, never stored: manual adjustments come from the
// account_transactions ledger, and every trade win/loss flows in through
// trades.dollar_pl (recomputed server-side on each trade update), so the
// cash figure tracks trade results automatically -- including when a trade
// is edited or deleted later. committedCash/availableCash are derived the
// same way from currently-open-or-pending trades, so they never go stale
// either.
// Split into two narrow queries rather than one `select(5 columns)` over
// every trade. This runs on every dashboard view and every trade
// page, so it's on a hot path: the P/L sum only
// needs one column and only from rows that have a P/L, and the committed-
// cash sum only needs the three cost columns from open/pending trades
// (typically a handful). The old single query pulled all five columns for
// every trade the user has ever logged, including the thousands of closed
// ones that contribute nothing to committedCash.
export async function getAccountBalance(supabase: SupabaseClient): Promise<AccountBalance> {
  // fetchAllRows on all three: these are sums, and PostgREST's silent
  // 1,000-row page cap would otherwise truncate them past that count --
  // an account balance that quietly stops including older trades' P/L is
  // the single worst number in the app to get wrong, since risk % is
  // worked out from it. The `.order("id")` on each keeps offset pagination
  // deterministic.
  const COMMITTED = "mode, entry_price, shares, position_size, custom_fields, direction";
  const loadCommitted = (columns: string) =>
    fetchAllRows<CommittedRow>((from, to) =>
      // A runtime column list: the client can't type it, so it is cast once here.
      supabase
        .from("trades")
        .select(columns)
        .in("status", ["open", "pending"])
        .order("id")
        .range(from, to) as unknown as PromiseLike<{
        data: CommittedRow[] | null;
        error: { message?: string; code?: string } | null;
      }>,
    );

  const [txRows, plRows, committedRows] = await Promise.all([
    fetchAllRows<{ amount: number; note: string | null }>((from, to) =>
      supabase.from("account_transactions").select("amount, note").order("id").range(from, to),
    ).catch((error: { code?: string }) => {
      // Migration 0016 not applied yet: treat as "no transactions", same
      // dormant-feature behavior as before.
      if (isMissingTable(error)) return null;
      throw error;
    }),
    // Realized, not merely computable: dollar_pl only needs an entry price,
    // an exit price, and a share count -- none of which require the trade
    // to actually be closed. Typing a hypothetical exit price to preview a
    // number, without flipping status, made that preview count as cash that
    // had actually landed. Requiring status = closed is what "realized"
    // means here; mirrored in the dashboard_stats RPC (see migration 0025).
    fetchAllRows<{ dollar_pl: number | null }>((from, to) =>
      supabase
        .from("trades")
        .select("dollar_pl")
        .eq("status", "closed")
        .not("dollar_pl", "is", null)
        .order("id")
        .range(from, to),
    ),
    // Open AND pending: a pending limit/stop order already has its
    // position_size set aside for it (see scripts/seed-fake-data.mjs), so
    // it reserves cash the moment it's placed, not just once it triggers
    // into "open". Excluding pending orders here made availableCash
    // overstate what's
    // actually free by however much was sitting in pending orders.
    // partial_exits (0079) when it exists; before that, no trade has sales.
    // lots (0084) the same way.
    loadCommitted(`${COMMITTED}, partial_exits, lots`)
      .catch((error: unknown) => {
        if (!isMissingColumnError(error)) throw error;
        return loadCommitted(`${COMMITTED}, partial_exits`);
      })
      .catch((error: unknown) => {
        if (!isMissingColumnError(error)) throw error;
        return loadCommitted(COMMITTED);
      }),
  ]);

  if (txRows === null) {
    return {
      deposited: 0,
      tradePL: 0,
      balance: 0,
      committedCash: 0,
      availableCash: 0,
      hasTransactions: false,
    };
  }

  const deposited = txRows.reduce((sum, row) => sum + Number(row.amount), 0);
  // Partial sells on positions still open: the profit has landed (gross --
  // an open trade's fees aren't counted here yet, as before), and the sold
  // part no longer ties up cash. Once the trade closes, its dollar_pl above
  // carries all of it.
  let openRealized = 0;
  const closedPL = plRows.reduce((sum, row) => sum + Number(row.dollar_pl ?? 0), 0);
  const committedCash = committedRows.reduce((sum, row) => {
    if (row.mode === "investment") return sum + investmentCostOf(row.custom_fields);
    const summary = summarizePartialExits(row);
    if (summary.sales.length === 0 || row.shares == null || Number(row.shares) === 0) return sum + costOf(row);
    openRealized += summary.realizedGross ?? 0;
    const heldFraction = Math.max(summary.remainingShares ?? 0, 0) / Math.abs(Number(row.shares));
    return sum + costOf(row) * heldFraction;
  }, 0);
  const tradePL = closedPL + openRealized;

  const balance = deposited + tradePL;

  return {
    deposited,
    tradePL,
    balance,
    committedCash,
    availableCash: balance - committedCash,
    // Monthly costs alone don't switch cash tracking on: someone who never
    // entered a deposit would suddenly get a negative "balance" driving risk
    // %. They still count once real entries exist.
    hasTransactions: txRows.some((row) => !isMonthlyCostNote(row.note)),
  };
}

/**
 * Whether the ledger holds any entry the user made themselves -- a deposit or
 * withdrawal, not one a monthly cost took. For the dashboard RPC, whose
 * has_transactions counts every row.
 */
export async function hasOwnCashEntries(supabase: SupabaseClient): Promise<boolean | null> {
  const { data, error } = await supabase
    .from("account_transactions")
    .select("id")
    .or(`note.is.null,note.not.like."${MONTHLY_COST_NOTE_PREFIX}*"`)
    .limit(1);
  if (error) return null;
  return (data?.length ?? 0) > 0;
}

export async function listAccountTransactions(
  supabase: SupabaseClient,
  limit = 20,
): Promise<AccountTransaction[]> {
  const { data, error } = await supabase
    .from("account_transactions")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limit);

  if (error && isMissingTable(error)) return [];
  if (error) throw error;
  return data as AccountTransaction[];
}

export async function addAccountTransaction(
  supabase: SupabaseClient,
  userId: string,
  amount: number,
  note?: string,
): Promise<AccountTransaction> {
  const { data, error } = await supabase
    .from("account_transactions")
    .insert({ user_id: userId, amount, note: note ?? null })
    .select()
    .single();

  if (error) throw error;
  return data as AccountTransaction;
}

// Returns whether a row was actually deleted, mirroring deleteTrade, so the
// route can 404 for ids that don't exist or belong to another user.
export async function deleteAccountTransaction(
  supabase: SupabaseClient,
  id: string,
): Promise<boolean> {
  const { data, error } = await supabase
    .from("account_transactions")
    .delete()
    .eq("id", id)
    .select("id");

  if (error) throw error;
  return (data?.length ?? 0) > 0;
}
