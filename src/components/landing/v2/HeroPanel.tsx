import { formatMoney } from "@/lib/format/money";
import { Num } from "@/components/ui/Num";

// The hero's drawn dashboard. Static, and every figure is in the server HTML.

const pl = (v: number) => formatMoney(v, { sign: "always" });

const STATS: { label: string; value: string; signed?: boolean }[] = [
  { label: "Total P/L", value: pl(4928.61), signed: true },
  { label: "Win rate", value: "54%" },
  { label: "Profit factor", value: "1.42" },
];

const TRADES: { ticker: string; direction: string; dollarPl: number }[] = [
  { ticker: "NVDA", direction: "Long", dollarPl: 612.4 },
  { ticker: "TSLA", direction: "Short", dollarPl: -248.91 },
  { ticker: "COIN", direction: "Long", dollarPl: 891.75 },
];

const EQUITY_POINTS =
  "0,128 28,122 56,127 84,114 112,119 140,104 168,110 196,117 224,98 252,103 280,88 308,94 336,74 364,80 392,62 420,68 448,46 476,52 504,30";

function EquityChartSvg() {
  return (
    <svg viewBox="0 0 504 156" className="w-full" aria-hidden="true">
      {[
        ["$6k", 28],
        ["$4k", 68],
        ["$2k", 108],
        ["$0", 148],
      ].map(([label, y]) => (
        <g key={label}>
          <line x1="0" x2="504" y1={y} y2={y} stroke="var(--chart-grid)" strokeWidth="1" />
          <text x="0" y={Number(y) - 5} fontSize="10" fontFamily="var(--font-geist-mono)" fill="var(--chart-muted)">
            {label}
          </text>
        </g>
      ))}
      <polyline
        points={EQUITY_POINTS}
        fill="none"
        stroke="var(--chart-pos)"
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function HeroPanel() {
  return (
    <div className="rounded-xl border border-zinc-200 bg-white dark:border-subtle dark:bg-card">
      <dl className="grid grid-cols-3 divide-x divide-zinc-200 border-b border-zinc-200 dark:divide-subtle dark:border-subtle">
        {STATS.map((s) => (
          <div key={s.label} className="px-3 py-3.5 sm:px-5">
            <dt className="text-xs text-zinc-500 dark:text-zinc-400">{s.label}</dt>
            <dd className="mt-1 text-sm font-semibold text-zinc-900 dark:text-zinc-50 sm:text-lg">
              <Num signed={s.signed}>{s.value}</Num>
            </dd>
          </div>
        ))}
      </dl>
      <div className="px-4 pt-5 pb-3 sm:px-5">
        <EquityChartSvg />
      </div>
      <ul className="border-t border-zinc-200 px-4 dark:border-subtle sm:px-5">
        {TRADES.map((t) => (
          <li
            key={t.ticker}
            className="flex items-center justify-between border-t border-zinc-100 py-2.5 text-sm first:border-0 dark:border-subtle"
          >
            <span>
              <span className="font-medium text-zinc-900 dark:text-zinc-100">{t.ticker}</span>
              <span className="ml-2 text-zinc-500 dark:text-zinc-400">{t.direction}</span>
            </span>
            <Num signed>{pl(t.dollarPl)}</Num>
          </li>
        ))}
      </ul>
    </div>
  );
}
