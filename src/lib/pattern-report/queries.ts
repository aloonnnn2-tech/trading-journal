import type { SupabaseClient } from "@supabase/supabase-js";
import { buildMistakeTrades } from "@/lib/mistakes/queries";
import { log } from "@/lib/observability/log";
import { loadPeriodRuleAdherence } from "@/lib/overall-rules/load";
import { isMissingColumnError } from "@/lib/settings/queries";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { REPORT_TRADES } from "@/lib/trades/backfill";
import { buildPatternReport, type PatternReport, type ReportTrade } from "./report";

// Loads what the pattern report reads. Same trades as every other statistic
// (closed, with an exit date and a P/L, not investments), minus the demo ones: a report
// about somebody else's sample trades would not be the user's pattern.

/** How long the page waits for prices behind moving-average rules. */
const PRICE_WAIT_MS = 2_000;

interface Row {
  id: string;
  dollar_pl: number | null;
  r_multiple: number | null;
  entry_date: string | null;
  exit_date: string;
  is_demo?: boolean | null;
  rules_followed?: boolean | null;
  trade_strategies: { strategies: { id: string; name: string } | { id: string; name: string }[] | null }[];
}

const BASE = "id, dollar_pl, r_multiple, entry_date, exit_date, trade_strategies(strategies(id, name))";

function fetchClosed(supabase: SupabaseClient, columns: string): Promise<Row[]> {
  return fetchAllRows<Row>(
    (from, to) =>
      supabase
        .from("trades")
        .select(columns)
        .eq("status", "closed")
        .not("exit_date", "is", null)
        // No P/L yet is not a loss: left out, as everywhere else.
        .not("dollar_pl", "is", null)
        .neq("mode", "investment")
        .order("exit_date", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to) as unknown as PromiseLike<{
        data: Row[] | null;
        error: { message?: string; code?: string } | null;
      }>,
  );
}

/** Migrations are applied by hand, so either column may not exist yet. */
async function closedTrades(supabase: SupabaseClient): Promise<Row[]> {
  for (const extra of [", is_demo, rules_followed", ", is_demo"]) {
    try {
      return await fetchClosed(supabase, BASE + extra);
    } catch (error) {
      if (!isMissingColumnError(error)) throw error;
    }
  }
  return fetchClosed(supabase, BASE);
}

export async function getPatternReport(supabase: SupabaseClient, userId: string): Promise<PatternReport> {
  const all = await closedTrades(supabase);
  const own = all.filter((t) => t.is_demo !== true);
  // Most journals this page opens for are either long past this or well
  // short of it: no reason to read rules and history for a locked report.
  if (own.length < REPORT_TRADES) return { unlocked: false, closedTrades: own.length };

  const ids = new Set(own.map((t) => t.id));
  const [mistakeTrades, checked] = await Promise.all([
    // With demo trades in the journal, "oversized for you" must be measured
    // against the user's own trades only.
    buildMistakeTrades(supabase, own.length === all.length ? undefined : ids),
    // Up to and including the last exit, whatever its time of day.
    loadPeriodRuleAdherence(
      supabase,
      userId,
      { start: own[0].exit_date, end: new Date(Date.parse(own[own.length - 1].exit_date) + 1000).toISOString() },
      { waitMs: PRICE_WAIT_MS },
    )
      .then((r) => new Map(r.adherence?.outcomes.map((o) => [o.tradeId, o.clean])))
      .catch((error) => {
        // Without them the user's own answers still count.
        log.warn("pattern_report.rules_failed", { error });
        return new Map<string, boolean>();
      }),
  ]);
  const mistakes = new Map(mistakeTrades.map((t) => [t.id, t]));

  return buildPatternReport(
    own.map((row): ReportTrade => {
      const m = mistakes.get(row.id);
      // Overall rules and the rules of the trade's strategies, together: one
      // broken rule anywhere is a broken plan.
      const verdicts = [checked.get(row.id), m?.strategyRulesKept].filter((v): v is boolean => v != null);
      return {
        id: row.id,
        dollar_pl: row.dollar_pl,
        r_multiple: row.r_multiple,
        entry_date: row.entry_date,
        exit_date: row.exit_date,
        strategies: row.trade_strategies
          .flatMap((link) => link.strategies ?? [])
          .filter((s) => Boolean(s?.name)),
        rulesChecked: verdicts.length === 0 ? null : verdicts.every(Boolean),
        rulesAnswer: row.rules_followed ?? null,
        mistakes: m?.mistakes ?? [],
      };
    }),
  );
}

/** When the user first opened an unlocked report; null when not yet; undefined
 *  when it can't be known (0085 isn't applied, or the read failed). */
export async function getPatternReportSeenAt(
  supabase: SupabaseClient,
  userId: string,
): Promise<string | null | undefined> {
  const { data, error } = await supabase
    .from("user_settings")
    .select("pattern_report_seen_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) {
    if (!isMissingColumnError(error)) log.warn("pattern_report.seen_read_failed", { error });
    return undefined;
  }
  return (data?.pattern_report_seen_at as string | null | undefined) ?? null;
}

/** Records the first opening only. False when 0085 isn't applied. */
export async function markPatternReportSeen(supabase: SupabaseClient, userId: string): Promise<boolean> {
  const { error } = await supabase
    .from("user_settings")
    .update({ pattern_report_seen_at: new Date().toISOString() })
    .eq("user_id", userId)
    .is("pattern_report_seen_at", null);
  if (error) {
    if (isMissingColumnError(error)) return false;
    throw error;
  }
  return true;
}
