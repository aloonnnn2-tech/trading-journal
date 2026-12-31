"use client";

import dynamic from "next/dynamic";
import { ChartSlot, chartUnavailable } from "@/components/ui/ChartSlot";
import { Pane } from "@/components/ui/Pane";
import { formatR } from "@/lib/format/figure";
import { countOf } from "@/lib/format/count";
import { Fact } from "@/components/ui/Ledger";
import type { EquityCurve } from "@/lib/equity/build";
import { formatMoney } from "@/lib/format/money";

import { SeePlansButton } from "@/components/plans/SeePlansButton";

// The h-80 box around it holds its place while it loads.
const PerformancePlot = dynamic<{ points: EquityCurve["points"] }>(() =>
  import("./performance-plot").then((mod) => mod.PerformancePlot).catch(chartUnavailable),
);

// Trading performance against account growth.
//
// The two lines answer different questions and are deliberately on different
// axes: the balance says how much money is there, and cumulative R says
// whether the trading is working. On an account funded by deposits those move
// almost independently, which is the thing worth seeing.

export function PerformancePanel({ curve }: { curve: EquityCurve }) {
  if (curve.points.length === 0) {
    return (
      <Pane title="Performance vs account growth">
        <p className="text-sm text-zinc-500">
          No closed trades or cash movements yet.
        </p>
      </Pane>
    );
  }

  // How much of the balance is money put in rather than money made -- the
  // single most useful number on this panel.
  const fromTrading =
    curve.finalEquity !== 0 ? curve.finalPL / curve.finalEquity : null;

  return (
    <Pane
      title="Performance vs account growth"
      description={<>
          Your balance grows from deposits as well as from trading. Cumulative R is the same
          whatever the account size, so it is the line that says whether the trading works.
        </>}
    >

      <div className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4">
        <Fact label="Account balance" value={formatMoney(curve.finalEquity)} />
        <Fact label="Net deposited" value={formatMoney(curve.netDeposits)} sub="money you put in" />
        <Fact
          label="From trading"
          signed
          value={formatMoney(curve.finalPL, { sign: "always" })}
          sub={fromTrading === null ? undefined : `${(fromTrading * 100).toFixed(0)}% of the balance`}
        />
        <Fact
          label="Cumulative R"
          signed
          value={formatR(curve.finalR, 1)}
          sub={`over ${curve.tradesWithR} of ${countOf(curve.trades, "trade")}`}
        />
      </div>

      <div className="h-80 w-full">
        <ChartSlot height="100%">
          <PerformancePlot points={curve.points} />
        </ChartSlot>
      </div>

      <div className="flex flex-wrap gap-4 text-xs text-zinc-500">
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-5 bg-primary" /> Account balance
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-5 bg-profit" /> From trading
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-5 border-t-2 border-dashed border-zinc-500 dark:border-zinc-400" /> Cumulative R (right axis)
        </span>
      </div>

      <div className="border-t border-zinc-200 pt-3 text-xs text-zinc-500 dark:border-subtle">
        <p>
          Deepest trading drawdown {formatMoney(curve.maxDrawdown)}
          {curve.maxDrawdownPercent !== null && (
            <> · {(curve.maxDrawdownPercent * 100).toFixed(1)}% of the account at that point</>
          )}
          . Measured on the trading line only, so a withdrawal never counts as a drawdown and a
          deposit never heals one.
        </p>
        {curve.tradesWithR < curve.trades && (
          // The two lines do not rest on the same trades, and implying they do
          // would overstate what the R line covers.
          <p className="mt-1.5">
            {curve.trades - curve.tradesWithR} trade
            {curve.trades - curve.tradesWithR === 1 ? "" : "s"} recorded no R multiple, so the R
            line covers {curve.tradesWithR} of {curve.trades}.
          </p>
        )}
      </div>
    </Pane>
  );
}

/** What free users see in place of the panel. */
export function PerformanceUpsell() {
  return (
    <Pane title="Performance vs account growth">
      <p className="text-sm text-zinc-500">
        Know how much of your account&apos;s growth came from trading and how much you just paid in:
        balance, deposits, profit and cumulative R side by side, with drawdown measured so a withdrawal never looks like a
        losing streak. Available on the paid plan.
      </p>
      <SeePlansButton feature="analysis-panels" />
    </Pane>
  );
}
