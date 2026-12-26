"use client";

import Image from "next/image";
import { useId, useState } from "react";
import { X } from "lucide-react";
import { FormError } from "@/components/form-error";
import { choiceClass } from "@/components/ui/choice";
import type { ParseResult } from "@/lib/ocr/types";
import { fieldDef, MORE, PRIMARY, type FieldDef, type FormValues } from "@/lib/trades/screenshot-form";
import { inputClass, ScreenshotField } from "./screenshot-field";

// One trade in a list being checked before it is saved: from a screenshot
// (screenshot-batch.tsx) or from a file or pasted rows (import/import-review.tsx).

/** What the user can change on a row. */
export interface ReviewEdit {
  values: FormValues;
  setup: string;
  rulesFollowed: boolean | null;
  mistakes: string[];
}

export type ReviewChange = Partial<ReviewEdit> | ((row: ReviewEdit) => Partial<ReviewEdit>);

export const SHOWN: FieldDef[] = [
  fieldDef("ticker"),
  fieldDef("direction"),
  fieldDef("status"),
  fieldDef("entry_price"),
  fieldDef("exit_price"),
  fieldDef("exit_date"),
  { ...fieldDef("shares"), label: "Shares" },
  fieldDef("stop_loss"),
];

export function TradeReviewRow({
  row,
  name,
  fields = SHOWN,
  result = null,
  previewUrl,
  status,
  summary,
  startOpen = true,
  problems = [],
  flags,
  error = null,
  editable = true,
  locked,
  canRemove,
  setupListId,
  mistakeChoices,
  onChange,
  onRemove,
}: {
  row: ReviewEdit;
  name: string;
  fields?: FieldDef[];
  /** The screenshot's reading, for the "how sure" marks. */
  result?: ParseResult | null;
  previewUrl?: string;
  /** "Reading…", "Saved". */
  status?: string | false;
  /** The trade in one line. With it, the fields fold away until "Edit". */
  summary?: string;
  startOpen?: boolean;
  /** What stops this row from being saved. */
  problems?: string[];
  /** What is worth knowing about it. */
  flags: string[];
  error?: string | null;
  editable?: boolean;
  locked: boolean;
  canRemove: boolean;
  setupListId: string;
  mistakeChoices: string[];
  onChange: (change: ReviewChange) => void;
  onRemove: () => void;
}) {
  const id = useId();
  const [enlarged, setEnlarged] = useState(false);
  const [more, setMore] = useState(false);
  const [open, setOpen] = useState(startOpen);
  const folded = [...PRIMARY, ...MORE].filter((f) => !fields.some((s) => s.key === f.key));
  const set = (key: string, value: string) => onChange((r) => ({ values: { ...r.values, [key]: value } }));
  const showFields = editable && (!summary || open);

  return (
    <li
      aria-label={name}
      className={`border-b border-zinc-200 py-4 dark:border-subtle ${
        problems.length > 0 ? "-mx-3 border-l-2 border-l-amber-500 bg-amber-500/5 px-3" : ""
      }`}
    >
      <div className="flex items-center gap-3">
        {previewUrl && (
          <button
            type="button"
            onClick={() => setEnlarged((v) => !v)}
            aria-expanded={enlarged}
            aria-label={`${enlarged ? "Hide" : "Show"} the screenshot of ${name}`}
            className="relative h-10 w-14 shrink-0 overflow-hidden rounded-md border border-zinc-200 dark:border-zinc-700"
          >
            <Image src={previewUrl} alt="" fill unoptimized className="object-cover" />
          </button>
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-50">{name}</p>
          {summary && !open && <p className="text-sm text-zinc-600 dark:text-zinc-400">{summary}</p>}
        </div>
        {status && <span className="text-xs text-zinc-500">{status}</span>}
        {summary && editable && (
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-label={`${open ? "Close" : "Edit"} ${name}`}
            className="px-1 py-1.5 text-sm text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
          >
            {open ? "Close" : "Edit"}
          </button>
        )}
        {canRemove && (
          <button
            type="button"
            onClick={onRemove}
            aria-label={`Remove ${name}`}
            className="rounded-md p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
          >
            <X className="h-4 w-4" strokeWidth={2} />
          </button>
        )}
      </div>

      {enlarged && previewUrl && (
        <div className="relative mt-3 h-72 w-full">
          <Image src={previewUrl} alt={`Screenshot of ${name}`} fill unoptimized className="rounded-lg object-contain" />
        </div>
      )}

      {problems.length > 0 && (
        <ul className="mt-2 flex flex-col gap-0.5 text-sm font-medium text-amber-800 dark:text-amber-300">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}

      {showFields && (
        <fieldset disabled={locked} className="mt-3 min-w-0">
          <legend className="sr-only">{name}</legend>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {fields.map((field) => (
              <ScreenshotField key={field.key} field={field} id={`${id}-${field.key}`} values={row.values} result={result} onChange={set} />
            ))}
          </div>

          <div className="mt-3 flex flex-wrap items-end gap-x-6 gap-y-3">
            <div>
              <label htmlFor={`${id}-setup`} className="mb-1 block text-xs font-medium text-zinc-500">
                Setup
              </label>
              <input
                id={`${id}-setup`}
                list={setupListId}
                maxLength={80}
                value={row.setup}
                onChange={(e) => onChange({ setup: e.target.value })}
                placeholder="e.g. Breakout"
                className={`${inputClass} !w-44`}
              />
            </div>
            <div role="group" aria-labelledby={`${id}-rules`}>
              <p id={`${id}-rules`} className="mb-1 text-xs font-medium text-zinc-500">
                Followed your rules?
              </p>
              <div className="flex gap-2">
                {([true, false] as const).map((answer) => (
                  <button
                    key={String(answer)}
                    type="button"
                    aria-pressed={row.rulesFollowed === answer}
                    // A second tap takes the answer back.
                    onClick={() => onChange((r) => ({ rulesFollowed: r.rulesFollowed === answer ? null : answer }))}
                    className={choiceClass(row.rulesFollowed === answer)}
                  >
                    {answer ? "Yes" : "No"}
                  </button>
                ))}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMore((v) => !v)}
              aria-expanded={more}
              className="py-1.5 text-sm text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
            >
              {more ? "Fewer fields" : "More fields"}
            </button>
          </div>

          {row.rulesFollowed === false && mistakeChoices.length > 0 && (
            <div role="group" aria-labelledby={`${id}-wrong`} className="mt-3">
              <p id={`${id}-wrong`} className="mb-1 text-xs font-medium text-zinc-500">
                What went wrong? (optional)
              </p>
              <div className="flex flex-wrap gap-2">
                {mistakeChoices.map((choice) => {
                  const on = row.mistakes.includes(choice);
                  return (
                    <button
                      key={choice}
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        onChange((r) => ({ mistakes: on ? r.mistakes.filter((m) => m !== choice) : [...r.mistakes, choice] }))
                      }
                      className={choiceClass(on)}
                    >
                      {choice}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {more && (
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {folded.map((field) => (
                <ScreenshotField key={field.key} field={field} id={`${id}-${field.key}`} values={row.values} result={result} onChange={set} />
              ))}
            </div>
          )}
        </fieldset>
      )}

      {flags.length > 0 && (
        <ul className="mt-2 flex flex-col gap-0.5 text-xs text-amber-700 dark:text-amber-400">
          {flags.map((flag) => (
            <li key={flag}>{flag}</li>
          ))}
        </ul>
      )}
      <FormError size="xs" className="mt-2">
        {error}
      </FormError>
    </li>
  );
}
