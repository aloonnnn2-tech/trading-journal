"use client";

import { Num } from "@/components/ui/Num";
import { Ticker } from "@/components/ui/Ticker";
import Link from "next/link";
import { useCallback, useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import type { Trade } from "@/lib/trades/types";
import { formatMoney } from "@/lib/format/money";
import { formatDate } from "@/lib/dates/format";
import { TradePanel } from "./trade-panel";
import { usePreferences } from "@/components/preferences/preferences-provider";
import { useRouter } from "next/navigation";
import { ResultBadge } from "./result-badge";
import { orderTypeLabel } from "@/lib/trades/order-labels";

// The trade table and its side panel (Phase 4A of docs/design-audit.md).
//
// Clicking a row -- or its ticker -- opens the trade in a panel on the right
// and adds ?trade=<id> to the list's own URL, through the native History API
// that Next 16 folds into useSearchParams: nothing re-renders on the server
// and the list keeps its filters, sort and scroll. Not the parallel +
// intercepting route the spec suggests: that would also catch the "Add
// trade", screenshot and `n` flows, which router.push to /trades/<id> from
// here and must land on the full editor (Alon chose this, 2026-09-28).
//
// A direct link or refresh of /trades/<id> is still the full page, and a
// modified click on the ticker (new tab, new window) still goes there too.

export function TradeList({
  trades,
  stratNamesByTradeId,
}: {
  trades: Trade[];
  stratNamesByTradeId: Record<string, string[]>;
}) {
  const searchParams = useSearchParams();
  const router = useRouter();
  // Setup -> Settings "Trade preview": off sends a row click straight to
  // the full trade page instead of the side panel.
  const { prefs } = usePreferences();
  const openId = searchParams.get("trade");
  const order = trades.map((t) => t.id);

  // Whether this page pushed the history entry the panel is on. If it did,
  // closing is a Back (so the browser's Back and Esc do the same thing); if
  // the panel came from a refresh or a shared link, closing replaces the URL
  // instead of leaving the page.
  const pushedRef = useRef(false);
  // The row to hand focus back to when the panel closes.
  const lastOpenRef = useRef<string | null>(null);

  const urlWith = useCallback(
    (id: string | null) => {
      const params = new URLSearchParams(searchParams.toString());
      if (id) params.set("trade", id);
      else params.delete("trade");
      const qs = params.toString();
      return qs ? `?${qs}` : window.location.pathname;
    },
    [searchParams],
  );

  const open = useCallback(
    (id: string) => {
      if (openId === id) return;
      if (openId) {
        // Already open: switching trades replaces, so Back still closes.
        window.history.replaceState(null, "", urlWith(id));
      } else {
        window.history.pushState(null, "", urlWith(id));
        pushedRef.current = true;
      }
    },
    [openId, urlWith],
  );

  const close = useCallback(() => {
    if (pushedRef.current) {
      pushedRef.current = false;
      window.history.back();
    } else {
      window.history.replaceState(null, "", urlWith(null));
    }
  }, [urlWith]);

  useEffect(() => {
    if (openId) {
      lastOpenRef.current = openId;
      return;
    }
    // Closed: return focus to the row that was open, so a keyboard user
    // carries on from where they were.
    const last = lastOpenRef.current;
    if (last) {
      // The phone card and the table row both carry the id; one is hidden.
      [...document.querySelectorAll<HTMLElement>(`[data-trade-link="${last}"]`)]
        .find((el) => el.offsetParent !== null)
        ?.focus();
      lastOpenRef.current = null;
    }
    pushedRef.current = false;
  }, [openId]);

  if (trades.length === 0) {
    return (
      <p data-v2-empty className="py-8 text-center text-sm text-zinc-500">
        No trades match your filters.
      </p>
    );
  }

  // Shared by the phone cards and the table rows: plain click opens the
  // preview (or the full page, per Settings); modified clicks are the
  // browser's, so ctrl/cmd/middle-click still opens a new tab.
  const onRowClick = (id: string, e: React.MouseEvent) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (prefs.tradePreview) open(id);
    else router.push(`/trades/${id}`);
  };

  return (
    <>
      {/* Phones: one card per trade. The 7-column table below only fitted by
          scrolling sideways, cutting every row off mid-way. The card keeps
          what a trader scans for -- ticker, result, P/L, R:R, date -- and the
          full detail is one tap away. */}
      <ul className="flex flex-col sm:hidden">
        {trades.map((trade) => (
          <li key={trade.id}>
            <a
              href={`/trades/${trade.id}`}
              data-trade-link={trade.id}
              onClick={(e) => onRowClick(trade.id, e)}
              className={`flex items-center justify-between gap-3 border-b border-zinc-100 px-4 py-3 dark:border-subtle ${
                trade.id === openId
                  ? "bg-zinc-100 dark:bg-white/5"
                  : ""
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="truncate font-semibold text-zinc-900 dark:text-zinc-50"><Ticker>{trade.ticker}</Ticker></span>
                  {trade.dollar_pl !== null && (
                    <span className="text-xs"><ResultBadge result={trade.result} status={trade.status} /></span>
                  )}
                </div>
                <p className="mt-0.5 truncate text-xs text-zinc-500">
                  {formatDate(trade.entry_date)}
                  {orderTypeLabel(trade) ? ` · ${orderTypeLabel(trade)}` : ""}
                  {trade.risk_reward_ratio != null ? ` · R:R ${trade.risk_reward_ratio.toFixed(2)}` : ""}
                  {(stratNamesByTradeId[trade.id] ?? []).length > 0 ? ` · ${stratNamesByTradeId[trade.id].join(", ")}` : ""}
                </p>
              </div>
              {trade.dollar_pl !== null ? (
                <span className="shrink-0 text-sm">
                  <Num signed>{formatMoney(trade.dollar_pl, { sign: "always" })}</Num>
                </span>
              ) : (
                <span className="shrink-0 text-xs capitalize text-zinc-500">{trade.status}</span>
              )}
            </a>
          </li>
        ))}
      </ul>

      <div className="hidden overflow-x-auto sm:block">
        <table className="min-w-full text-left text-sm">
          <thead className="border-b border-zinc-200 dark:border-subtle text-xs text-zinc-500">
            <tr>
              <th className="px-3 py-2 first:pl-5 last:pr-5 last:text-right">Ticker</th>
              <th className="px-3 py-3 first:pl-5 last:pr-5 last:text-right">Status</th>
              <th className="px-3 py-3 first:pl-5 last:pr-5 last:text-right">Result</th>
              <th className="px-3 py-3 first:pl-5 last:pr-5 last:text-right">Tags</th>
              {/* data-num is inert in V1. In V2 it right-aligns the column and
                  gives it the mono, tabular figures a numeric column needs. */}
              <th data-num className="px-3 py-3 first:pl-5 last:pr-5 last:text-right">Entry Date</th>
              <th data-num className="px-3 py-3 first:pl-5 last:pr-5 last:text-right">R:R</th>
              <th data-num className="px-3 py-3 first:pl-5 last:pr-5 last:text-right">Dollar P/L</th>
            </tr>
          </thead>
          <tbody>
            {trades.map((trade) => {
              const selected = trade.id === openId;
              return (
                <tr
                  key={trade.id}
                  data-selected={selected || undefined}
                  onClick={(e) => onRowClick(trade.id, e)}
                  className={`cursor-pointer border-b border-zinc-100 dark:border-zinc-800/60 last:border-0 ${
                    selected ? "bg-zinc-100 dark:bg-white/5" : "hover:bg-zinc-50 dark:hover:bg-zinc-800/40"
                  }`}
                >
                  <td className="px-3 py-2.5 first:pl-5 last:pr-5 last:text-right">
                    <Link
                      href={`/trades/${trade.id}`}
                      data-trade-link={trade.id}
                      className="font-semibold text-zinc-900 dark:text-zinc-100 hover:text-primary"
                    >
                      <Ticker>{trade.ticker}</Ticker>
                    </Link>
                    {trade.mode === "investment" && (
                      <span className="ml-2 text-xs text-zinc-500">(Investment)</span>
                    )}
                  </td>
                  <td className="px-3 py-3 first:pl-5 last:pr-5 last:text-right text-zinc-600 dark:text-zinc-400">
                    <span className="capitalize">{trade.status}</span>
                    {orderTypeLabel(trade) && <span className="block text-[11px] text-zinc-500">{orderTypeLabel(trade)}</span>}
                  </td>
                  <td className="px-3 py-3 first:pl-5 last:pr-5 last:text-right">
                    <ResultBadge result={trade.result} status={trade.status} />
                  </td>
                  <td className="px-3 py-3 first:pl-5 last:pr-5 last:text-right">
                    <TagChips tags={stratNamesByTradeId[trade.id] ?? []} />
                  </td>
                  {/* formatDate, not toLocaleDateString(): this is a client
                      component now, and a runtime-locale date renders
                      differently on the server and in the browser -- a
                      hydration mismatch React answers by re-rendering the page.
                      See src/lib/dates/format.ts. */}
                  <td data-num className="px-3 py-3 first:pl-5 last:pr-5 last:text-right text-zinc-600 dark:text-zinc-400">
                    {formatDate(trade.entry_date)}
                  </td>
                  {/* Planned reward against planned risk. Unlike P/L it's known
                      before the trade is over, so it's the one number here that
                      says something about a position still open. */}
                  <td data-num className="px-3 py-3 first:pl-5 last:pr-5 last:text-right text-zinc-600 dark:text-zinc-400">
                    {trade.risk_reward_ratio != null ? (
                      <Num>{trade.risk_reward_ratio.toFixed(2)}</Num>
                    ) : (
                      <span className="text-zinc-400 dark:text-zinc-600">—</span>
                    )}
                  </td>
                  <td data-num className="px-3 py-3 first:pl-5 last:pr-5 last:text-right">
                    {trade.dollar_pl !== null ? (
                      <Num signed>{formatMoney(trade.dollar_pl, { sign: "always" })}</Num>
                    ) : (
                      <span className="text-zinc-400 dark:text-zinc-600">—</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {openId && <TradePanel id={openId} order={order} onNavigate={open} onClose={close} />}
    </>
  );
}

function TagChips({ tags }: { tags: string[] }) {
  if (tags.length === 0) return <span className="text-zinc-400 dark:text-zinc-600">—</span>;
  return (
    <span className="text-zinc-600 dark:text-zinc-400">{tags.join(", ")}</span>
  );
}
