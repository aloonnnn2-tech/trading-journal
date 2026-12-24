import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requireUserId } from "@/lib/supabase/auth";
import { takeDueMonthlyCosts } from "@/lib/monthly-costs/queries";
import { getDashboardStats, getPerformanceSeries, getRecentTrades } from "@/lib/dashboard/queries";
import { dayKey } from "@/lib/dashboard/performance-view";
import { listAccountTransactions } from "@/lib/account/queries";
import { listTradesForStreak } from "@/lib/trades/queries";
import { computeAttentionStreak } from "@/lib/trades/streak";
import { getUserSettings } from "@/lib/settings/queries";
import { localDateParts } from "@/lib/dates/local-day";
import type { Trade } from "@/lib/trades/types";
import { PerformanceChart } from "./performance-chart";
import { MonthlyCalendar } from "./monthly-calendar";
import { DashboardGrid } from "./dashboard-grid";
import { AccountCashCard } from "./account-cash-card";
import { Fact, HeadlineFigure } from "@/components/ui/Ledger";
import { InfoTip } from "@/components/ui/InfoTip";
import { Num } from "@/components/ui/Num";
import { Ticker } from "@/components/ui/Ticker";
import { QuickTradeButton } from "@/app/trades/new-trade-button";
import { ImportFirstTrade } from "@/app/trades/import-first-trade";
import { TrackPageView } from "@/components/track-page-view";
import { formatMoney } from "@/lib/format/money";
import { getClosedMissingExitDate } from "@/lib/trades/missing-exit-date";
import { MissingExitDateNotice } from "@/components/missing-exit-date-notice";

/** The performance chart covers this many of the newest closed trades. */
const PERFORMANCE_TRADES = 200;

export default async function DashboardPage() {
  const userId = await requireUserId();
  const supabase = await createClient();
  // Monthly costs (0057) that have come due are taken from cash before
  // the balance is read, so it is right the moment it is shown.
  await takeDueMonthlyCosts(supabase, userId);

  const now = new Date();
  // The stats RPC buckets "today" and "this month" in the user's own timezone,
  // which is only known once settings load -- so it cannot go out with the
  // first batch blind. But it does not need to wait for the *rest* of the
  // batch either: it is chained onto the settings read alone, so it starts
  // the instant settings resolve while the row lists are still in
  // flight. Previously it queued behind all of them.
  const settingsPromise = getUserSettings(supabase, userId);
  const [settings, recentTrades, performanceSeries, accountTransactions, streakTrades, stats, missingExitDate] =
    await Promise.all([
      settingsPromise,
      getRecentTrades(supabase, 8),
      getPerformanceSeries(supabase, PERFORMANCE_TRADES),
      listAccountTransactions(supabase),
      listTradesForStreak(supabase),
      settingsPromise.then((s) => getDashboardStats(supabase, s.timezone)),
      getClosedMissingExitDate(supabase),
    ]);

  const { year: localYear, month: localMonth } = localDateParts(now, settings.timezone);
  const { counts, todayPL, monthlyPL, accountBalance } = stats;
  const attentionStreak = computeAttentionStreak(streakTrades, settings.hidden_core_fields, settings.timezone, now);

  const dateLabel = now.toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });

  return (
    // One sheet: the key figures across the top, the panels under them, all on
    // the page's own background and held apart by space, not boxes or rules.
    <div className="flex w-full flex-1 flex-col gap-8 px-4 py-6 lg:px-8">
      <TrackPageView event="dashboard_viewed" />
      <section aria-labelledby="key-figures" className="flex flex-col gap-5">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">Dashboard</h1>
            <p className="text-sm text-zinc-500 dark:text-zinc-400">{dateLabel}</p>
          </div>
          <QuickTradeButton accountBalance={accountBalance.hasTransactions ? accountBalance.balance : null} />
        </div>

        <h2 id="key-figures" className="sr-only">Key figures</h2>
        <div className="grid grid-cols-2 items-start gap-x-6 gap-y-5 sm:grid-cols-4 lg:grid-cols-[17rem_13rem_repeat(4,minmax(0,1fr))] lg:gap-x-10">
          <div className="col-span-2 min-w-0 lg:col-span-1">
            <p className="flex items-center gap-1.5 text-sm text-zinc-500 dark:text-zinc-400">
              Net P/L
              <InfoTip text="Everything your trades have made or lost so far, including shares already sold from positions that are still open." />
            </p>
            <HeadlineFigure signed>{formatMoney(accountBalance.tradePL, { sign: "always" })}</HeadlineFigure>
            <p className="mt-0.5 text-sm text-zinc-500 dark:text-zinc-400">
              <Num signed>{formatMoney(todayPL, { sign: "always" })}</Num> today
            </p>
          </div>
          <div className="col-span-2 lg:col-span-1">
            <AccountCashCard initialBalance={accountBalance} initialTransactions={accountTransactions} />
          </div>
          <Fact label="Open trades" value={String(counts.open)} />
          <Fact label="Pending orders" value={String(counts.pending)} />
          <Fact label="Closed trades" value={String(counts.closed)} />
          <Fact label="Streak" value={`${attentionStreak} ${attentionStreak === 1 ? "day" : "days"}`} tooltip={STREAK_TIP} />
        </div>
      </section>

      <div className="flex min-w-0 flex-col">
        {/* Takes no space when there is nothing to say. */}
        <div className="flex flex-col gap-4 pb-6 empty:hidden">
          {/* Phase 4D: an empty journal says how to start it. */}
          {counts.all === 0 && (
            <ImportFirstTrade accountBalance={accountBalance.hasTransactions ? accountBalance.balance : null} />
          )}
          {/* A closed trade that no dated figure can include, explained. */}
          <MissingExitDateNotice missing={missingExitDate} />
        </div>

        <DashboardGrid
          initialLayout={settings.dashboard_layout}
          widgets={{
            performance: (
              <PerformanceChart
                data={performanceSeries}
                timezone={settings.timezone}
                today={dayKey(now, settings.timezone)}
                limit={PERFORMANCE_TRADES}
              />
            ),
            calendar: <MonthlyCalendar year={localYear} month={localMonth} dailyPL={monthlyPL} />,
            recent_trades: <RecentTradesList trades={recentTrades} />,
          }}
        />
      </div>
    </div>
  );
}

const STREAK_TIP =
  "Needs-attention streak: consecutive days with at least one trade that has every required field filled in. A day with no trades, or with only incomplete ones, breaks the streak.";

function RecentTradesList({ trades }: { trades: Trade[] }) {
  if (trades.length === 0) {
    return <p className="text-sm text-zinc-500">No trades yet. Log your first one to get started.</p>;
  }

  return (
    <ul className="flex flex-col">
      {trades.map((trade) => (
        <li key={trade.id} className="border-b border-zinc-100 dark:border-subtle">
          <Link
            href={`/trades/${trade.id}`}
            className="grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_6.5rem] items-center gap-3 py-2.5 text-sm hover:bg-zinc-50 dark:hover:bg-zinc-800/60"
          >
            <span className="truncate font-semibold text-zinc-900 dark:text-zinc-100">
              <Ticker>{trade.ticker}</Ticker>
            </span>
            <span className="capitalize text-zinc-500">{trade.direction ?? ""}</span>
            <span className="capitalize text-zinc-500">{trade.status}</span>
            <span className="whitespace-nowrap text-right">
              {trade.dollar_pl !== null && <Num signed>{formatMoney(trade.dollar_pl, { sign: "always" })}</Num>}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
