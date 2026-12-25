"use client";

import type { ParseResult } from "@/lib/ocr/types";
import { shouldAutofill } from "@/lib/ocr/types";
import { ConfidenceBadge } from "@/components/ocr/ConfidenceBadge";
import { ORDER_TYPE_OPTIONS, REQUIRED, sizedInLots, toInput, type FieldDef, type FormValues } from "@/lib/trades/screenshot-form";

export const inputClass =
  "w-full border px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 outline-none field rounded-md";
const labelClass = "mb-1 flex items-center text-xs font-medium text-zinc-500";

/** One field of a trade read from a screenshot: the value, how sure the
 *  reader was, and a suggestion when it wasn't sure enough to fill it in. */
export function ScreenshotField({
  field: { key, label: plainLabel, type },
  id,
  values,
  result,
  onChange,
}: {
  field: FieldDef;
  /** Ties the <label> to its control. */
  id: string;
  values: FormValues;
  result: ParseResult | null;
  onChange: (key: string, value: string) => void;
}) {
  const label = key === "shares" && sizedInLots(values) ? "Lots" : plainLabel;
  const detected = result?.core?.[key];
  const value = values[key] ?? "";

  // Read, but not certain enough to fill in by itself -- found by a pattern,
  // an ambiguous word ("Sell", "Filled"), or a greyed-out box. Offered with
  // its reason; it lands in the form only if the user clicks it.
  const suggested = detected && !shouldAutofill(detected) && !value ? detected : null;

  return (
    <div>
      <div className={labelClass}>
        {/* The badge sits outside the label: a control nested in a label
            steals the label's click. */}
        <label htmlFor={id}>{label}</label>
        {/* The hover text names where the value came from and the exact text
            the reader saw, so a wrong number can be traced to the screen. */}
        {detected && (
          <ConfidenceBadge
            confidence={detected.confidence}
            source={detected.raw ? `${detected.source} · read "${detected.raw}"` : detected.source}
          />
        )}
        {REQUIRED.includes(key) && !value && (
          <span className="ml-1.5 rounded bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-400">
            needs your input
          </span>
        )}
      </div>
      {type === "direction" ? (
        <select id={id} className={inputClass} value={value} onChange={(e) => onChange(key, e.target.value)}>
          <option value="" disabled>
            Choose…
          </option>
          <option value="long">Long</option>
          <option value="short">Short</option>
        </select>
      ) : type === "status" ? (
        <select id={id} className={inputClass} value={value} onChange={(e) => onChange(key, e.target.value)}>
          <option value="" disabled>
            Choose…
          </option>
          <option value="pending">Pending</option>
          <option value="open">Open</option>
          <option value="closed">Closed</option>
        </select>
      ) : type === "order_type" ? (
        <select id={id} className={inputClass} value={value} onChange={(e) => onChange(key, e.target.value)}>
          <option value="">Not shown / unknown</option>
          {ORDER_TYPE_OPTIONS.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      ) : type === "time_in_force" ? (
        <select id={id} className={inputClass} value={value} onChange={(e) => onChange(key, e.target.value)}>
          <option value="">Not shown / unknown</option>
          <option value="gtc">Good till cancelled</option>
          <option value="day">Day</option>
        </select>
      ) : (
        <input
          id={id}
          type={type === "number" ? "number" : type === "date" ? "date" : "text"}
          step={type === "number" ? "any" : undefined}
          placeholder={type === "number" ? "0.00" : type === "text" ? "" : undefined}
          className={inputClass}
          value={value}
          onChange={(e) => onChange(key, key === "ticker" ? e.target.value.toUpperCase() : e.target.value)}
        />
      )}
      {suggested && (
        <button
          type="button"
          onClick={() => onChange(key, toInput(key, suggested.value))}
          title={suggested.raw ? `Read "${suggested.raw}"` : undefined}
          className="mt-1 block text-left text-[11px] text-amber-600 hover:underline dark:text-amber-400"
        >
          Maybe{" "}
          {key === "order_type"
            ? (ORDER_TYPE_OPTIONS.find(([v]) => v === suggested.value)?.[1] ?? String(suggested.value))
            : String(suggested.value)}
          ? ({suggested.source}). Use it
        </button>
      )}
    </div>
  );
}
