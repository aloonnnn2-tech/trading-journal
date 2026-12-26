import { NextResponse } from "next/server";
import { serverSecret } from "@/lib/server-env";
import { isMissingColumnError } from "@/lib/supabase/errors";
import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { fetchDayRange, fetchYahooBars, guessYahooSymbol } from "@/lib/market-data/yahoo";
import { takeYahooSlot } from "@/lib/rate-limits/daily";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import {
  decideAutoExecution,
  minuteBarsNeededSince,
  hasLapsed,
  describeAutoExecution,
  isWatchable,
  type AutoExecutableTrade,
} from "@/lib/trades/auto-execute";
import { computeDerivedFields } from "@/lib/trades/compute";
import { settleClosedResult } from "@/lib/trades/result";
import { listCommissionRules } from "@/lib/commissions/queries";
import { resolveCommission } from "@/lib/commissions/calculate";
import type { Trade, TradeCoreFields } from "@/lib/trades/types";

// Uses the Node runtime for `node:crypto` (timing-safe secret comparison)
// and because a sweep can outrun the Edge runtime's limits.
export const runtime = "nodejs";
// Never cache: each run must read current trades and live prices.
export const dynamic = "force-dynamic";

/** How many distinct tickers to price at once. Yahoo's endpoint is
 *  unofficial and undocumented on rate limits, so this stays modest. */
const PRICE_CONCURRENCY = 5;

/** How many trade updates to run at once. Sequential awaits made a large
 *  sweep linger; unbounded parallelism would hammer PostgREST instead. */
const UPDATE_CONCURRENCY = 10;

interface WatchedTrade extends AutoExecutableTrade {
  id: string;
  user_id: string;
  ticker: string;
  asset_type: string | null;
  market: string | null;
  result: Trade["result"];
  exit_price: number | null;
  shares: number | null;
  dollar_amount: number | null;
  risk_amount: number | null;
  commission: number | null;
  commission_manual: boolean;
}

/** Constant-time compare so the secret can't be recovered by timing. */
function secretMatches(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function authorize(request: Request): { ok: true } | { ok: false; status: number; error: string } {
  const expected = serverSecret("CRON_SECRET");
  if (!expected) {
    // Fail closed. An unset secret must never mean "open to everyone" --
    // this endpoint can modify every user's trades.
    return { ok: false, status: 503, error: "CRON_SECRET is not configured" };
  }

  const header = request.headers.get("authorization") ?? "";
  const provided = header.startsWith("Bearer ") ? header.slice("Bearer ".length) : "";
  if (!provided || !secretMatches(provided, expected)) {
    return { ok: false, status: 401, error: "Unauthorized" };
  }
  return { ok: true };
}

/**
 * Sweeps every user's watchable trades and advances any whose price levels
 * have been touched — the background counterpart to the in-browser
 * `useAutoExecuteTrade` hook, which only runs while a trade's page is open.
 * Both call the same `decideAutoExecution`, so a trade advances identically
 * whichever notices first.
 *
 * Triggered by a Netlify scheduled function (see netlify/functions/) with a
 * shared secret. Safe to run repeatedly: a trade that has already advanced
 * no longer satisfies `isWatchable`, so a re-run is a no-op.
 */
export async function POST(request: Request) {
  const auth = authorize(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  // `?dryRun=1` reports exactly what would change without writing anything.
  // This endpoint mutates every user's trades at once, so there has to be a
  // way to inspect a sweep before letting it run -- verifying it by simply
  // running it means the verification *is* the mutation.
  const dryRun = new URL(request.url).searchParams.get("dryRun") === "1";

  const startedAt = Date.now();
  const supabase = createAdminClient();

  // Only the columns the decision and the P&L recompute need. fetchAllRows:
  // the silent 1,000-row page cap would otherwise mean some users' pending
  // orders are simply never watched, with nothing anywhere saying so.
  const failures: string[] = [];

  // Migrations here are applied by hand, so there is always a window where
  // this code is deployed and 0039 is not. Naming the new columns would make
  // the whole sweep 500 in that window and stop every user's orders being
  // watched at all, so a missing column falls back to the pre-0039 column
  // list. Those trades then have no order_type, which decideAutoExecution
  // already treats as "unspecified" and fills on a bracket, exactly as it did
  // before this feature existed.
  const LEGACY_COLUMNS =
    "id, user_id, mode, ticker, asset_type, market, status, result, direction, entry_price, exit_price, stop_loss, take_profit, shares, dollar_amount, risk_amount, entry_date, commission, commission_manual";
  const ORDER_COLUMNS = `${LEGACY_COLUMNS}, order_type, limit_price, time_in_force, created_at`;
  // The fee chosen on a trade (0056). Without it a background fill or close
  // was re-priced by automatic matching, silently replacing the user's choice.
  const FEE_COLUMNS = `${ORDER_COLUMNS}, commission_rule_id`;
  // When each level was last set (0078), so a level is judged only on
  // prices since then -- see decideAutoExecution.
  const LEVEL_COLUMNS = `${FEE_COLUMNS}, entry_levels_set_at, stop_loss_set_at, take_profit_set_at`;
  // Partial sells (0079): a stop or target after some sales closes only the
  // shares left, and the P&L must count the sales.
  const PARTIAL_COLUMNS = `${LEVEL_COLUMNS}, partial_exits`;
  // Lots (0084): P/L and fees of a forex or gold trade depend on them.
  const LOT_COLUMNS = `${PARTIAL_COLUMNS}, lots`;

  const loadTrades = (columns: string) =>
    fetchAllRows<WatchedTrade>((from, to) =>
      supabase
        .from("trades")
        .select(columns)
        .in("status", ["pending", "open"])
        .eq("mode", "trade")
        .order("id", { ascending: true })
        .range(from, to) as unknown as PromiseLike<{
        data: WatchedTrade[] | null;
        error: { message?: string; code?: string } | null;
      }>,
    );

  // Fullest column list first, then one migration fewer at a time, so a
  // pending 0056 doesn't also cost the order-type columns of 0039.
  let data: WatchedTrade[] | null = null;
  for (const columns of [LOT_COLUMNS, PARTIAL_COLUMNS, LEVEL_COLUMNS, FEE_COLUMNS, ORDER_COLUMNS, LEGACY_COLUMNS]) {
    try {
      data = await loadTrades(columns);
      break;
    } catch (error) {
      if (isMissingColumnError(error) && columns !== LEGACY_COLUMNS) continue;
      const message = (error as { message?: string }).message ?? "unknown";
      return NextResponse.json({ error: `Could not load trades: ${message}` }, { status: 500 });
    }
  }
  if (!data) return NextResponse.json({ error: "Could not load trades" }, { status: 500 });

  // ---- Day orders that outlived their session --------------------------
  //
  // Handled before anything touches the price feed, because an expiry is not
  // a fill: nothing was touched, so there is no quote to fetch. A lapsed order
  // is retired even on a day the market-data provider is unreachable.
  //
  // The user's own timezone decides when their day ended, matching how the
  // rest of the app buckets time. Settings are read once per user rather than
  // once per trade.
  const timezones = new Map<string, string | null>();
  const lapsed: WatchedTrade[] = [];
  for (const trade of data) {
    if (trade.time_in_force !== "day" || trade.status !== "pending") continue;
    if (!timezones.has(trade.user_id)) {
      const { data: settings } = await supabase
        .from("user_settings")
        .select("timezone")
        .eq("user_id", trade.user_id)
        .maybeSingle();
      timezones.set(trade.user_id, settings?.timezone ?? null);
    }
    if (hasLapsed(trade, new Date(), timezones.get(trade.user_id) ?? null)) lapsed.push(trade);
  }

  if (!dryRun) {
    for (const trade of lapsed) {
      const { error } = await supabase
        .from("trades")
        .update({ status: "expired" })
        .eq("id", trade.id);
      if (error) failures.push(`${trade.ticker} (${trade.id}): expiry failed: ${error.message}`);
    }
  }

  const lapsedIds = new Set(lapsed.map((t) => t.id));
  const watched = data.filter(
    (trade) => !lapsedIds.has(trade.id) && isWatchable(trade) && trade.ticker.trim() !== "",
  );

  if (watched.length === 0) {
    return NextResponse.json({
      dryRun,
      scanned: 0,
      executed: 0,
      tickers: 0,
      expired: lapsed.length,
      expiredDetails: lapsed.map((t) => `${t.ticker} (${t.id})`),
      failures,
      ms: Date.now() - startedAt,
    });
  }

  // Resolve to Yahoo's symbol form the same way the chart does (crypto
  // needs "BTC-USD", not "BTCUSD"), then one lookup per distinct symbol
  // rather than per trade -- several users watching AAPL is one request.
  const symbolFor = (t: WatchedTrade) => guessYahooSymbol(t.ticker, t.asset_type);
  const symbols = [...new Set(watched.map(symbolFor).filter(Boolean))];
  const prices = new Map<
    string,
    {
      dayHigh: number | null;
      dayLow: number | null;
      quoteTime: Date | null;
      currentPrice: number | null;
      minuteBars?: { time: number; high: number; low: number }[] | null;
    }
  >();

  // A level set within the last day is judged on prices since it was set,
  // which takes one-minute bars (the day's high/low includes the minutes
  // before it existed). Earliest time needed per symbol, so one request
  // covers every such trade on it.
  const barsSince = new Map<string, number>();
  for (const trade of watched) {
    const since = minuteBarsNeededSince(trade, new Date());
    if (since === null) continue;
    const symbol = symbolFor(trade);
    const prev = barsSince.get(symbol);
    if (prev === undefined || since < prev) barsSince.set(symbol, since);
  }

  for (let i = 0; i < symbols.length; i += PRICE_CONCURRENCY) {
    const batch = symbols.slice(i, i + PRICE_CONCURRENCY);
    await Promise.all(
      batch.map(async (symbol) => {
        // Same app-wide Yahoo ceiling as the chart: a busy minute skips the
        // symbol until the next sweep (15 minutes) rather than piling on.
        if (!(await takeYahooSlot())) {
          failures.push(`${symbol}: Yahoo ceiling reached, retried next sweep`);
          return;
        }
        try {
          const range = await fetchDayRange(symbol);
          if (!range) {
            failures.push(`${symbol}: no price data`);
            return;
          }
          const since = barsSince.get(symbol);
          let minuteBars: { time: number; high: number; low: number }[] | null = null;
          if (since !== undefined && (await takeYahooSlot())) {
            // Regular hours only: stops and targets normally don't trigger
            // pre- or after-market. A failed fetch leaves null, and the
            // decision falls back to the live price -- never the day range.
            const result = await fetchYahooBars(symbol, {
              interval: "1m",
              period1: Math.floor(since / 1000) - 60,
              period2: Math.floor(Date.now() / 1000),
              prePost: false,
            }).catch(() => null);
            minuteBars = result ? result.bars.map((b) => ({ time: b.time, high: b.high, low: b.low })) : null;
            if (!result) failures.push(`${symbol}: no minute bars (live price used)`);
          }
          prices.set(symbol, { ...range, minuteBars });
        } catch (err) {
          failures.push(`${symbol}: ${(err as Error).message}`);
        }
      }),
    );
  }

  // Commission rules are per-user and this client bypasses RLS, so they're
  // loaded per user id and cached for the sweep.
  //
  // Caches the in-flight *promise*, not the resolved value -- caching the
  // value looks like it deduplicates but doesn't: batches process up to
  // UPDATE_CONCURRENCY trades at once, and if two trades for the same user
  // land in the same batch, both call rulesFor before either's
  // listCommissionRules has resolved, both see a cache miss, and both fire
  // the same Supabase round trip the comment above claims happens once.
  // Assigning the promise synchronously, before any await, is what actually
  // makes the second caller see the first one's request already in flight.
  const rulesByUser = new Map<string, ReturnType<typeof listCommissionRules>>();
  function rulesFor(userId: string) {
    let pending = rulesByUser.get(userId);
    if (!pending) {
      pending = listCommissionRules(supabase, userId);
      rulesByUser.set(userId, pending);
    }
    return pending;
  }

  const executed: { id: string; ticker: string; message: string }[] = [];
  const now = new Date();

  // Decide first (pure, cheap), then write in bounded-concurrency chunks --
  // a sweep with many triggers shouldn't serialize one DB round trip per
  // trade, and the decisions don't depend on each other.
  const triggered: { trade: WatchedTrade; decision: NonNullable<ReturnType<typeof decideAutoExecution>> }[] = [];
  for (const trade of watched) {
    const levels = prices.get(symbolFor(trade));
    if (!levels) continue;
    const decision = decideAutoExecution(trade, levels, now);
    if (decision) triggered.push({ trade, decision });
  }

  for (let i = 0; i < triggered.length; i += UPDATE_CONCURRENCY) {
    const batch = triggered.slice(i, i + UPDATE_CONCURRENCY);
    await Promise.all(
      batch.map(async ({ trade, decision }) => {
       // One trade must not take the sweep down with it. rulesFor() is a
       // live Supabase read, and a throw from it rejected the whole
       // Promise.all: the route 500'd, every remaining batch was abandoned,
       // and the report of the trades already written was thrown away with
       // it -- writes that had really happened, with nothing left saying so.
       // Failures are collected per trade, the same as an update error.
       try {
        // Apply the same derived-field pipeline a normal edit goes through,
        // so an auto-closed trade lands with correct commission and net P&L
        // rather than a status change alone.
        // A fill never moves the entry price (auto-execute.ts): the trader
        // confirms the real one afterwards, through the normal edit path,
        // which re-derives dollar amount and risk then.
        const merged = { ...trade, ...decision.changes } as unknown as Trade;
        const commission = trade.commission_manual
          ? trade.commission
          : resolveCommission(await rulesFor(trade.user_id), {
              mode: merged.mode,
              asset_type: merged.asset_type,
              market: merged.market,
              status: merged.status,
              direction: merged.direction,
              entry_price: merged.entry_price,
              exit_price: merged.exit_price,
              shares: merged.shares,
              ticker: merged.ticker,
              lots: merged.lots,
              order_type: merged.order_type,
              commission_rule_id: (merged as { commission_rule_id?: string | null }).commission_rule_id ?? null,
              partial_exits: merged.partial_exits,
            });

        const derived = computeDerivedFields({
          ...(merged as unknown as TradeCoreFields),
          commission,
        });

        // Result is derived from the commission-net dollar_pl computed just
        // above, not assumed from which level was touched -- a thin
        // take-profit margin can still net a loss once commission lands.
        // settleClosedResult (not resultFromPL) matters here: nothing
        // requires a watched trade to carry a share count, so dollar_pl can
        // come back null. It then keeps a result the user already picked, and
        // otherwise records break-even instead of a "closed" + "open" pair.
        const result = merged.status !== "closed" ? undefined : settleClosedResult(derived.dollar_pl, merged.result, merged);

        if (!dryRun) {
          const { error: updateError } = await supabase
            .from("trades")
            .update({ ...decision.changes, ...(result ? { result } : {}), commission, ...derived })
            .eq("id", trade.id)
            // Scoped by user_id as well as id: RLS is off on this client, so
            // the filter that normally guarantees ownership must be explicit.
            .eq("user_id", trade.user_id);

          if (updateError) {
            failures.push(`${trade.ticker} (${trade.id}): ${updateError.message}`);
            return;
          }
        }
        executed.push({ id: trade.id, ticker: trade.ticker, message: describeAutoExecution(decision) });
       } catch (error) {
         failures.push(
           `${trade.ticker} (${trade.id}): ${error instanceof Error ? error.message : String(error)}`,
         );
       }
      }),
    );
  }

  // Housekeeping that rides the nightly run because it already holds the
  // service-role client: drop per-click analytics rows older than 90 days
  // (migration 0043). Every click is a row, so without this the table grows
  // without bound; the meaningful-action events are untouched. Best-effort
  // and never on a dry run -- a prune failure must not fail the sweep.
  let clicksPruned: number | null = null;
  if (!dryRun) {
    try {
      const { data, error } = await supabase.rpc("prune_click_events", { p_days: 90 });
      if (!error && typeof data === "number") clicksPruned = data;
    } catch {
      // Reported as null below rather than thrown.
    }
  }

  return NextResponse.json({
    dryRun,
    scanned: watched.length,
    tickers: symbols.length,
    executed: executed.length,
    details: executed,
    clicksPruned,
    // Reported separately from `executed` because an expiry is not a fill:
    // nothing was touched and no price was involved. Counted on a dry run too,
    // so the sweep can be inspected before it is trusted to write.
    expired: lapsed.length,
    expiredDetails: lapsed.map((t) => `${t.ticker} (${t.id})`),
    failures,
    ms: Date.now() - startedAt,
  });
}
