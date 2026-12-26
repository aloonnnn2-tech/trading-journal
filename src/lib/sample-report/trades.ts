import type { ReportTrade } from "@/lib/pattern-report/report";
import { computeDerivedFields } from "@/lib/trades/compute";
import type { TradeDirection } from "@/lib/trades/types";

// The fifteen made-up swing trades behind /sample-report: what a pattern
// report looks like, before a new user has logged anything.
//
// They live in this file and nowhere else. Nothing here is ever written to an
// account, so they cannot reach the user's statistics, the progress bar or
// any admin count. P/L and R come from the app's own arithmetic, and the
// report from the same buildPatternReport real trades go through.

export interface SampleTrade {
  id: string;
  ticker: string;
  direction: TradeDirection;
  setup: string;
  entryDate: string;
  exitDate: string;
  entry: number;
  exit: number;
  stop: number;
  shares: number;
  /** What went wrong, on a trade that broke the rules. Null: rules followed. */
  mistake: string | null;
}

type Row = [
  ticker: string,
  direction: TradeDirection,
  setup: string,
  entryDate: string,
  exitDate: string,
  entry: number,
  exit: number,
  stop: number,
  shares: number,
  mistake?: string,
];

const ROWS: Row[] = [
  ["NVDA", "long", "Breakout", "2026-08-04", "2026-08-13", 118.4, 129.2, 114.2, 60],
  ["AMD", "long", "Pullback", "2026-08-06", "2026-08-12", 142.5, 139, 139, 70],
  ["SHOP", "long", "Breakout", "2026-08-11", "2026-08-27", 71.3, 80.6, 68.3, 80],
  ["TSLA", "short", "Failed rally", "2026-08-14", "2026-08-19", 236, 228.5, 242, 40],
  ["CRWD", "long", "Breakout", "2026-08-18", "2026-08-20", 288, 279.5, 280, 30, "Chased entry"],
  ["UBER", "long", "Pullback", "2026-08-21", "2026-09-03", 74.8, 79.1, 72.4, 100],
  ["PLTR", "long", "Breakout", "2026-08-26", "2026-09-16", 30.2, 36.1, 28.6, 150],
  ["COIN", "short", "Failed rally", "2026-09-02", "2026-09-04", 198, 206, 206, 30],
  ["NET", "long", "Pullback", "2026-09-08", "2026-09-10", 82.6, 78.9, 79.4, 75, "Chased entry"],
  ["META", "long", "Breakout", "2026-09-11", "2026-09-22", 512, 541, 499, 20],
  ["DKNG", "long", "Pullback", "2026-09-15", "2026-09-29", 38.5, 41.2, 37, 160],
  ["ROKU", "short", "Failed rally", "2026-09-18", "2026-09-25", 76.4, 73, 79.4, 80],
  ["SNOW", "long", "Breakout", "2026-09-23", "2026-09-25", 121, 116.8, 117, 60, "Chased entry"],
  ["ABNB", "long", "Pullback", "2026-09-28", "2026-10-06", 128.2, 125, 125, 75],
  ["AVGO", "long", "Breakout", "2026-10-01", "2026-10-23", 164, 177.5, 158.5, 45],
];

export const SAMPLE_TRADES: SampleTrade[] = ROWS.map(
  ([ticker, direction, setup, entryDate, exitDate, entry, exit, stop, shares, mistake], i) => ({
    id: `sample-${i + 1}`,
    ticker,
    direction,
    setup,
    entryDate,
    exitDate,
    entry,
    exit,
    stop,
    shares,
    mistake: mistake ?? null,
  }),
);

/** P/L and R, exactly as the app would work them out on saving the trade. */
export function sampleResult(t: SampleTrade): { dollar_pl: number | null; r_multiple: number | null } {
  const { dollar_pl, r_multiple } = computeDerivedFields({
    ticker: t.ticker,
    direction: t.direction,
    entry_price: t.entry,
    exit_price: t.exit,
    stop_loss: t.stop,
    take_profit: null,
    shares: t.shares,
    lots: null,
    risk_amount: Math.abs(t.entry - t.stop) * t.shares,
    commission: null,
  });
  return { dollar_pl, r_multiple };
}

/** The sample as the pattern report reads any journal. */
export function sampleReportTrades(): ReportTrade[] {
  return SAMPLE_TRADES.map((t) => ({
    id: t.id,
    ...sampleResult(t),
    entry_date: t.entryDate,
    exit_date: t.exitDate,
    strategies: [{ id: t.setup, name: t.setup }],
    rulesChecked: null,
    rulesAnswer: t.mistake === null,
    mistakes: t.mistake ? [{ label: t.mistake, source: "tagged" as const }] : [],
  }));
}
