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
import { HeadlineFigure, LedgerRow } from "@/components/ui/Ledger";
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
    // A workspace, not a page: the account down the left, panels filling the
    // rest of the window edge to edge. On a phone the account comes first.
    <div className="grid w-full flex-1 lg:grid-cols-[18rem_minmax(0,1fr)]">
      <TrackPageView event="dashboard_viewed" />
      {/* Black in light mode too; `dark` gives its contents the dark colours. */}
      <aside aria-labelledby="key-figures" className="dark bg-zinc-950 text-zinc-100 lg:border-r lg:border-subtle">
        <div className="flex flex-col gap-5 px-4 py-5 lg:sticky lg:top-[53px] lg:z-20 lg:px-5">
          <div className="flex items-center justify-between gap-4 lg:flex-col lg:items-stretch">
            <div>
              <h1 className="text-lg font-semibold tracking-tight text-zinc-50">Dashboard</h1>
              <p className="text-sm text-zinc-400">{dateLabel}</p>
            </div>
            <QuickTradeButton
              accountBalance={accountBalance.hasTransactions ? accountBalance.balance : null}
            />
          </div>

          <h2 id="key-figures" className="sr-only">Key figures</h2>
          <div>
            <p className="flex items-center gap-1.5 text-sm text-zinc-400">
              Net P/L
              <InfoTip text="Everything your trades have made or lost so far, including shares already sold from positions that are still open." />
            </p>
            <HeadlineFigure signed>{formatMoney(accountBalance.tradePL, { sign: "always" })}</HeadlineFigure>
            <p className="mt-0.5 text-sm text-zinc-400">
              <Num signed>{formatMoney(todayPL, { sign: "always" })}</Num> today
            </p>
          </div>

          <AccountCashCard initialBalance={accountBalance} initialTransactions={accountTransactions} />

          <dl className="grid grid-cols-2 gap-x-6 lg:block">
            <LedgerRow label="Win rate">
              <Num>{winRate.rate === null ? "—" : `${(winRate.rate * 100).toFixed(0)}%`}</Num>
            </LedgerRow>
            <LedgerRow label="Open trades"><Num>{counts.open}</Num></LedgerRow>
            <LedgerRow label="Pending orders"><Num>{counts.pending}</Num></LedgerRow>
            <LedgerRow label="Closed trades"><Num>{counts.closed}</Num></LedgerRow>
            <div className="col-span-2">
              <LedgerRow
                label="Needs-attention streak"
                tooltip="Consecutive days with at least one trade that has every required field filled in. A day with no trades, or with only incomplete ones, breaks the streak."
              >
                <Num>{`${attentionStreak} ${attentionStreak === 1 ? "day" : "days"}`}</Num>
              </LedgerRow>
            </div>
          </dl>
        </div>
      </aside>

      <div className="flex min-w-0 flex-col bg-zinc-50 dark:bg-background">
      {/* Takes no space when there is nothing to say. */}
      <div className="flex flex-col gap-4 p-4 empty:hidden">
        {/* Phase 4D: an empty journal says how to start it. */}
        {counts.all === 0 && (
          <ImportFirstTrade accountBalance={accountBalance.hasTransactions ? accountBalance.balance : null} />
        )}
        {/* "Closed trades 1" beside a blank win rate, explained. */}
        <MissingExitDateNotice missing={missingExitDate} />
      </div>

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
    <ul className="-mx-4 -mt-3 flex flex-col">
      {trades.map((trade) => (
        <li key={trade.id} className="border-b border-zinc-100 dark:border-subtle">
          <Link
            href={`/trades/${trade.id}`}
            className="grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_6.5rem] items-center gap-3 px-4 py-2.5 text-sm hover:bg-zinc-50 dark:hover:bg-zinc-800/60"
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
              <p className="mt-0.5 line-clamp-1 text-sm text-zinc-700 dark:text-zinc-300 @3xl:mt-0">{note.text}</p>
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
