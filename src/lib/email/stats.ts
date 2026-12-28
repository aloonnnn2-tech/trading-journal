import type { SupabaseClient } from "@supabase/supabase-js";
import { countOf } from "@/lib/format/count";
import { formatR } from "@/lib/format/figure";
import { buildPatternReport, EARLY_READ_UNDER, PATTERN_MIN_TRADES, type ReportTrade, type SetupFinding } from "@/lib/pattern-report/report";
import { summariseSegment } from "@/lib/segments/engine";
import { SITE_URL } from "@/lib/site";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { REPORT_TRADES } from "@/lib/trades/backfill";
import { campaignOpen, type CampaignState } from "./campaign";
import type { EmailContent } from "./message";

/**
 * The weekly email with someone's own numbers, for journals with enough
 * trades for the pattern report, in weeks when a closed trade was added.
 *
 * It works nothing out itself: the win rate and the best setup come from the
 * same code as the app's pages. No dollar amounts, because an inbox is seen by
 * more people than a journal is.
 */
export type StatsKey = `stats-${string}`;

const WEEK_MS = 7 * 24 * 3600_000;

/** Closed trades that weren't in the numbers a week ago: closed since, or
 *  added since. `trades`: only ones that count (closed, dated, with a P/L). */
export function newThisWeek(trades: { exit_date: string | null; created_at: string }[], now: Date): number {
  const from = now.getTime() - WEEK_MS;
  return trades.filter((t) => Date.parse(t.exit_date ?? "") >= from || Date.parse(t.created_at) >= from).length;
}

/** "2026-W53": the ISO week, whose year is the one its Thursday is in. */
export function weekOf(now: Date): string {
  const thursday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  thursday.setUTCDate(thursday.getUTCDate() + 4 - (thursday.getUTCDay() || 7));
  const year = thursday.getUTCFullYear();
  const week = Math.ceil(((thursday.getTime() - Date.UTC(year, 0, 1)) / 86_400_000 + 1) / 7);
  return `${year}-W${String(week).padStart(2, "0")}`;
}

export function pickStats(state: CampaignState & { closed: number; fresh: number }, now: Date): StatsKey | null {
  return state.closed >= REPORT_TRADES && state.fresh > 0 && campaignOpen(state, now) ? `stats-${weekOf(now)}` : null;
}

export interface WeeklyStats {
  closed: number;
  wins: number;
  winRate: number;
  fresh: number;
  setup: SetupFinding;
}

type Row = Pick<ReportTrade, "id" | "dollar_pl" | "r_multiple" | "exit_date" | "strategies"> & { created_at: string };

/** Null when there are no longer enough trades to say anything. */
export function buildStats(rows: Row[], now: Date): WeeklyStats | null {
  const report = buildPatternReport(
    rows.map((r) => ({ ...r, rulesChecked: null, rulesAnswer: null, mistakes: [] })),
  );
  const { wins, winRate } = summariseSegment(rows);
  const fresh = newThisWeek(rows.map((r) => ({ exit_date: r.exit_date ?? null, created_at: r.created_at })), now);
  if (!report.unlocked || winRate === null || fresh === 0) return null;
  return { closed: rows.length, wins, winRate, fresh, setup: report.setup };
}

/** The same trades the pattern report reads (pattern-report/queries.ts). */
export async function loadStats(admin: SupabaseClient, userId: string, now: Date): Promise<WeeklyStats | null> {
  type Strategy = { id: string; name: string };
  type Raw = Omit<Row, "strategies"> & { trade_strategies: { strategies: Strategy | Strategy[] | null }[] };
  const rows = await fetchAllRows<Raw>(
    (from, to) =>
      admin
        .from("trades")
        .select("id, dollar_pl, r_multiple, exit_date, created_at, trade_strategies(strategies(id, name))")
        .eq("user_id", userId)
        .eq("is_demo", false)
        .eq("status", "closed")
        .not("exit_date", "is", null)
        .not("dollar_pl", "is", null)
        .neq("mode", "investment")
        .order("exit_date", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to) as unknown as PromiseLike<{ data: Raw[] | null; error: { message?: string; code?: string } | null }>,
  );
  return buildStats(
    rows.map(({ trade_strategies, ...row }) => ({
      ...row,
      strategies: trade_strategies.flatMap((l) => l.strategies ?? []).filter((s) => Boolean(s?.name)),
    })),
    now,
  );
}

function setupLine(setup: SetupFinding): string {
  switch (setup.kind) {
    case "untagged":
      return `Best setup: none yet. Choose a strategy on your trades, and ${PATTERN_MIN_TRADES} with the same one are enough to show up here.`;
    case "too_few":
      return `Best setup: too early to say. A setup needs ${PATTERN_MIN_TRADES} trades to be compared, and ${setup.name} is closest.`;
    case "none_ahead":
      return `Best setup: none is ahead yet. ${setup.setup.name} is closest, with ${countOf(setup.setup.wins, "winner")} in ${countOf(setup.setup.trades, "trade")}.`;
    case "best": {
      const s = setup.setup;
      const average = setup.unit === "r" ? `, and ${formatR(s.average)} per trade on average` : "";
      const early = s.averagedOver < EARLY_READ_UNDER ? " It's still an early read." : "";
      return `Best setup: ${s.name}. ${countOf(s.wins, "winner")} in ${countOf(s.trades, "trade")}${average}.${early}`;
    }
  }
}

export function statsEmail(s: WeeklyStats): EmailContent {
  return {
    subject: "Your trading numbers this week",
    before: [
      "Hey,",
      `Your journal has ${s.fresh} more closed ${s.fresh === 1 ? "trade" : "trades"} than a week ago. Here's where you stand.`,
      `Win rate: ${(s.winRate * 100).toFixed(0)}%. That's ${countOf(s.wins, "winner")} in ${countOf(s.closed, "closed trade")}.`,
      setupLine(s.setup),
    ],
    button: { label: "See all your patterns", url: `${SITE_URL}/insights` },
    after: ["A win rate is only half the picture. How much you win and lose each time matters just as much. You'll find that on your Analytics page."],
  };
}
