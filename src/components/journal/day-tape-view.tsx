"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Num } from "@/components/ui/Num";
import { Ticker } from "@/components/ui/Ticker";
import { PendingLinkHint } from "@/components/nav/pending-link-hint";
import { formatDayAmount, formatMoney } from "@/lib/format/money";
import { countOf } from "@/lib/format/count";
import { dayName, TAPE_DAYS, type TapeDay } from "@/lib/journal/day-tape";

// The strip is part of every page, so moving between pages would blank it for
// as long as the new one takes. The days last shown stand in until then.
let lastDays: TapeDay[] | null = null;

const FRAME = "relative h-[3.25rem] shrink-0 border-b border-subtle print:hidden";
const POPOVER_WIDTH = 240;

export function DayTapeFallback() {
  if (lastDays) return <Strip days={lastDays} />;
  return (
    <div aria-hidden className={`${FRAME} flex flex-row-reverse overflow-hidden`}>
      {Array.from({ length: TAPE_DAYS }).map((_, i) => (
        <div key={i} className="min-w-[4.5rem] flex-1 border-l border-subtle" />
      ))}
    </div>
  );
}

export function DayTapeView({ days }: { days: TapeDay[] }) {
  useEffect(() => {
    lastDays = days;
  }, [days]);
  return <Strip days={days} />;
}

function Strip({ days }: { days: TapeDay[] }) {
  const frameRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<{ key: string; left: number } | null>(null);
  const openDay = open && days.find((d) => d.key === open.key);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!frameRef.current?.contains(e.target as Node)) setOpen(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(null);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function toggle(day: TapeDay, button: HTMLElement) {
    if (open?.key === day.key) return setOpen(null);
    const frame = frameRef.current!.getBoundingClientRect();
    const left = button.getBoundingClientRect().left - frame.left;
    setOpen({ key: day.key, left: Math.max(8, Math.min(left, frame.width - POPOVER_WIDTH - 8)) });
  }

  const biggest = Math.max(1, ...days.map((d) => Math.abs(d.pl)));

  return (
    <div ref={frameRef} className={FRAME}>
      {/* Newest first in the document and on the right on screen, so a narrow
          screen starts at today and scrolls back in time. */}
      <ul
        aria-label="Your last trading days"
        onScroll={() => setOpen(null)}
        className="flex h-full flex-row-reverse overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {days.map((day, i) => {
          const { weekday, date } = dayName(day.key);
          const traded = day.trades.length > 0;
          const tone = day.pl > 0 ? "--chart-pos" : day.pl < 0 ? "--chart-neg" : "--chart-muted";
          return (
            <li key={day.key} className="min-w-[4.5rem] flex-1 border-l border-subtle last:border-l-0">
              <button
                type="button"
                disabled={!traded}
                aria-expanded={open?.key === day.key}
                aria-label={
                  traded
                    ? `${weekday}, ${date}: ${formatMoney(day.pl, { sign: "always" })} from ${countOf(day.trades.length, "trade")}`
                    : `${weekday}, ${date}: no closed trades`
                }
                onClick={(e) => toggle(day, e.currentTarget)}
                className={`flex h-full w-full flex-col justify-center gap-0.5 px-2 text-left leading-none ${
                  traded ? "hover:brightness-110" : ""
                }`}
                style={
                  traded
                    ? {
                        background: `color-mix(in srgb, var(${tone}) ${Math.round(10 + 30 * (Math.abs(day.pl) / biggest))}%, transparent)`,
                      }
                    : undefined
                }
              >
                <span className={`whitespace-nowrap text-[11px] ${i === 0 ? "font-semibold text-zinc-900 dark:text-zinc-50" : "text-zinc-600 dark:text-zinc-400"}`}>
                  {i === 0 ? "Today" : `${weekday} ${date.split(" ")[1]}`}
                </span>
                <span className={`tnum whitespace-nowrap font-mono text-xs tracking-tight ${traded ? "font-medium text-zinc-900 dark:text-zinc-50" : "text-zinc-500"}`}>
                  {traded ? formatDayAmount(day.pl) : "—"}
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      {open && openDay && (
        <div
          role="dialog"
          aria-label={`Trades closed ${dayName(openDay.key).weekday}, ${dayName(openDay.key).date}`}
          style={{ left: open.left, width: POPOVER_WIDTH }}
          className="absolute top-full z-30 mt-1 max-h-80 overflow-y-auto rounded-lg border border-zinc-200 bg-white py-1.5 shadow-lg dark:border-subtle dark:bg-card"
        >
          <p className="flex items-baseline justify-between gap-3 px-3 pb-1.5 text-xs text-zinc-500">
            <span>
              {dayName(openDay.key).weekday}, {dayName(openDay.key).date}
            </span>
            <Num signed>{formatMoney(openDay.pl, { sign: "always" })}</Num>
          </p>
          {openDay.trades.map((trade) => (
            <Link
              key={trade.id}
              href={`/trades/${trade.id}`}
              className="relative flex items-baseline justify-between gap-3 px-3 py-1.5 text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              <span className="font-semibold text-zinc-900 dark:text-zinc-50">
                <Ticker>{trade.ticker}</Ticker>
              </span>
              <Num signed>{formatMoney(trade.pl, { sign: "always", placeholder: "—" })}</Num>
              <PendingLinkHint className="rounded-none" />
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
