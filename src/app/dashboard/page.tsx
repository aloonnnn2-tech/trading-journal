import { countOf } from "@/lib/format/count";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requireUserId } from "@/lib/supabase/auth";
import { takeDueMonthlyCosts } from "@/lib/monthly-costs/queries";
import { getDashboardStats, getPerformanceSeries, getRecentNotes, getRecentTrades } from "@/lib/dashboard/queries";
import { getEmotionHistory, type EmotionHistoryEntry } from "@/lib/emotions/queries";
import type { RecentNote, SetupStats } from "@/lib/dashboard/queries";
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
import { Fact, HeadlineFigure, StatementBand } from "@/components/ui/Ledger";
import { InfoTip } from "@/components/ui/InfoTip";
import { Num } from "@/components/ui/Num";
import { Ticker } from "@/components/ui/Ticker";
import { QuickTradeButton } from "@/app/trades/new-trade-button";
import { ImportFirstTrade } from "@/app/trades/import-first-trade";
import { TrackPageView } from "@/components/track-page-view";
import { formatMoney } from "@/lib/format/money";
import { getClosedMissingExitDate } from "@/lib/trades/missing-exit-date";
import { MissingExitDateNotice } from "@/components/missing-exit-date-notice";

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
  // the instant settings resolve while the six row lists are still in
  // flight. Previously it queued behind all of them.
  const settingsPromise = getUserSettings(supabase, userId);
  const [settings, recentTrades, performanceSeries, recentNotes, recentEmotions, accountTransactions, streakTrades, stats, missingExitDate] =
    await Promise.all([
      settingsPromise,
      getRecentTrades(supabase, 5),
      getPerformanceSeries(supabase, 200),
      getRecentNotes(supabase, 5),
      getEmotionHistory(supabase, 5),
      listAccountTransactions(supabase),
      listTradesForStreak(supabase),
      settingsPromise.then((s) => getDashboardStats(supabase, s.timezone)),
      getClosedMissingExitDate(supabase),
    ]);

  const { year: localYear, month: localMonth } = localDateParts(now, settings.timezone);
  const { counts, winRate, todayPL, monthlyPL, bestWorstSetup, accountBalance } = stats;
  const attentionStreak = computeAttentionStreak(streakTrades, settings.hidden_core_fields, settings.timezone, now);

  const dateLabel = now.toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });

  return (
    <div className="flex w-full flex-1 flex-col">
      <TrackPageView event="dashboard_viewed" />
      <StatementBand compact>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-baseline gap-x-3">
            <h1 className="text-lg font-semibold tracking-tight text-zinc-50">Dashboard</h1>
            <p className="text-sm text-zinc-400">{dateLabel}</p>
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
            <p className="flex items-center gap-1.5 text-sm text-zinc-400">
              Needs-attention streak
              <span className="text-zinc-100">
                <Num>{`${attentionStreak} ${attentionStreak === 1 ? "day" : "days"}`}</Num>
              </span>
              <InfoTip text="Consecutive days with at least one trade that has every required field filled in. A day with no trades, or with only incomplete ones, breaks the streak." />
            </p>
            <QuickTradeButton
              accountBalance={accountBalance.hasTransactions ? accountBalance.balance : null}
            />
          </div>
        </div>

        <h2 className="sr-only">Key figures</h2>
        {/* All five in one row. On a phone: P/L, then three counts, then cash. */}
        <div className="grid grid-cols-3 items-start gap-x-6 gap-y-5 border-t border-zinc-800 pt-4 lg:grid-cols-[1.8fr_0.7fr_0.7fr_0.8fr_1.3fr] [&>*:first-child]:col-span-3 [&>*:last-child]:col-span-3 lg:[&>*:first-child]:col-span-1 lg:[&>*:last-child]:col-span-1">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-sm text-zinc-400">
              Net P/L
              <InfoTip text="Everything your trades have made or lost so far, including shares already sold from positions that are still open." />
            </p>
            <HeadlineFigure signed>{formatMoney(accountBalance.tradePL, { sign: "always" })}</HeadlineFigure>
            <p className="mt-0.5 text-xs text-zinc-400">
              <Num signed>{formatMoney(todayPL, { sign: "always" })}</Num> today
            </p>
          </div>
          <Fact
            size="sm"
            label="Win rate"
            value={winRate.rate === null ? "—" : `${(winRate.rate * 100).toFixed(0)}%`}
          />
          <Fact size="sm" label="Open trades" value={String(counts.open)} sub={countOf(counts.pending, "pending order")} />
          <Fact size="sm" label="Closed trades" value={String(counts.closed)} />
          <AccountCashCard initialBalance={accountBalance} initialTransactions={accountTransactions} />
        </div>
      </StatementBand>

      <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 sm:px-8">
      {/* Phase 4D: an empty journal says how to start it. */}
      {counts.all === 0 && (
        <ImportFirstTrade accountBalance={accountBalance.hasTransactions ? accountBalance.balance : null} />
      )}

      {/* "Closed trades 1" beside a blank win rate, explained. */}
      <MissingExitDateNotice missing={missingExitDate} />

      <DashboardGrid
        initialLayout={settings.dashboard_layout}
        widgets={{
          performance: <PerformanceChart data={performanceSeries} />,
          calendar: <MonthlyCalendar year={localYear} month={localMonth} dailyPL={monthlyPL} />,
          recent_trades: <RecentTradesList trades={recentTrades} />,
          best_worst_setup: <BestWorstSetup best={bestWorstSetup.best} worst={bestWorstSetup.worst} />,
          recent_notes: <RecentNotesList notes={recentNotes} />,
          recent_emotions: <RecentEmotionsList entries={recentEmotions} />,
        }}
      />
      </div>
    </div>
  );
}

function RecentTradesList({ trades }: { trades: Trade[] }) {
  if (trades.length === 0) {
    return <p className="text-sm text-zinc-500">No trades yet. Log your first one to get started.</p>;
  }

  return (
    <ul className="flex flex-col">
      {trades.map((trade) => (
        <li key={trade.id} className="border-b border-zinc-100 last:border-0 dark:border-subtle">
          <Link
            href={`/trades/${trade.id}`}
            className="flex items-baseline justify-between gap-3 py-2 hover:bg-zinc-50 dark:hover:bg-zinc-800/60"
          >
            <span className="flex min-w-0 items-baseline gap-2.5">
              <span className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                <Ticker>{trade.ticker}</Ticker>
              </span>
              <span className="text-xs capitalize text-zinc-500">
                {trade.status}
              </span>
            </span>
            {trade.dollar_pl !== null && (
              <Num signed className="shrink-0 text-sm">
                {formatMoney(trade.dollar_pl, { sign: "always" })}
              </Num>
            )}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function BestWorstSetup({ best, worst }: { best: SetupStats | null; worst: SetupStats | null }) {
  if (!best) {
    return <p className="text-sm text-zinc-500">No tagged, closed trades yet.</p>;
  }

  return (
    <div className="flex flex-col gap-4">
      <SetupRow label="Best setup" stats={best} />
      {worst && <SetupRow label="Worst setup" stats={worst} />}
    </div>
  );
}

function SetupRow({ label, stats }: { label: string; stats: SetupStats }) {
  return (
    <div>
      <p className="text-xs text-zinc-500">{label}</p>
      <div className="mt-0.5 flex flex-wrap items-baseline justify-between gap-x-3">
        <p className="text-sm font-semibold capitalize text-zinc-900 dark:text-zinc-100">{stats.tag.replace(/_/g, " ")}</p>
        <Num signed className="text-base font-semibold">
          {formatMoney(stats.totalPL, { sign: "always" })}
        </Num>
      </div>
      <p className="text-xs text-zinc-500">
        {stats.winRate !== null ? `${(stats.winRate * 100).toFixed(0)}% win` : "—"} · {countOf(stats.trades, "trade")}
      </p>
    </div>
  );
}

function RecentNotesList({ notes }: { notes: RecentNote[] }) {
  if (notes.length === 0) {
    return <p className="text-sm text-zinc-500">No notes logged yet.</p>;
  }

  return (
    <ul className="@container flex flex-col">
      {notes.map((note, i) => (
        <li key={`${note.tradeId}-${i}`}>
          <Link href={`/trades/${note.tradeId}`} className="block border-b border-zinc-100 py-2 dark:border-subtle hover:bg-zinc-50 dark:hover:bg-zinc-800/60">
            {/* Where it's wide, each note is one line: trade, question, text. */}
            <div className="@3xl:grid @3xl:grid-cols-[14rem_minmax(0,1fr)] @3xl:items-baseline @3xl:gap-6">
              <p className="text-xs text-zinc-500">
                <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  <Ticker>{note.ticker}</Ticker>
                </span>{" "}
                · {note.label}
              </p>
              <p className="mt-0.5 line-clamp-2 text-sm text-zinc-700 dark:text-zinc-300 @3xl:mt-0 @3xl:line-clamp-1">{note.text}</p>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function RecentEmotionsList({ entries }: { entries: EmotionHistoryEntry[] }) {
  if (entries.length === 0) {
    return <p className="text-sm text-zinc-500">No emotion entries yet.</p>;
  }

  return (
    <ul className="flex flex-col">
      {entries.map((entry) => (
        <li key={entry.tradeId} className="border-b border-zinc-100 last:border-0 dark:border-subtle">
          <Link
            href={`/trades/${entry.tradeId}`}
            className="flex flex-wrap items-center justify-between gap-2 py-1.5 hover:bg-zinc-50 dark:hover:bg-zinc-800/60"
          >
            <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
              <Ticker>{entry.ticker}</Ticker>
            </span>
            <span className="flex flex-wrap gap-1 text-xs text-zinc-500">
              {entry.before.map((e) => (
                <span key={e} className="rounded-full border border-zinc-200 px-2 py-0.5 dark:border-subtle">
                  {e}
                </span>
              ))}
              {entry.intensity !== null && (
                <span className="tnum rounded-full border border-zinc-200 px-2 py-0.5 font-mono dark:border-subtle">
                  {entry.intensity}/10
                </span>
              )}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
