import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getUserIdFromHeader } from "@/lib/supabase/auth";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { listCommissionRules } from "@/lib/commissions/queries";
import { resolveCommission } from "@/lib/commissions/calculate";
import { computeDerivedFields } from "@/lib/trades/compute";
import { settleClosedResult } from "@/lib/trades/result";
import type { Trade, TradeCoreFields } from "@/lib/trades/types";
import { logEvent, SERVER_SESSION_ID } from "@/lib/tracking/log";
import { safeFailureMessage } from "@/lib/api/server-error";

// How many row updates to have in flight at once. Each is its own PATCH
// against PostgREST (a single bulk upsert would risk nulling columns absent
// from the payload), so this bounds the burst without serialising the whole
// backfill.
const CONCURRENCY = 20;

/**
 * Retroactively re-prices every trade against the current commission rules
 * and rewrites its P&L. Deliberately manual rather than automatic: applying
 * new rules to closed history silently restates the dashboard, win rate, and
 * account balance, which should be a decision the user makes on purpose.
 */
export async function POST() {
  const userId = await getUserIdFromHeader();
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = await createClient();

  const rules = await listCommissionRules(supabase);

  // fetchAllRows: a bulk re-price that silently stops at the 1,000-row page
  // cap would leave old and new commission logic mixed in one dataset.
  let trades: Trade[];
  try {
    // The narrow column list means the client infers a shape narrower than
    // Trade -- fetch untyped and cast once, same as the other call sites.
    const BASE =
      "id, ticker, mode, asset_type, market, status, result, direction, entry_price, exit_price, stop_loss, take_profit, shares, risk_amount, commission, commission_manual, order_type";
    const load = (columns: string) =>
      fetchAllRows<Record<string, unknown>>((from, to) =>
        // A runtime column list: the client can't type it, so it is cast once here.
        supabase.from("trades").select(columns).eq("mode", "trade").order("id", { ascending: true }).range(from, to) as unknown as PromiseLike<{
          data: Record<string, unknown>[] | null;
          error: { message?: string; code?: string } | null;
        }>,
      );
    // commission_rule_id (a fee chosen on the trade) arrives with 0056; until
    // it is applied, recalculate as before, by matching alone.
    // partial_exits (0079) the same way: each sale pays its own exit fee.
    // lots (0084) too: a forex fee is per lot.
    const FEE = `${BASE}, commission_rule_id`;
    const PARTIAL = `${FEE}, partial_exits`;
    let loaded: Record<string, unknown>[] | null = null;
    for (const columns of [`${PARTIAL}, lots`, PARTIAL, FEE, BASE]) {
      try {
        loaded = await load(columns);
        break;
      } catch (error) {
        if ((error as { code?: string }).code !== "42703" || columns === BASE) throw error;
      }
    }
    trades = (loaded ?? []) as unknown as Trade[];
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === "PGRST205" || code === "42P01" || code === "42703") {
      return NextResponse.json(
        { error: "Commissions aren't set up yet — migration 0022 still needs to be run." },
        { status: 503 },
      );
    }
    throw error;
  }
  let updated = 0;
  let skipped = 0;
  const failures: string[] = [];

  const pending = trades.filter((trade) => {
    // A hand-entered commission is the user's own number for that fill --
    // a bulk re-price must never overwrite it.
    if (trade.commission_manual) {
      skipped += 1;
      return false;
    }
    return true;
  });

  for (let i = 0; i < pending.length; i += CONCURRENCY) {
    const batch = pending.slice(i, i + CONCURRENCY);
    const results = await Promise.all(
      batch.map(async (trade) => {
        const commission = resolveCommission(rules, {
          mode: trade.mode,
          asset_type: trade.asset_type,
          market: trade.market,
          status: trade.status,
          direction: trade.direction,
          entry_price: trade.entry_price,
          exit_price: trade.exit_price,
          shares: trade.shares,
          ticker: trade.ticker,
          lots: trade.lots,
          order_type: trade.order_type,
          commission_rule_id: (trade as { commission_rule_id?: string | null }).commission_rule_id ?? null,
          partial_exits: trade.partial_exits,
        });

        const derived = computeDerivedFields({
          ...(trade as unknown as TradeCoreFields),
          commission,
        });

        // A new rule can flip a closed trade's net result -- a thin winner
        // becomes a loss once a fee applies. Without this, dollar_pl updates
        // but the Win/Loss badge doesn't, so a recalculated trade can show a
        // result that contradicts its own (now correct) P/L. Left untouched
        // for anything not closed -- settleClosedResult's job is deciding
        // a *finished* trade's outcome, not overwriting "open"/"pending".
        const resultPatch =
          trade.status === "closed" ? { result: settleClosedResult(derived.dollar_pl, trade.result, trade) } : {};

        const { error: updateError } = await supabase
          .from("trades")
          .update({ commission, ...derived, ...resultPatch })
          .eq("id", trade.id);

        // The database's own wording stays in the server log (3.4).
        return updateError ? safeFailureMessage("commissions.recalculate_failed", updateError, { tradeId: trade.id }) : null;
      }),
    );

    for (const message of results) {
      if (message) failures.push(message);
      else updated += 1;
    }
  }

  void logEvent(userId, SERVER_SESSION_ID, "commissions_recalculated", {
    updated,
    skipped,
    failed: failures.length,
  });

  return NextResponse.json({
    updated,
    skipped,
    failed: failures.length,
    // Surfacing one representative message is enough for the user to act on;
    // the full list would just be the same DB error repeated N times.
    error: failures[0] ?? null,
  });
}
