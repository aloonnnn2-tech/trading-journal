"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { FormError } from "@/components/form-error";
import { countOf } from "@/lib/format/count";
import { newIdempotencyKey } from "@/lib/http/idempotency-key";
import { countsTowardReport, repeatedRows } from "@/lib/trades/backfill";
import { isInJournal, type JournalIndex } from "@/lib/trades/import-duplicates";
import { comparable, rowNotes, rowProblems, toImportRow, type ImportedRow, type ImportFields } from "@/lib/trades/import-rows";
import { fieldDef, sizedInLots, type FieldDef } from "@/lib/trades/screenshot-form";
import { inputClass } from "../screenshot-field";
import { SHOWN, TradeReviewRow, type ReviewChange } from "../trade-review-row";

// The rows of a file, or pasted ones, checked before anything is saved. Rows
// that can't be saved as they are come first and open; the rest are one line
// each until "Edit".

const PAGE = 50;
/** Rows sent per request: well under the request size limit. */
const CHUNK = 4000;

const FIELDS: FieldDef[] = [...SHOWN.slice(0, 3), fieldDef("entry_date"), ...SHOWN.slice(3)];
const BUTTON =
  "rounded-lg border border-zinc-300 px-3 py-1.5 text-sm text-zinc-700 hover:border-zinc-500 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-200";

interface Row extends ImportedRow {
  key: string;
  mistakes: string[];
  /** As first read, so a row doesn't fold or move while it is being fixed. */
  startOpen: boolean;
}

export interface ImportOutcome {
  imported: number;
  skipped: number;
  errors: string[];
}

function toRows(read: ImportedRow[], journal: JournalIndex): Row[] {
  const rank = (r: ImportedRow) => (isInJournal(comparable(r), journal) ? 3 : rowProblems(r).length > 0 ? 0 : rowNotes(r).length > 0 ? 1 : 2);
  return read
    .map((r, i) => ({ ...r, key: String(i), mistakes: [], startOpen: rank(r) === 0, rank: rank(r) }))
    .sort((a, b) => a.rank - b.rank || Number(a.key) - Number(b.key));
}

function summaryOf({ values: v, setup }: Row): string {
  const dates = [v.entry_date, v.exit_date].filter(Boolean).join(" to ");
  return [
    v.direction === "short" ? "Short" : v.direction === "long" ? "Long" : null,
    v.entry_price && (v.exit_price ? `${v.entry_price} to ${v.exit_price}` : `in at ${v.entry_price}`),
    dates,
    v.shares && `${v.shares} ${sizedInLots(v) ? "lots" : "shares"}`,
    v.stop_loss && `stop ${v.stop_loss}`,
    setup,
  ]
    .filter(Boolean)
    .join(" · ");
}

export function ImportReview({
  read,
  unused,
  journal,
  accountBalance,
  fields,
  strategyNames,
  mistakeChoices,
  onBack,
  onColumns,
  onDone,
}: {
  read: ImportedRow[];
  /** Columns nothing was read from. */
  unused: string[];
  journal: JournalIndex;
  accountBalance: number | null;
  fields: ImportFields;
  strategyNames: string[];
  mistakeChoices: string[];
  onBack: () => void;
  onColumns: () => void;
  onDone: (outcome: ImportOutcome) => void;
}) {
  const [rows, setRows] = useState<Row[]>(() => toRows(read, journal));
  const [shown, setShown] = useState(PAGE);
  const [setupForAll, setSetupForAll] = useState("");
  const [sharesForAll, setSharesForAll] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const saveBusy = useRef(false);
  const total = useRef<ImportOutcome>({ imported: 0, skipped: 0, errors: [] });
  // One key for one set of rows: a retry after a lost answer replays it
  // instead of saving twice. Any change makes it a different request.
  const saveKey = useRef(newIdempotencyKey());
  const listId = useId();

  useEffect(() => {
    const onLeave = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onLeave);
    return () => window.removeEventListener("beforeunload", onLeave);
  }, []);

  // Both ways back read the file again, so fixes made here would be gone.
  const edited = useRef(false);
  const leave = (go: () => void) => {
    if (!edited.current || window.confirm("Lose the changes you made to these trades?")) go();
  };

  const change = (update: (rows: Row[]) => Row[]) => {
    saveKey.current = newIdempotencyKey();
    edited.current = true;
    setRows(update);
  };
  const patch = (key: string, edit: ReviewChange) =>
    change((prev) => prev.map((r) => (r.key === key ? { ...r, ...(typeof edit === "function" ? edit(r) : edit) } : r)));
  const setWhere = (blank: (r: Row) => boolean, field: string, value: string) =>
    change((prev) => prev.map((r) => (blank(r) ? { ...r, values: { ...r.values, [field]: value } } : r)));

  const checked = useMemo(() => {
    const repeats = repeatedRows(rows);
    return new Map(
      rows.map((r) => [
        r.key,
        { duplicate: isInJournal(comparable(r), journal), problems: rowProblems(r), notes: rowNotes(r), repeated: repeats.has(r.key) },
      ]),
    );
  }, [rows, journal]);

  const fresh = rows.filter((r) => !checked.get(r.key)!.duplicate);
  const duplicates = rows.length - fresh.length;
  const blocked = fresh.filter((r) => checked.get(r.key)!.problems.length > 0).length;
  const counting = fresh.filter((r) => countsTowardReport(r.values)).length;
  const sideless = (r: Row) => !r.values.direction && !checked.get(r.key)!.duplicate;
  const sizeless = (r: Row) => !r.values.shares && !checked.get(r.key)!.duplicate;
  const noSide = rows.filter(sideless).length;
  const noSize = rows.filter(sizeless).length;

  async function save() {
    if (saveBusy.current) return;
    saveBusy.current = true;
    setSaving(true);
    setError(null);
    try {
      let left = fresh;
      while (left.length > 0) {
        const chunk = left.slice(0, CHUNK);
        const sent = chunk.map((r) => toImportRow(r, accountBalance, fields));
        const mapping = Object.fromEntries(sent.flatMap((r) => Object.keys(r)).map((k) => [k, k]));
        const res = await fetch("/api/trades/import", {
          method: "POST",
          headers: { "Content-Type": "application/json", "Idempotency-Key": saveKey.current },
          body: JSON.stringify({ rows: sent, mapping }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          imported?: number;
          skipped?: number;
          errors?: { row: number; message: string }[];
          error?: string;
        };
        if (!res.ok || typeof data.imported !== "number") {
          const before = total.current.imported;
          setError(`${data.error ?? "Couldn't save these trades. Try again."}${before > 0 ? ` ${countOf(before, "trade")} before these did save.` : ""}`);
          return;
        }
        total.current = {
          imported: total.current.imported + data.imported,
          skipped: total.current.skipped + (data.skipped ?? 0),
          errors: [
            ...total.current.errors,
            ...(data.errors ?? []).map((e) => (e.row > 0 ? `${chunk[e.row - 1]?.values.ticker ?? `Row ${e.row}`}: ${e.message}` : e.message)),
          ],
        };
        const done = new Set(chunk.map((r) => r.key));
        left = left.slice(CHUNK);
        saveKey.current = newIdempotencyKey();
        if (left.length > 0) setRows((prev) => prev.filter((r) => !done.has(r.key)));
      }
      onDone({ ...total.current, skipped: total.current.skipped + duplicates });
    } catch {
      setError("Couldn't save these trades. Check your connection and try again.");
    } finally {
      setSaving(false);
      saveBusy.current = false;
    }
  }

  return (
    <section aria-label="Check your trades" className="flex max-w-4xl flex-col">
      <p role="status" className="text-sm text-zinc-700 dark:text-zinc-300">
        {countOf(rows.length, "trade")} read.{" "}
        {fresh.length === 0
          ? "All of them are already in your journal, so there is nothing to add."
          : blocked > 0
            ? `${blocked} ${blocked === 1 ? "needs" : "need"} fixing first. Nothing is saved until you confirm.`
            : "Check them, then save. Nothing is saved until you confirm."}
        {duplicates > 0 && fresh.length > 0 && ` ${duplicates} already in your journal will be skipped.`}
      </p>
      {unused.length > 0 && (
        <p className="mt-1 text-sm text-zinc-500">
          Not used: {unused.slice(0, 6).join(", ")}
          {unused.length > 6 && ` and ${unused.length - 6} more`}.{" "}
          <button type="button" onClick={() => leave(onColumns)} disabled={saving} className="font-medium text-primary hover:underline">
            Match columns
          </button>
        </p>
      )}

      {fresh.length > 0 && (
        <div className="mt-4 flex flex-wrap items-end gap-x-6 gap-y-3">
          <div>
            <label htmlFor={`${listId}-all`} className="mb-1 block text-xs font-medium text-zinc-500">
              Setup for all of them
            </label>
            <div className="flex gap-2">
              <input
                id={`${listId}-all`}
                list={`${listId}-setups`}
                maxLength={80}
                value={setupForAll}
                onChange={(e) => setSetupForAll(e.target.value)}
                placeholder="e.g. Breakout"
                className={`${inputClass} !w-44`}
              />
              <button
                type="button"
                disabled={!setupForAll.trim() || saving}
                onClick={() => change((prev) => prev.map((r) => ({ ...r, setup: setupForAll.trim() })))}
                className={BUTTON}
              >
                Apply
              </button>
            </div>
          </div>
          {noSize > 0 && (
            <div>
              <label htmlFor={`${listId}-shares`} className="mb-1 block text-xs font-medium text-zinc-500">
                Shares for the {noSize} without a size
              </label>
              <div className="flex gap-2">
                <input
                  id={`${listId}-shares`}
                  type="number"
                  min="0"
                  step="any"
                  value={sharesForAll}
                  onChange={(e) => setSharesForAll(e.target.value)}
                  className={`${inputClass} !w-28`}
                />
                <button
                  type="button"
                  disabled={!(Number(sharesForAll) > 0) || saving}
                  onClick={() => setWhere(sizeless, "shares", sharesForAll)}
                  className={BUTTON}
                >
                  Fill in
                </button>
              </div>
            </div>
          )}
          {noSide > 0 && (
            <button type="button" disabled={saving} onClick={() => setWhere(sideless, "direction", "long")} className={BUTTON}>
              {`Mark the ${noSide} without a side as long`}
            </button>
          )}
        </div>
      )}
      <datalist id={`${listId}-setups`}>
        {strategyNames.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>

      <ol className="mt-4 border-t border-zinc-200 dark:border-subtle">
        {rows.slice(0, shown).map((row) => {
          const { duplicate, problems, notes, repeated } = checked.get(row.key)!;
          return (
            <TradeReviewRow
              key={row.key}
              row={row}
              name={row.values.ticker || `Row ${Number(row.key) + 1}`}
              fields={FIELDS}
              status={duplicate && "Already in your journal, will be skipped"}
              summary={summaryOf(row) || "Nothing read"}
              startOpen={row.startOpen}
              problems={duplicate ? [] : problems}
              flags={duplicate ? [] : [repeated && "This looks the same as another one in this list.", ...notes].filter((f): f is string => Boolean(f))}
              locked={saving}
              canRemove={!saving}
              setupListId={`${listId}-setups`}
              mistakeChoices={mistakeChoices}
              onChange={(edit) => patch(row.key, edit)}
              onRemove={() => {
                if (rows.length === 1) onBack();
                else change((prev) => prev.filter((r) => r.key !== row.key));
              }}
            />
          );
        })}
      </ol>
      {rows.length > shown && (
        <button type="button" onClick={() => setShown((n) => n + PAGE)} className={`${BUTTON} mt-4 self-start`}>
          {`Show ${Math.min(PAGE, rows.length - shown)} more of ${rows.length}`}
        </button>
      )}

      <FormError className="mt-3">{error}</FormError>
      <div className="sticky bottom-0 z-10 mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 bg-background py-3 dark:border-subtle max-sm:bottom-[var(--tabbar-h,0px)]">
        <button
          type="button"
          onClick={() => leave(onBack)}
          disabled={saving}
          className="text-sm text-zinc-500 hover:text-zinc-900 disabled:opacity-50 dark:hover:text-zinc-100"
        >
          Start over
        </button>
        <div className="flex items-center gap-3">
          {fresh.length > 0 && (
            <p className="text-right text-xs text-zinc-500">
              {blocked > 0
                ? `${countOf(blocked, "trade")} still ${blocked === 1 ? "needs" : "need"} your input`
                : `${counting} of ${fresh.length} count toward your report`}
            </p>
          )}
          <button
            type="button"
            onClick={() => void save()}
            disabled={saving || blocked > 0 || fresh.length === 0}
            className="rounded-lg bg-primary px-5 py-2 text-sm font-medium text-white hover:brightness-110 disabled:opacity-50 dark:text-zinc-950"
          >
            {saving ? "Saving…" : fresh.length === 0 ? "Nothing to add" : `Save ${countOf(fresh.length, "trade")}`}
          </button>
        </div>
      </div>
    </section>
  );
}
