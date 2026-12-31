"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  CALCULATOR,
  COLUMN,
  DASH,
  DirectionToggle,
  NumberField,
  parseNumber,
  StatList,
} from "@/components/landing/calculator-fields";
import { formatMoney } from "@/lib/format/money";
import { calculateGapRisk, TABLE_GAPS, type GapOutcome, type GapRiskField } from "@/lib/gap-risk/calculate";
import { formatPct, formatR, gapHeadline, safeSizeSentence, twoDecimals } from "@/lib/gap-risk/words";
import type { Direction } from "@/lib/position-size/calculate";
import { countPublic, GAP_RISK_COUNTS } from "@/lib/tracking/public-counts";

// The interactive part of /gap-risk-calculator. What the visitor types stays
// in component state: never stored, never sent. The one thing sent is an
// anonymous "someone used this" count, with no numbers in it.
//
// Starts from a worked example, like the other calculators, so the server's
// HTML already carries an answer.

const DEFAULTS: Record<GapRiskField, string> = {
  entry: "50",
  stop: "48",
  priceNow: "49",
  shares: "125",
  account: "25000",
  plannedRiskPct: "1",
  maxGapLossPct: "3",
  gapPct: "10",
  commission: "0",
};

const FIELDS: {
  key: GapRiskField;
  label: string;
  prefix?: string;
  suffix?: string;
  hint?: string;
  help?: string;
  wide?: boolean;
}[] = [
  { key: "entry", label: "Entry price", prefix: "$" },
  { key: "stop", label: "Stop price", prefix: "$" },
  { key: "priceNow", label: "Price now", prefix: "$", hint: "Last close" },
  { key: "shares", label: "Shares" },
  { key: "account", label: "Account size", prefix: "$" },
  { key: "plannedRiskPct", label: "Planned risk", suffix: "%", hint: "Per trade" },
  { key: "maxGapLossPct", label: "Most you'd accept losing on a gap", suffix: "%", hint: "Of account", wide: true },
  {
    key: "gapPct",
    label: "Gap size",
    suffix: "%",
    wide: true,
    help: "Not sure? Use the stock's usual earnings move. Many brokers show an “expected move” on the options chain before earnings.",
  },
  { key: "commission", label: "Commission per side", prefix: "$", hint: "Optional", wide: true },
];

/** A loss as the P/L it is: 737.5 -> "−$737.50", -120 -> "+$120.00". */
const pl = (loss: number) => formatMoney(-loss, { sign: "always" });
const minus = (text: string) => text.replace("-", "−");
const plR = (r: number) => minus(formatR(-r));
const plPct = (pct: number) => `${minus(twoDecimals(-pct))}%`;
const plColor = (loss: number) => (loss > 0 ? "text-loss" : loss < 0 ? "text-profit" : "text-zinc-900 dark:text-zinc-50");

const TH = "py-2 pl-2 text-right font-medium first:pl-0 first:text-left";
const CELL = "py-2 pl-2 text-right whitespace-nowrap";
const TD = `${CELL} text-zinc-900 dark:text-zinc-50`;
const ROW_HEAD = "py-2 text-left font-medium text-zinc-700 dark:text-zinc-300";
const H3 = "text-base font-semibold tracking-tight text-zinc-900 dark:text-zinc-50";

export function GapRiskCalculator() {
  const [direction, setDirection] = useState<Direction>("long");
  const [values, setValues] = useState(DEFAULTS);
  // "Price now" follows the entry until the visitor types their own: left at
  // the example's $49, it would fail against any other stock's stop.
  const [ownPriceNow, setOwnPriceNow] = useState(false);
  const [changed, setChanged] = useState(false);
  const counted = useRef(false);
  const id = useId();

  const numbers = Object.fromEntries(
    Object.entries(values).map(([key, value]) => [key, readField(value)]),
  ) as Record<GapRiskField, number | null>;
  const result = calculateGapRisk({ direction, ...numbers });
  const r = result.ok ? result : null;
  const errors = result.ok ? {} : result.errors;

  // Once per visit, and only for the visitor's own numbers: the example they
  // land on doesn't count as using the tool.
  const used = changed && result.ok;
  useEffect(() => {
    if (!used || counted.current) return;
    counted.current = true;
    countPublic(GAP_RISK_COUNTS.used);
  }, [used]);

  function change(key: GapRiskField, value: string) {
    setChanged(true);
    if (key === "priceNow") setOwnPriceNow(true);
    setValues((v) => ({
      ...v,
      [key]: value,
      ...(key === "entry" && !ownPriceNow && { priceNow: value }),
    }));
  }

  const rows: { gapPct: number; full: GapOutcome | null }[] = r
    ? r.table.map((full) => ({ gapPct: full.gapPct, full }))
    : TABLE_GAPS.map((gapPct) => ({ gapPct, full: null }));

  return (
    <div className="flex flex-col gap-10">
      <div className={CALCULATOR}>
        <form onSubmit={(e) => e.preventDefault()} className={COLUMN} aria-label="Trade details">
          <DirectionToggle
            name={`${id}-direction`}
            value={direction}
            onChange={(d) => {
              setChanged(true);
              setDirection(d);
            }}
          />
          <div className="grid grid-cols-2 gap-4">
            {FIELDS.map((f) => (
              <NumberField
                key={f.key}
                id={`${id}-${f.key}`}
                label={f.label}
                prefix={f.prefix}
                suffix={f.suffix}
                hint={f.hint}
                help={f.help}
                error={errors[f.key]}
                className={f.wide ? "col-span-2" : undefined}
                value={values[f.key]}
                onChange={(value) => change(f.key, value)}
              />
            ))}
          </div>
        </form>

        <section aria-label="Results" className={COLUMN}>
          <p
            role="status"
            aria-live="polite"
            className="text-lg leading-relaxed font-medium text-zinc-900 dark:text-zinc-50"
          >
            {r
              ? gapHeadline(r, { direction, stop: numbers.stop!, priceNow: numbers.priceNow ?? numbers.entry! })
              : "Fix the marked fields to see your result."}
          </p>

          <div className="overflow-x-auto">
          <table className="w-full text-xs tabular-nums sm:text-sm">
            <thead>
              <tr className="text-xs text-zinc-500">
                <th scope="col" className={TH}>Result</th>
                <th scope="col" className={TH}>P/L</th>
                <th scope="col" className={TH}>R</th>
                <th scope="col" className={TH}>Of account</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-subtle">
              <tr>
                <th scope="row" className={ROW_HEAD}>Planned loss</th>
                <td className={TD}>{r ? pl(r.plannedLoss) : DASH}</td>
                <td className={TD}>{r ? plR(1) : DASH}</td>
                <td className={TD}>{r ? plPct(r.plannedLossPct) : DASH}</td>
              </tr>
              <tr>
                <th scope="row" className={ROW_HEAD}>If it gaps</th>
                <td className={`${CELL} font-semibold ${plColor(r?.gap.loss ?? 0)}`}>{r ? pl(r.gap.loss) : DASH}</td>
                <td className={TD}>{r ? plR(r.gap.lossInR) : DASH}</td>
                <td className={TD}>{r ? plPct(r.gap.lossPct) : DASH}</td>
              </tr>
            </tbody>
          </table>
        </div>
          <StatList
            stats={[
              {
                label: "Extra loss beyond your plan",
                value: r ? (r.extraVsPlan >= 0.005 ? formatMoney(r.extraVsPlan) : "None") : DASH,
              },
            ]}
          />

          <div>
            <h2 className={H3}>Position size that survives the gap</h2>
            <p className="mt-2 leading-relaxed text-zinc-700 dark:text-zinc-300">
              {r
                ? safeSizeSentence(r, {
                    plannedRiskPct: numbers.plannedRiskPct!,
                    maxGapLossPct: numbers.maxGapLossPct!,
                  })
                : DASH}
            </p>
            <div className="mt-2">
              <StatList
                stats={[
                  { label: `Shares by your normal risk${r?.limitedBy === "plan" ? " (your limit)" : ""}`, value: r ? r.sharesByPlan.toLocaleString("en-US") : DASH },
                  { label: `Shares by gap risk${r?.limitedBy === "gap" ? " (your limit)" : ""}`, value: r ? r.sharesByGap.toLocaleString("en-US") : DASH },
                ]}
              />
            </div>
          </div>
        </section>
      </div>

      <section aria-labelledby={`${id}-table`}>
        <h2 id={`${id}-table`} className={H3}>What different gaps would cost you</h2>
        <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
          Your profit or loss at the opening price, with the shares you entered.
        </p>
        <div className="mt-3 overflow-x-auto">
        <table className="w-full text-xs tabular-nums sm:text-sm">
          <thead>
            <tr className="text-xs text-zinc-500">
              <th scope="col" className={TH}>Gap</th>
              <th scope="col" className={TH}>Opens near</th>
              <th scope="col" className={TH}>P/L</th>
              <th scope="col" className={TH}>R</th>
              <th scope="col" className={TH}>Of account</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-200 border-y border-zinc-200 dark:divide-subtle dark:border-subtle">
            {rows.map(({ gapPct, full }) => {
              const note = [
                r && gapPct === r.gap.gapPct && "Your gap",
                full?.overLimit && "Over your limit",
              ].filter(Boolean).join(" · ");
              return (
                <tr key={gapPct} className={full?.overLimit ? "bg-zinc-100 dark:bg-white/5" : undefined}>
                  <th scope="row" className={ROW_HEAD}>
                    {formatPct(gapPct)}
                    {note && <span className="block text-xs font-normal text-zinc-600 dark:text-zinc-400">{note}</span>}
                  </th>
                  <td className={TD}>{full ? formatMoney(full.gapOpen) : DASH}</td>
                  <td className={`${CELL} ${plColor(full?.loss ?? 0)} ${full?.overLimit ? "font-semibold" : ""}`}>
                    {full ? pl(full.loss) : DASH}
                  </td>
                  <td className={TD}>{full ? plR(full.lossInR) : DASH}</td>
                  <td className={TD}>{full ? plPct(full.lossPct) : DASH}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>
        <p className="mt-5 border-l-2 border-amber-500 pl-3 text-sm leading-relaxed text-zinc-900 dark:text-zinc-100">
          A stop-limit order may not fill at all after a gap, so the loss can keep growing. A
          stop-market order fills, but near the opening price.
        </p>
      </section>
    </div>
  );
}

/** Blank is null (some fields allow it); text that isn't a number is NaN, so
 *  "abc" in an optional field is an error rather than silently ignored. */
function readField(value: string): number | null {
  return value.trim() === "" ? null : (parseNumber(value) ?? NaN);
}
