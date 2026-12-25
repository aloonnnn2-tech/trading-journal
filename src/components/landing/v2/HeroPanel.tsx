import { formatMoney } from "@/lib/format/money";
import { Num } from "@/components/ui/Num";

// The hero's drawn dashboard, in the real one's layout: figures on top, the
// running total under them, then trades. Static, and every figure is in the
// server HTML.

const pl = (v: number) => formatMoney(v, { sign: "always" });

const STATS: { label: string; value: string }[] = [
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
    <svg viewBox="0 0 504 156" className="w-full text-zinc-900 dark:text-zinc-50" aria-hidden="true">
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
        stroke="var(--color-primary)"
        strokeWidth="2"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function HeroPanel() {
  return (
    <div className="border-t-2 border-zinc-900 dark:border-zinc-100 pt-5">
      <dl className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div>
          <dt className="text-sm text-zinc-500 dark:text-zinc-400">Total P/L</dt>
          <dd className="mt-1 text-4xl font-semibold leading-none tracking-[-0.06em] sm:text-5xl">
            <Num signed>{pl(4928.61)}</Num>
          </dd>
        </div>
        <div className="flex gap-8">
          {STATS.map((s) => (
            <div key={s.label}>
              <dt className="text-sm text-zinc-500 dark:text-zinc-400">{s.label}</dt>
              <dd className="mt-1 text-xl font-semibold leading-tight text-zinc-900 dark:text-zinc-50">
                <Num>{s.value}</Num>
              </dd>
            </div>
          ))}
        </div>
      </dl>
      <div className="pt-7 pb-3">
        <EquityChartSvg />
      </div>
      <ul className="border-t border-zinc-200 dark:border-subtle">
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
