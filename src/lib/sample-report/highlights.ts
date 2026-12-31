import { buildPatternReport } from "@/lib/pattern-report/report";
import { formatMoney } from "@/lib/format/money";
import { countOf } from "@/lib/format/count";
import { sampleReportTrades } from "./trades";

// The sample report's three findings, worded for the homepage. Worked out by
// the same buildPatternReport a user's own trades go through, so the homepage
// can only show what the app would really say about these fifteen trades.

export interface Highlight {
  question: string;
  answer: string;
  /** A P/L figure, coloured by its sign. */
  money?: string;
  basis: string;
}

export function sampleHighlights(): { trades: number; findings: Highlight[] } {
  const report = buildPatternReport(sampleReportTrades());
  if (!report.unlocked || report.setup.kind !== "best" || report.mistake.kind !== "costly" || report.rules.kind !== "rate") {
    throw new Error("The sample trades no longer give a full report");
  }
  const { setup } = report.setup;
  const { mistake, rules } = report;
  return {
    trades: report.closedTrades,
    findings: [
      {
        question: "What works best for you",
        answer: setup.name,
        money: formatMoney(setup.totalPL, { sign: "always" }),
        basis: `${countOf(setup.trades, "trade")}, ${countOf(setup.wins, "winner")}`,
      },
      {
        question: "What costs you most",
        answer: mistake.label,
        money: formatMoney(mistake.totalPL, { sign: "always" }),
        basis: countOf(mistake.trades, "trade"),
      },
      {
        question: "How often you follow your rules",
        answer: `${Math.round(rules.rate * 100)}%`,
        basis: `${rules.followed} of ${countOf(rules.judged, "trade")}`,
      },
    ],
  };
}
