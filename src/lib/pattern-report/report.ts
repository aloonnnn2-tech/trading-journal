import { analyseMistakes, type MistakeTrade } from "@/lib/mistakes/analyze";
import { buildSegments, type Dimension, type SegmentableTrade } from "@/lib/segments/engine";
import { REPORT_TRADES } from "@/lib/trades/backfill";

// The free pattern report: the best setup, the most costly mistake, and how
// often the rules were followed, once ten trades are closed.
//
// It adds no statistics of its own. Setups are cut by lib/segments and
// mistakes by lib/mistakes, so nothing here can disagree with the rest of the
// app. What differs is the bar: three trades instead of the five Insights and
// Find My Edge ask for, which is why every finding says how many trades it
// rests on and is called an early read until there are enough.
//
// Pure: no queries, no clock. queries.ts does the loading.

/** A setup or mistake needs this many trades to be named. */
export const PATTERN_MIN_TRADES = 3;

/** A finding resting on fewer trades than this is shown as an early read. */
export const EARLY_READ_UNDER = 20;

/** The label for a trade where the user said the rules weren't followed. */
export const BROKE_RULES_LABEL = "Didn't follow your rules";

export interface ReportTrade extends SegmentableTrade {
  strategies: { id: string; name: string }[];
  /** From saved rules the app could check. Null: none could be. */
  rulesChecked: boolean | null;
  /** The user's own Yes / No on the trade. Null: not answered. */
  rulesAnswer: boolean | null;
  /** From buildMistakeTrades, all three sources. */
  mistakes: MistakeTrade["mistakes"];
}

export interface SetupStat {
  name: string;
  trades: number;
  wins: number;
  /** Average per trade: in R when `unit` is "r", in dollars when "money". */
  average: number;
  /** Trades the average rests on: with an R multiple, only those with a stop. */
  averagedOver: number;
  totalPL: number;
  url: string | null;
}

export type SetupFinding =
  | { kind: "best"; unit: "r" | "money"; setup: SetupStat; compared: number }
  /** Every setup with enough trades averages a loss (or nothing). */
  | { kind: "none_ahead"; unit: "r" | "money"; setup: SetupStat; compared: number }
  /** Setups are tagged, but none has enough trades yet. */
  | { kind: "too_few"; name: string; trades: number }
  | { kind: "untagged" };

export type MistakeFinding =
  | { kind: "costly"; label: string; trades: number; totalPL: number }
  /** Mistakes are recorded, but none on enough trades that lost overall. */
  | { kind: "none_costly" }
  | { kind: "none_recorded" };

export type RulesFinding =
  | { kind: "rate"; followed: number; judged: number; rate: number }
  | { kind: "not_judged" };

export type PatternReport =
  | { unlocked: false; closedTrades: number }
  | { unlocked: true; closedTrades: number; setup: SetupFinding; mistake: MistakeFinding; rules: RulesFinding };

/** Saved rules the app could check win over the user's own answer. */
export function followedRules(trade: Pick<ReportTrade, "rulesChecked" | "rulesAnswer">): boolean | null {
  return trade.rulesChecked ?? trade.rulesAnswer;
}

const setups: Dimension<ReportTrade> = {
  id: "strategy",
  label: "Strategy",
  valuesOf: (t) => t.strategies.map((s) => s.name),
  drillDown: (name, trades) => {
    const match = trades.flatMap((t) => t.strategies).find((s) => s.name === name);
    return match ? `/trades?strategy=${encodeURIComponent(match.id)}` : null;
  },
};

function findSetup(trades: ReportTrade[]): SetupFinding {
  const segments = buildSegments(trades, setups);
  if (segments.length === 0) return { kind: "untagged" };

  const enough = segments.filter((s) => s.stats.trades >= PATTERN_MIN_TRADES);
  // Largest first, so this is the one closest to counting.
  if (enough.length === 0) return { kind: "too_few", name: segments[0].value, trades: segments[0].stats.trades };

  // One yardstick for all of them: ranking one setup in R against another in
  // dollars would compare nothing. R needs a stop on enough of the trades.
  const inR = enough.every((s) => s.stats.withR >= PATTERN_MIN_TRADES);
  const ranked = enough
    .map(({ value, stats, drillDownUrl }): SetupStat => ({
      name: value,
      trades: stats.trades,
      wins: stats.wins,
      average: inR ? (stats.expectancy ?? 0) : stats.totalPL / stats.trades,
      averagedOver: inR ? stats.withR : stats.trades,
      totalPL: stats.totalPL,
      url: drillDownUrl,
    }))
    .sort((a, b) => b.average - a.average || b.trades - a.trades);

  return {
    kind: ranked[0].average > 0 ? "best" : "none_ahead",
    unit: inR ? "r" : "money",
    setup: ranked[0],
    compared: ranked.length,
  };
}

function costliest(trades: ReportTrade[], labelsOf: (t: ReportTrade) => MistakeTrade["mistakes"]) {
  const rows = trades.map((t): MistakeTrade => ({
    id: t.id,
    dollar_pl: t.dollar_pl,
    r_multiple: t.r_multiple,
    mistakes: labelsOf(t),
    // Only the detectors read these, and they have already run.
    ticker: null,
    exit_date: null,
    risk_percent: null,
    stop_loss: null,
    take_profit: null,
    exit_price: null,
    direction: null,
  }));
  return analyseMistakes(rows)
    .filter((m) => m.withMistake.trades >= PATTERN_MIN_TRADES && m.withMistake.totalPL < 0)
    .sort((a, b) => a.withMistake.totalPL - b.withMistake.totalPL || b.withMistake.trades - a.withMistake.trades)[0];
}

function findMistake(trades: ReportTrade[]): MistakeFinding {
  const broke: MistakeTrade["mistakes"][number] = { label: BROKE_RULES_LABEL, source: "tagged" };
  const brokeRules = (t: ReportTrade) => followedRules(t) === false;
  const named = (t: ReportTrade) => t.mistakes.some((m) => m.source !== "detected");

  // A trade that says what went wrong counts under that, not also under the
  // general label: otherwise the general one covers every specific mistake
  // and always "costs" the most. If nothing specific stands out, all the
  // broken trades together might.
  const top =
    costliest(trades, (t) => (brokeRules(t) && !named(t) ? [...t.mistakes, broke] : t.mistakes)) ??
    costliest(trades, (t) => (brokeRules(t) ? [broke] : []));
  if (top) {
    return { kind: "costly", label: top.label, trades: top.withMistake.trades, totalPL: top.withMistake.totalPL };
  }
  return { kind: trades.some((t) => t.mistakes.length > 0 || brokeRules(t)) ? "none_costly" : "none_recorded" };
}

function findRules(trades: ReportTrade[]): RulesFinding {
  const judged = trades.map(followedRules).filter((v): v is boolean => v !== null);
  if (judged.length === 0) return { kind: "not_judged" };
  const followed = judged.filter(Boolean).length;
  return { kind: "rate", followed, judged: judged.length, rate: followed / judged.length };
}

/** `trades`: closed, with an exit date, not investments, demo left out. */
export function buildPatternReport(trades: ReportTrade[]): PatternReport {
  if (trades.length < REPORT_TRADES) return { unlocked: false, closedTrades: trades.length };
  return {
    unlocked: true,
    closedTrades: trades.length,
    setup: findSetup(trades),
    mistake: findMistake(trades),
    rules: findRules(trades),
  };
}
