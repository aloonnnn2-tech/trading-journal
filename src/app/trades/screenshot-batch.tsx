"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { FormError } from "@/components/form-error";
import { failureMessage } from "@/lib/api/failure-message";
import type { FieldDefinition } from "@/lib/fields/types";
import { countOf } from "@/lib/format/count";
import { newIdempotencyKey } from "@/lib/http/idempotency-key";
import type { ParseResult } from "@/lib/ocr/types";
import { useAnalytics } from "@/lib/tracking/useAnalytics";
import {
  blockedReason,
  countsTowardReport,
  looksLikeAList,
  MAX_BATCH,
  missingForReport,
  repeatedRows,
  retryAfterMs,
} from "@/lib/trades/backfill";
import { buildCore, detectedValues, missingRequired, type FormValues } from "@/lib/trades/screenshot-form";
import { inputClass } from "./screenshot-field";
import { TradeReviewRow, type ReviewChange } from "./trade-review-row";

// Several screenshots, one list: each is read in turn, checked in a row, and
// all are saved with one button. A row that fails to save stays in the list
// to try again; the ones that saved don't run twice.

/** The seeded Mistakes field (0034). */
const MISTAKES_KEY = "trade_mistakes";
/** A longer wait than this is the day's limit, not the minute's. */
const LONGEST_WAIT_MS = 90_000;

type RowState = "queued" | "reading" | "ready" | "saving" | "saved" | "failed";

interface Row {
  key: string;
  file: File;
  previewUrl: string;
  state: RowState;
  result: ParseResult | null;
  values: FormValues;
  setup: string;
  rulesFollowed: boolean | null;
  mistakes: string[];
  note: string | null;
  error: string | null;
  /** Set once the trade exists, so a retry doesn't make a second one. */
  tradeId: string | null;
  idempotencyKey: string;
}

interface Strategy {
  id: string;
  name: string;
}

const STATE_LABEL: Partial<Record<RowState, string>> = {
  queued: "Waiting",
  reading: "Reading…",
  saving: "Saving…",
  saved: "Saved",
};

function newRow(file: File): Row {
  return {
    key: newIdempotencyKey(),
    file,
    previewUrl: URL.createObjectURL(file),
    state: "queued",
    result: null,
    values: {},
    setup: "",
    rulesFollowed: null,
    mistakes: [],
    note: null,
    error: null,
    tradeId: null,
    idempotencyKey: newIdempotencyKey(),
  };
}

function secondsSince(start: number): number {
  return Math.max(0, Math.min(86_400, Math.round((Date.now() - start) / 1000)));
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function ScreenshotBatch({
  files,
  accountBalance,
  onBusyChange,
  onBack,
  onDone,
}: {
  /** Checked images (type and size). More can be added from the list. */
  files: File[];
  accountBalance: number | null;
  /** True while saving: the dialog must not close. */
  onBusyChange: (busy: boolean) => void;
  onBack: () => void;
  onDone: (created: number) => void;
}) {
  const { track } = useAnalytics();
  const [rows, setRows] = useState<Row[]>(() => files.slice(0, MAX_BATCH).map(newRow));
  const [strategies, setStrategies] = useState<Strategy[]>([]);
  const [mistakeChoices, setMistakeChoices] = useState<string[]>([]);
  const [setupForAll, setSetupForAll] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [waiting, setWaiting] = useState(false);
  const saveBusy = useRef(false);
  const startedAt = useRef(0);
  const listId = useId();

  const patch = (key: string, change: Partial<Row> | ((row: Row) => Partial<Row>)) =>
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...(typeof change === "function" ? change(r) : change) } : r)));

  useEffect(() => {
    startedAt.current = Date.now();
    let live = true;
    const load = <T,>(url: string, use: (data: T) => void) =>
      fetch(url)
        .then((r) => (r.ok ? (r.json() as Promise<T>) : null))
        .then((data) => {
          if (live && data) use(data);
        })
        .catch(() => {});
    void load<Strategy[]>("/api/strategies", setStrategies);
    void load<FieldDefinition[]>("/api/field-definitions?entityType=trade", (fields) =>
      setMistakeChoices(fields.find((f) => f.key === MISTAKES_KEY)?.options.choices ?? []),
    );
    return () => {
      live = false;
    };
  }, []);

  // The pictures' object URLs, freed when the list goes away.
  const rowsRef = useRef(rows);
  useEffect(() => {
    rowsRef.current = rows;
  }, [rows]);
  const freeing = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    // Strict Mode unmounts and mounts again at once: freeing waits a moment,
    // so that doesn't blank the pictures.
    if (freeing.current) clearTimeout(freeing.current);
    return () => {
      freeing.current = setTimeout(() => rowsRef.current.forEach((r) => URL.revokeObjectURL(r.previewUrl)), 1000);
    };
  }, []);

  // Unsaved rows are work: a refresh or a closed tab asks first.
  useEffect(() => {
    const onLeave = (e: BeforeUnloadEvent) => {
      if (rowsRef.current.some((r) => r.state !== "saved")) e.preventDefault();
    };
    window.addEventListener("beforeunload", onLeave);
    return () => window.removeEventListener("beforeunload", onLeave);
  }, []);

  // ---- Reading, one at a time (the reader works that way on the server) ----
  const next = rows.find((r) => r.state === "reading") ?? rows.find((r) => r.state === "queued");
  const nextKey = next?.key;
  useEffect(() => {
    if (!nextKey) return;
    const row = rowsRef.current.find((r) => r.key === nextKey);
    if (!row) return;
    let live = true;
    const apply = (change: Partial<Row>) => {
      if (live) patch(nextKey, change);
    };
    (async () => {
      await Promise.resolve();
      if (!live) return;
      apply({ state: "reading" });
      const unread = (note: string) => apply({ state: "ready", note });
      try {
        // One pass per try: a busy minute is waited out, then tried again.
        for (let tries = 0; live && tries < 4; tries++) {
          const body = new FormData();
          body.append("file", row.file);
          const res = await fetch("/api/ocr/parse", { method: "POST", body });
          if (res.status === 429) {
            const wait = retryAfterMs(res.headers.get("Retry-After")) ?? 15_000;
            if (wait > LONGEST_WAIT_MS) {
              return unread(await failureMessage(res, "The reader has reached today's limit. Fill this one in yourself."));
            }
            if (live) setWaiting(true);
            await sleep(wait + 500);
            if (live) setWaiting(false);
            continue;
          }
          const parsed = (await res.json()) as ParseResult;
          if (!res.ok || !parsed.core) throw new Error("OCR request failed");
          const result: ParseResult = { ...parsed, extra: parsed.extra ?? [], warnings: parsed.warnings ?? [] };
          return apply({
            state: "ready",
            result,
            values: detectedValues(result),
            note: Object.keys(result.core).length === 0 ? "Couldn't read this one. Fill it in from the picture, or remove it." : null,
          });
        }
        unread("The reader is busy. Fill this one in from the picture, or remove it.");
      } catch {
        unread("Couldn't read this one. Fill it in from the picture, or remove it.");
      }
    })();
    return () => {
      live = false;
    };
  }, [nextKey]);

  const read = rows.filter((r) => r.state !== "queued" && r.state !== "reading").length;
  const reading = read < rows.length;
  const repeats = useMemo(() => repeatedRows(rows), [rows]);
  const unsaved = rows.filter((r) => r.state !== "saved");
  const incomplete = unsaved.filter((r) => missingRequired(r.values).length > 0 || blockedReason(r.values));
  const blankStatus = rows.filter((r) => r.state === "ready" && !r.values.status).length;
  const counting = rows.filter((r) => countsTowardReport(r.values)).length;

  function remove(row: Row) {
    URL.revokeObjectURL(row.previewUrl);
    const left = rows.filter((r) => r.key !== row.key);
    setRows(left);
    if (left.length === 0) onBack();
  }

  // ---- Saving ----------------------------------------------------------------
  /** The setup's id, made on the spot when it is a new name. */
  async function strategyId(name: string, known: Strategy[]): Promise<string> {
    const found = known.find((s) => s.name.trim().toLowerCase() === name.toLowerCase());
    if (found) return found.id;
    const res = await fetch("/api/strategies", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    if (!res.ok) throw new Error(await failureMessage(res, `Couldn't create the setup "${name}".`));
    const made = (await res.json()) as Strategy;
    known.push(made);
    return made.id;
  }

  async function saveRow(row: Row, known: Strategy[]): Promise<void> {
    let tradeId = row.tradeId;
    if (!tradeId) {
      const core = buildCore(row.values, accountBalance, row.result?.core.order_type?.raw);
      if (row.rulesFollowed !== null) core.rules_followed = row.rulesFollowed;
      const customFields = row.rulesFollowed === false && row.mistakes.length > 0 ? { [MISTAKES_KEY]: row.mistakes } : undefined;
      const res = await fetch("/api/trades", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": row.idempotencyKey },
        body: JSON.stringify({ core, customFields }),
      });
      if (!res.ok) throw new Error(await failureMessage(res, "Couldn't save this trade. Try again."));
      tradeId = ((await res.json()) as { id: string }).id;
      patch(row.key, { tradeId });

      // The picture is extra: a trade without it is still the trade.
      const image = new FormData();
      image.append("file", row.file);
      await fetch(`/api/trades/${tradeId}/images`, { method: "POST", body: image }).catch(() => {});
    }
    const setup = row.setup.trim();
    if (setup) {
      const id = await strategyId(setup, known);
      const res = await fetch(`/api/trades/${tradeId}/strategies`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ strategyIds: [id] }),
      });
      if (!res.ok) throw new Error("The trade is saved, but its setup isn't. Try again.");
    }
  }

  async function saveAll() {
    if (saveBusy.current) return;
    saveBusy.current = true;
    setSaving(true);
    onBusyChange(true);
    setError(null);
    const known = [...strategies];
    let failed = 0;
    for (const row of unsaved) {
      patch(row.key, { state: "saving", error: null });
      try {
        await saveRow(row, known);
        patch(row.key, { state: "saved" });
      } catch (err) {
        failed += 1;
        patch(row.key, {
          state: "failed",
          error: err instanceof Error && err.name === "Error" ? err.message : "Couldn't save this trade. Check your connection and try again.",
        });
      }
    }
    setStrategies(known);
    setSaving(false);
    saveBusy.current = false;
    onBusyChange(false);
    if (failed > 0) {
      setError(`${countOf(failed, "trade")} didn't save. The rest are in your journal. Fix or remove what's left, then save again.`);
      return;
    }
    void track("backfill_finished", { trades: rows.length, closed: counting, seconds: secondsSince(startedAt.current) });
    onDone(rows.length);
  }

  return (
    <div className="flex flex-col">
      <p role="status" className="text-sm text-zinc-600 dark:text-zinc-300">
        {waiting
          ? `Read ${read} of ${rows.length}. The reader needs a short break, then it carries on.`
          : reading
            ? `Reading ${read + 1} of ${rows.length}. You can start checking the ones that are done.`
            : `${countOf(rows.length, "screenshot")} read. Check each trade, then save them together.`}
      </p>
      <div className="mt-2 h-1 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800" aria-hidden="true">
        <div className="h-full bg-primary transition-[width] duration-300" style={{ width: `${(read / rows.length) * 100}%` }} />
      </div>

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
              onClick={() => setRows((prev) => prev.map((r) => (r.state === "saved" ? r : { ...r, setup: setupForAll.trim() })))}
              className="rounded-lg border border-zinc-300 px-3 py-1.5 text-sm text-zinc-700 hover:border-zinc-500 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-200"
            >
              Apply
            </button>
          </div>
        </div>
        {blankStatus > 0 && (
          <button
            type="button"
            onClick={() =>
              setRows((prev) =>
                prev.map((r) => (r.state === "ready" && !r.values.status ? { ...r, values: { ...r.values, status: "closed" } } : r)),
              )
            }
            className="rounded-lg border border-zinc-300 px-3 py-1.5 text-sm text-zinc-700 hover:border-zinc-500 dark:border-zinc-700 dark:text-zinc-200"
          >
            {`Mark the ${blankStatus} without a status as closed`}
          </button>
        )}
      </div>
      <datalist id={`${listId}-setups`}>
        {strategies.map((s) => (
          <option key={s.id} value={s.name} />
        ))}
      </datalist>

      <ol className="mt-4 border-t border-zinc-200 dark:border-subtle">
        {rows.map((row, i) => (
          <BatchRow
            key={row.key}
            row={row}
            number={i + 1}
            repeated={repeats.has(row.key)}
            setupListId={`${listId}-setups`}
            mistakeChoices={mistakeChoices}
            locked={saving || row.state === "saved" || row.tradeId !== null}
            onChange={(change) => patch(row.key, change)}
            onRemove={() => remove(row)}
            canRemove={!saving && row.state !== "saved"}
          />
        ))}
      </ol>

      <p className="mt-3 text-xs text-zinc-500">
        Values read next to their own label are filled in. Anything not read is left blank for you. Nothing is guessed.
      </p>
      <FormError size="xs" className="mt-2">
        {error}
      </FormError>

      {/* Pinned, so saving is in reach without scrolling past every row. */}
      <div className="sticky -bottom-6 -mx-6 mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 bg-white px-6 pb-6 pt-3 dark:border-subtle dark:bg-card">
        <button
          type="button"
          onClick={onBack}
          disabled={saving}
          className="text-sm text-zinc-500 hover:text-zinc-900 disabled:opacity-50 dark:hover:text-zinc-100"
        >
          Start over
        </button>
        <div className="flex items-center gap-3">
          <p className="text-right text-xs text-zinc-500">
            {incomplete.length > 0 && !reading
              ? `${countOf(incomplete.length, "trade")} still ${incomplete.length === 1 ? "needs" : "need"} your input`
              : `${counting} of ${rows.length} count toward your report`}
          </p>
          <button
            type="button"
            onClick={() => void saveAll()}
            disabled={saving || reading || incomplete.length > 0 || unsaved.length === 0}
            className="rounded-lg bg-primary px-5 py-2 text-sm font-medium text-white hover:brightness-110 disabled:opacity-50 dark:text-zinc-950"
          >
            {saving ? "Saving…" : `Save ${countOf(unsaved.length, "trade")}`}
          </button>
        </div>
      </div>
    </div>
  );
}

function BatchRow({
  row,
  number,
  repeated,
  ...rest
}: {
  row: Row;
  number: number;
  repeated: boolean;
  setupListId: string;
  mistakeChoices: string[];
  locked: boolean;
  canRemove: boolean;
  onChange: (change: ReviewChange) => void;
  onRemove: () => void;
}) {
  const pending = row.state === "queued" || row.state === "reading";
  const flags =
    pending || row.state === "saved"
      ? []
      : [
          row.note,
          looksLikeAList(row.result) &&
            "This looks like a list of trades. The reader takes one trade per screenshot, so add the others with a screenshot each.",
          blockedReason(row.values),
          repeated && "This looks the same as another one in this list.",
          (row.result?.duplicates?.length ?? 0) > 0 && "This looks like a trade already in your journal.",
          missingForReport(row.values),
          ...(row.result?.warnings ?? []),
        ].filter((f): f is string => Boolean(f));

  return (
    <TradeReviewRow
      {...rest}
      row={row}
      name={row.values.ticker || `Screenshot ${number}`}
      result={row.result}
      previewUrl={row.previewUrl}
      status={STATE_LABEL[row.state]}
      flags={flags}
      error={row.error}
      editable={!pending && row.state !== "saved"}
    />
  );
}
