"use client";

import type { Direction } from "@/lib/position-size/calculate";

// Inputs shared by the free calculators (/position-size-calculator,
// /risk-reward-calculator, /gap-risk-calculator). Text inputs with inputMode="decimal" rather than
// type="number": a number input swallows "50." mid-typing and scrolls its
// value under a trackpad, and both feel broken in a calculator. text-base
// keeps iOS from zooming the page on focus.

export const DASH = "–";

/** "" and anything that isn't a number become null; the math decides what
 *  null means for each field. Commas are allowed so "10,000" works. */
export function parseNumber(value: string): number | null {
  const trimmed = value.replace(/,/g, "").trim();
  if (trimmed === "") return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

/** The calculators' frame: one heavy rule over both halves, which are columns
 *  of the same sheet rather than two boxes. */
export const CALCULATOR = "grid gap-x-14 gap-y-10 border-t-2 border-zinc-900 dark:border-zinc-100 pt-6 md:grid-cols-2";
export const COLUMN = "flex min-w-0 flex-col gap-5";

export function DirectionToggle({
  name,
  value,
  onChange,
}: {
  name: string;
  value: Direction;
  onChange: (d: Direction) => void;
}) {
  return (
    <fieldset>
      <legend className="text-sm font-medium text-zinc-700 dark:text-zinc-300">Direction</legend>
      <div className="mt-2 grid grid-cols-2 gap-1 rounded-lg border border-zinc-200 p-1 dark:border-subtle">
        {(["long", "short"] as const).map((d) => (
          <label
            key={d}
            className="cursor-pointer rounded-md py-2 text-center text-sm font-medium text-zinc-600 transition-colors has-checked:bg-zinc-900 has-checked:text-white has-focus-visible:ring-2 has-focus-visible:ring-primary dark:text-zinc-400 dark:has-checked:bg-zinc-100 dark:has-checked:text-zinc-950"
          >
            <input
              type="radio"
              name={name}
              value={d}
              checked={value === d}
              onChange={() => onChange(d)}
              className="sr-only"
            />
            {d === "long" ? "Long" : "Short"}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function NumberField({
  id,
  label,
  value,
  onChange,
  prefix,
  suffix,
  hint,
  help,
  error,
  className,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  prefix?: string;
  suffix?: string;
  hint?: string;
  /** A line under the field. */
  help?: string;
  /** What's wrong with this field, in plain words. Marks the field too. */
  error?: string;
  className?: string;
}) {
  const describedBy = [error && `${id}-error`, help && `${id}-help`].filter(Boolean).join(" ") || undefined;
  return (
    <div className={className}>
      <label
        htmlFor={id}
        className="flex items-baseline justify-between text-sm font-medium text-zinc-700 dark:text-zinc-300"
      >
        {label}
        {hint && <span className="text-xs font-normal text-zinc-500">{hint}</span>}
      </label>
      <div
        className={`mt-1.5 flex items-center rounded-lg border bg-white px-3 transition-colors focus-within:border-primary focus-within:ring-1 focus-within:ring-primary dark:bg-deep ${error ? "border-amber-500" : "border-zinc-300 dark:border-subtle"}`}
      >
        {prefix && <span className="text-zinc-500" aria-hidden="true">{prefix}</span>}
        <input
          id={id}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="w-full min-w-0 bg-transparent px-1.5 py-2.5 text-base tabular-nums text-zinc-900 outline-none dark:text-zinc-50"
        />
        {suffix && <span className="text-zinc-500" aria-hidden="true">{suffix}</span>}
      </div>
      {error && (
        <p id={`${id}-error`} className="mt-1.5 border-l-2 border-amber-500 pl-2 text-xs leading-relaxed text-zinc-900 dark:text-zinc-100">
          {error}
        </p>
      )}
      {help && (
        <p id={`${id}-help`} className="mt-1.5 text-xs leading-relaxed text-zinc-500">
          {help}
        </p>
      )}
    </div>
  );
}

/** The always-present polite live region: an aria-live region added together
 *  with its text is often not announced, so this one is in the DOM from the
 *  first render and only its text changes. */
export function CalculatorMessage({ message }: { message: string }) {
  return (
    <p
      role="status"
      aria-live="polite"
      className={`text-sm ${message ? "border-l-2 border-amber-500 pl-3 text-zinc-900 dark:text-zinc-100" : "sr-only"}`}
    >
      {message}
    </p>
  );
}

export function StatList({ stats }: { stats: { label: string; value: string }[] }) {
  return (
    <dl className="flex flex-col divide-y divide-zinc-200 dark:divide-subtle">
      {stats.map((s) => (
        <div key={s.label} className="flex items-baseline justify-between gap-4 py-2">
          <dt className="text-sm text-zinc-600 dark:text-zinc-400">{s.label}</dt>
          <dd className="text-right text-sm font-medium tabular-nums text-zinc-900 dark:text-zinc-50">{s.value}</dd>
        </div>
      ))}
    </dl>
  );
}
