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
import { StatCard } from "@/components/ui/StatCard";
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
    <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-5 sm:p-8">
      <TrackPageView event="dashboard_viewed" />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
            Dashboard
          </h1>
          <p className="mt-0.5 text-sm text-zinc-500">{dateLabel}</p>
        </div>
        <QuickTradeButton
          accountBalance={accountBalance.hasTransactions ? accountBalance.balance : null}
        />
      </div>

      {/* Phase 4D: an empty journal says how to start it. */}
      {counts.all === 0 && (
        <ImportFirstTrade accountBalance={accountBalance.hasTransactions ? accountBalance.balance : null} />
      )}

      {/* "Closed trades 1" beside a blank win rate, explained. */}
      <MissingExitDateNotice missing={missingExitDate} />

      <section className="flex flex-col gap-3">
        <h2 className="sr-only">Key figures</h2>
        {/* Five in one row; two to a row on a phone, with the cash card -- the
            one with buttons, so also the widest on a desktop -- across both. */}
        <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-[1fr_1fr_1fr_1fr_1.4fr] [&>*:last-child]:col-span-2 lg:[&>*:last-child]:col-span-1">
          <StatCard
            label="Net P/L"
            value={formatMoney(accountBalance.tradePL, { sign: "always" })}
            signed
            tooltip="Everything your trades have made or lost so far, including shares already sold from positions that are still open."
          />
          <StatCard
            label="Win rate"
            value={winRate.rate === null ? "—" : `${(winRate.rate * 100).toFixed(0)}%`}
          />
          <StatCard label="Open trades" value={String(counts.open)} />
          <StatCard label="Closed trades" value={String(counts.closed)} />
          <AccountCashCard initialBalance={accountBalance} initialTransactions={accountTransactions} />
        </div>
        <ul className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-zinc-500 dark:text-zinc-400">
          <li>
            Today&apos;s P/L <Num signed>{formatMoney(todayPL, { sign: "always" })}</Num>
          </li>
          <li>
            Pending orders <Num className="text-zinc-900 dark:text-zinc-100">{counts.pending}</Num>
          </li>
          <li className="flex items-center gap-1.5">
            <span>
              Needs-attention streak{" "}
              <span className="text-zinc-900 dark:text-zinc-100">
                <Num>{attentionStreak}</Num> {attentionStreak === 1 ? "day" : "days"}
              </span>
            </span>
            <InfoTip text="Consecutive days with at least one trade that has every required field filled in. A day with no trades, or with only incomplete ones, breaks the streak." />
          </li>
        </ul>
      </section>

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
            className="flex items-center justify-between gap-3 rounded-md px-2 py-2.5 hover:bg-zinc-50 dark:hover:bg-zinc-800/60"
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <span className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">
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
    <div className="flex flex-col gap-3">
      <SetupRow label="Best setup" stats={best} />
      {worst && <SetupRow label="Worst setup" stats={worst} />}
    </div>
  );
}

function SetupRow({ label, stats }: { label: string; stats: SetupStats }) {
  return (
    <div className="rounded-lg border border-zinc-100 px-3 py-2.5 dark:border-subtle">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-xs text-zinc-500">{label}</p>
        <Num signed className="text-sm">{formatMoney(stats.totalPL, { sign: "always" })}</Num>
      </div>
      <p className="mt-1 text-sm font-medium capitalize text-zinc-900 dark:text-zinc-100">
        {stats.tag.replace(/_/g, " ")}
      </p>
      <div className="mt-2 flex items-center gap-2">
        <div className="h-1 flex-1 bg-zinc-200 dark:bg-zinc-800">
          <div
            className="h-full bg-zinc-500 dark:bg-zinc-400"
            style={{ width: `${((stats.winRate ?? 0) * 100).toFixed(0)}%` }}
          />
        </div>
        <span className="text-xs text-zinc-500">
          {stats.winRate !== null ? `${(stats.winRate * 100).toFixed(0)}% win` : "—"} · {countOf(stats.trades, "trade")}
        </span>
      </div>
    </div>
  );
}

function RecentNotesList({ notes }: { notes: RecentNote[] }) {
  if (notes.length === 0) {
    return <p className="text-sm text-zinc-500">No notes logged yet.</p>;
  }

  return (
    <ul className="flex flex-col gap-1">
      {notes.map((note, i) => (
        <li key={`${note.tradeId}-${i}`}>
          <Link href={`/trades/${note.tradeId}`} className="block rounded-md px-2 py-2 hover:bg-zinc-50 dark:hover:bg-zinc-800/60">
            <p className="text-xs text-zinc-500">
              <span className="font-medium text-zinc-700 dark:text-zinc-300">
                <Ticker>{note.ticker}</Ticker>
              </span>{" "}
              · {note.label}
            </p>
            <p className="mt-0.5 line-clamp-2 text-sm text-zinc-700 dark:text-zinc-300">{note.text}</p>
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
            className="flex flex-wrap items-center justify-between gap-2 rounded-md px-2 py-2.5 hover:bg-zinc-50 dark:hover:bg-zinc-800/60"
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
