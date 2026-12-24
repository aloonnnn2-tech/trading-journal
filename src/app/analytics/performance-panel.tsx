"use client";

import { formatR } from "@/lib/format/figure";
import { countOf } from "@/lib/format/count";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Fact, LedgerSection } from "@/components/ui/Ledger";
import type { EquityCurve } from "@/lib/equity/build";
import { TICK, TOOLTIP_STYLE } from "@/lib/theme/colors";
import { formatMoney } from "@/lib/format/money";

import { SeePlansButton } from "@/components/plans/SeePlansButton";
// Trading performance against account growth.
//
// The two lines answer different questions and are deliberately on different
// axes: the balance says how much money is there, and cumulative R says
// whether the trading is working. On an account funded by deposits those move
// almost independently, which is the thing worth seeing.

export function PerformancePanel({ curve }: { curve: EquityCurve }) {
  if (curve.points.length === 0) {
    return (
      <LedgerSection title="Performance vs account growth">
        <p className="text-sm text-zinc-500">
          No closed trades or cash movements yet.
        </p>
      </LedgerSection>
    );
  }

  // How much of the balance is money put in rather than money made -- the
  // single most useful number on this panel.
  const fromTrading =
    curve.finalEquity !== 0 ? curve.finalPL / curve.finalEquity : null;

  return (
    <LedgerSection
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
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={curve.points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--color-subtle)" vertical={false} />
            <XAxis dataKey="date" tick={TICK} minTickGap={40} />
            {/* Two axes, because dollars and R are not comparable quantities
                and forcing them onto one scale would make the smaller line
                look flat regardless of what it did. */}
            <YAxis
              yAxisId="money"
              tick={TICK}
              width={70}
              tickFormatter={(v) => formatMoney(Number(v), { compact: true })}
            />
            <YAxis yAxisId="r" orientation="right" tick={TICK} width={50} />
            <Tooltip
              contentStyle={TOOLTIP_STYLE}
              formatter={(value, name) => {
                const amount = Number(value);
                if (name === "cumulativeR") {
                  return [formatR(amount, 1), "Cumulative R"];
                }
                return [
                  formatMoney(amount),
                  name === "accountEquity" ? "Account balance" : "From trading",
                ];
              }}
            />
            <Area
              yAxisId="money"
              type="monotone"
              dataKey="accountEquity"
              stroke="var(--foreground)"
              strokeWidth={2}
              fill="none"
              dot={false}
            />
            <Line
              yAxisId="money"
              type="monotone"
              dataKey="cumulativePL"
              stroke="var(--color-profit)"
              strokeWidth={1.5}
              dot={false}
            />
            <Line
              yAxisId="r"
              type="monotone"
              dataKey="cumulativeR"
              stroke="var(--chart-muted)"
              strokeWidth={1.5}
              strokeDasharray="4 3"
              dot={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>

      <div className="flex flex-wrap gap-4 text-xs text-zinc-500">
        <span className="flex items-center gap-1.5">
          <span className="h-0.5 w-5 bg-zinc-900 dark:bg-zinc-100" /> Account balance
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
    </LedgerSection>
  );
}

/** What free users see in place of the panel. */
export function PerformanceUpsell() {
  return (
    <LedgerSection title="Performance vs account growth">
      <p className="text-sm text-zinc-500">
        Separate what your account did from what your trading did: balance, deposits, profit and
        cumulative R side by side, with drawdown measured so a withdrawal never looks like a
        losing streak. Available on the paid plan.
      </p>
      <SeePlansButton feature="analysis-panels" />
    </LedgerSection>
  );
}
