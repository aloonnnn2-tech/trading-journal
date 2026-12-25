import { Pane, PaneBody, PaneRow } from "@/components/ui/Pane";
import { Page } from "@/components/ui/Page";
import type { ReactNode } from "react";
import { formatR } from "@/lib/format/figure";
import { createClient } from "@/lib/supabase/server";
import { requireUserId } from "@/lib/supabase/auth";
import { getAnalyticsSummary } from "@/lib/analytics/queries";
import { getUserSettings } from "@/lib/settings/queries";
import { EquityDrawdownChart } from "./equity-drawdown-chart";
import { RMultipleHistogram } from "./r-multiple-histogram";
import { CollapseOnPhone } from "@/components/mobile/collapse-on-phone";
import { InfoTip } from "@/components/ui/InfoTip";
import { TrackPageView } from "@/components/track-page-view";
import { ExcursionPanel, ExcursionUpsell } from "./excursion-panel";
import { RegimePanel, RegimeUpsell } from "./regime-panel";
import { RiskPanel, RiskUpsell } from "./risk-panel";
import { PerformancePanel, PerformanceUpsell } from "./performance-panel";
import { DrawdownPanel, DrawdownUpsell } from "./drawdown-panel";
import { buildDrawdownReport } from "@/lib/drawdown/episodes";
import { getEquityCurve } from "@/lib/equity/queries";
import { getRiskReport } from "@/lib/risk/queries";
import { getRegimeReport } from "@/lib/regime/queries";
import { isPaidUser } from "@/lib/settings/plan";
import { getExcursionReport } from "@/lib/excursions/report";
import { formatMoney } from "@/lib/format/money";
import { formatMonthKey } from "@/lib/format/count";
import { getClosedMissingExitDate } from "@/lib/trades/missing-exit-date";
import { MissingExitDateNotice } from "@/components/missing-exit-date-notice";
import { Fact, LedgerRow, StatementBand } from "@/components/ui/Ledger";
import { PanelTitle } from "@/components/ui/PanelTitle";
import { Num } from "@/components/ui/Num";

export default async function AnalyticsPage() {
  const userId = await requireUserId();
  const supabase = await createClient();

  const settings = await getUserSettings(supabase, userId);

  // MAE/MFE is the paid layer on this page; everything above stays free.
  // Only fetched for paid users -- no reason to read the journal twice to
  // render an upsell card.
  const paid = isPaidUser(settings);

  // Everything below needs only the settings row, and nothing below needs
  // anything else below. These used to run as four phases in a row --
  // summary, then the three paid reports, then excursions -- which at ~110ms
  // per round-trip to this project's Supabase region was most of a second of
  // waiting on a page that renders in one. One batch now.
  //
  // The regime report includes one benchmark fetch, already cached by the
  // market-data client and shared across every user -- unlike excursions, it
  // is the same request whoever asks. Each report falls back to an
  // unavailable state rather than breaking the page.
  const [summary, missingExitDate, [regimeReport, riskReport, equityCurve], excursionReport] = await Promise.all([
    getAnalyticsSummary(supabase, settings.timezone),
    getClosedMissingExitDate(supabase),
    paid
    ? Promise.all([
        getRegimeReport(supabase).catch(() => null),
        getRiskReport(supabase).catch(() => null),
        // Trades and cash movements merged into one series (src/lib/equity/queries.ts,
        // shared with the AI tools).
        getEquityCurve(supabase).catch(() => null),
      ])
    : Promise.resolve([null, null, null] as const),
    paid
    ? // Shared with the AI tools (src/lib/excursions/report.ts). Degrades to
      // "nothing computed" until migration 0035 is applied.
      getExcursionReport(supabase)
    : Promise.resolve(null),
  ]);

  return (
    <Page
      title="Analytics"
      tourId="analytics-header"
      description="Every stat below is computed from your closed trades."
    >
      <StatementBand>
        <TrackPageView event="analytics_panel_viewed" />
        <div className="grid grid-cols-2 gap-x-6 gap-y-6 lg:grid-cols-4">
          <Fact size="lg" label="Total P/L" value={formatMoney(summary.totalPL, { sign: "always" })} signed />
          <Fact
            size="lg"
            label="Win rate"
            value={summary.winRate === null ? "—" : `${(summary.winRate * 100).toFixed(0)}%`}
          />
          <Fact
            size="lg"
            label="Profit factor"
            tooltip="How much you make for every $1 you lose. Above 1 means you're profitable overall."
            value={summary.profitFactor === null ? "—" : summary.profitFactor.toFixed(2)}
          />
          <Fact
            size="lg"
            label="Avg return per trade"
            tooltip="Your average result per trade, measured in multiples of how much you risked (called 'R'). 0.5 means you typically gain half your risk amount per trade."
            value={formatR(summary.expectancy)}
            signed
          />
        </div>

        <div>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <PanelTitle>
              Cumulative P&amp;L over time
              <InfoTip text="The green line is profit and loss from your trading, added up over time. It starts at zero and does not include deposits or withdrawals, so it is not your account balance. The red area shows drawdown: how far you have fallen from your highest point." />
            </PanelTitle>
            <span className="text-sm text-zinc-400">
              Max drawdown <Num signed>{formatMoney(summary.maxDrawdown)}</Num>
            </span>
          </div>
          <EquityDrawdownChart data={summary.equityCurve} />
        </div>
      </StatementBand>

      <PaneBody className="empty:hidden">
        <MissingExitDateNotice missing={missingExitDate} />
      </PaneBody>

      <Pane title="Trade by trade">
        <div className="grid gap-x-10 gap-y-8 md:grid-cols-3">
          <LedgerGroup title="Size of a trade">
            <LedgerRow label="Avg win">
              <Num signed>{formatMoney(summary.avgWin, { sign: "always", placeholder: "—" })}</Num>
            </LedgerRow>
            <LedgerRow label="Avg loss">
              <Num signed>{formatMoney(summary.avgLoss === null ? null : -summary.avgLoss, { placeholder: "—" })}</Num>
            </LedgerRow>
            <LedgerRow label="Largest winner">
              <Num signed>{formatMoney(summary.largestWinner, { sign: "always", placeholder: "—" })}</Num>
            </LedgerRow>
            <LedgerRow label="Largest loser">
              <Num signed>{formatMoney(summary.largestLoser, { placeholder: "—" })}</Num>
            </LedgerRow>
          </LedgerGroup>
          <LedgerGroup title="Streaks and months">
            <LedgerRow label="Longest win streak"><Num>{summary.longestWinStreak}</Num></LedgerRow>
            <LedgerRow label="Longest loss streak"><Num>{summary.longestLossStreak}</Num></LedgerRow>
            <LedgerRow label="Current streak" tooltip="How many wins or losses you've had in a row, most recent first.">
              <Num>
                {summary.currentStreak.type === null
                  ? "—"
                  : `${summary.currentStreak.count} ${summary.currentStreak.type === "loss" ? "loss" : "win"}${summary.currentStreak.count > 1 ? (summary.currentStreak.type === "loss" ? "es" : "s") : ""}`}
              </Num>
            </LedgerRow>
            <MonthRow label="Best month" month={summary.bestMonth} />
            <MonthRow label="Worst month" month={summary.worstMonth} />
          </LedgerGroup>
          <LedgerGroup title="How you hold">
            <LedgerRow label="Avg holding time">
              <Num>{summary.avgHoldingDays === null ? "—" : `${summary.avgHoldingDays.toFixed(1)} days`}</Num>
            </LedgerRow>
            <LedgerRow label="Avg position size" tooltip="The average dollar amount you put into a single trade.">
              <Num>{summary.avgPositionSize === null ? "—" : formatMoney(summary.avgPositionSize)}</Num>
            </LedgerRow>
          </LedgerGroup>
        </div>
      </Pane>

      <PaneRow>
      <Pane
        title="Win/loss size breakdown"
        description="Groups your trades by how big the win or loss was, relative to how much you risked. Bars on the right (bigger wins) are better than bars on the left (bigger losses)."
      >
        <RMultipleHistogram data={summary.rMultiples} />
      </Pane>

      {/* Phones fold everything below the two charts into one-line buttons:
          open, this page was ~6,800px tall on a 390px screen. */}
      <div className="flex min-w-0 flex-col">
      <CollapseOnPhone label="Win rate by direction and tag" className="panes flex-col">
        <BreakdownTable
          title="Win rate by direction"
          rows={summary.byDirection.map((row) => ({
            key: row.direction,
            label: row.direction,
            trades: row.trades,
            winRate: row.winRate,
            totalPL: row.totalPL,
          }))}
        />
        <BreakdownTable
          title="Win rate by tag"
          rows={summary.byTag.map((row) => ({
            key: row.tag,
            label: row.tag.replace(/_/g, " "),
            trades: row.trades,
            winRate: row.winRate,
            totalPL: row.totalPL,
          }))}
        />
      </CollapseOnPhone>
      </div>
      </PaneRow>

      {/* The five deep panels, always expanded. These used to collapse behind
          a one-line summary in "Focused" mode, switchable from a toggle in the
          nav bar; that mode and its toggle have been removed. */}
      <section className="flex flex-col" data-shot="excursion" data-tour-id="tour-excursion">
        <CollapseOnPhone label="Entries and exits (MAE / MFE)" className="flex-col">
          {excursionReport ? <ExcursionPanel report={excursionReport} /> : <ExcursionUpsell />}
        </CollapseOnPhone>
      </section>

      <section className="flex flex-col" data-tour-id="tour-performance">
        <CollapseOnPhone label="Performance" className="flex-col">
          {paid ? equityCurve && <PerformancePanel curve={equityCurve} /> : <PerformanceUpsell />}
        </CollapseOnPhone>
      </section>

      <section className="flex flex-col" data-tour-id="tour-drawdown">
        <CollapseOnPhone label="Drawdowns" className="flex-col">
          {/* Episodes are a walk over the same curve, so no second query. */}
          {paid ? (
            equityCurve && <DrawdownPanel report={buildDrawdownReport(equityCurve.points)} />
          ) : (
            <DrawdownUpsell />
          )}
        </CollapseOnPhone>
      </section>

      <section className="flex flex-col" data-tour-id="tour-risk">
        <CollapseOnPhone label="Risk" className="flex-col">
          {paid ? riskReport && <RiskPanel report={riskReport} /> : <RiskUpsell />}
        </CollapseOnPhone>
      </section>

      <section className="flex flex-col" data-tour-id="tour-regime">
        <CollapseOnPhone label="Market conditions" className="flex-col">
          {paid ? regimeReport && <RegimePanel report={regimeReport} /> : <RegimeUpsell />}
        </CollapseOnPhone>
      </section>
    </Page>
  );
}

function LedgerGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h3 className="pb-2 text-sm font-semibold text-zinc-900 dark:text-zinc-50">{title}</h3>
      <dl className="border-b border-zinc-200 dark:border-subtle">{children}</dl>
    </div>
  );
}

function MonthRow({ label, month }: { label: string; month: { month: string; totalPL: number } | null }) {
  return (
    <LedgerRow label={label}>
      {month === null ? (
        "—"
      ) : (
        <>
          <span className="mr-2 text-sm font-normal text-zinc-500">{formatMonthKey(month.month)}</span>
          <Num signed>{formatMoney(month.totalPL, { sign: "always" })}</Num>
        </>
      )}
    </LedgerRow>
  );
}

function BreakdownTable({
  title,
  rows,
}: {
  title: string;
  rows: { key: string; label: string; trades: number; winRate: number | null; totalPL: number }[];
}) {
  return (
    <Pane title={title}>
      {rows.length === 0 ? (
        <p className="text-sm text-zinc-500">No closed trades yet.</p>
      ) : (
        <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-xs text-zinc-400 dark:text-zinc-500">
              <th className="py-1.5 text-left font-medium">Segment</th>
              <th className="py-1.5 pl-4 text-right font-medium">Trades</th>
              <th className="py-1.5 pl-4 text-right font-medium">Win rate</th>
              <th className="py-1.5 pl-4 text-right font-medium">Total P/L</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key} className="border-t border-zinc-100 dark:border-subtle">
                <td className="py-2 capitalize text-zinc-900 dark:text-zinc-100">{row.label}</td>
                <td className="py-2 text-right text-zinc-600 dark:text-zinc-400"><Num>{row.trades}</Num></td>
                <td className="py-2 pl-4">
                  <span className="flex items-center justify-end gap-2">
                    <span className="hidden h-2 w-20 bg-zinc-100 sm:block xl:w-28 dark:bg-zinc-800/60">
                      <span
                        className="block h-full bg-zinc-900 dark:bg-zinc-200"
                        style={{ width: `${((row.winRate ?? 0) * 100).toFixed(0)}%` }}
                      />
                    </span>
                    <span className="text-zinc-600 dark:text-zinc-400">
                      <Num>{row.winRate === null ? "—" : `${(row.winRate * 100).toFixed(0)}%`}</Num>
                    </span>
                  </span>
                </td>
                <td className="py-2 pl-4 text-right">
                  <Num signed>{formatMoney(row.totalPL, { sign: "always" })}</Num>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      )}
    </Pane>
  );
}
