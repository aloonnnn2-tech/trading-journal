"use client";

import Papa from "papaparse";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { FormError } from "@/components/form-error";
import { choiceClass, MAIN_BUTTON } from "@/components/ui/choice";
import { failureMessage } from "@/lib/api/failure-message";
import type { FieldDefinition } from "@/lib/fields/types";
import { countOf } from "@/lib/format/count";
import { newIdempotencyKey } from "@/lib/http/idempotency-key";
import { MAX_UPLOAD_BYTES } from "@/lib/http/upload-limits";
import { signalTradesImported } from "@/lib/tour/signals";
import type { ImportTarget } from "@/lib/trades/import";
import { guessMapping, missingColumns, toTable, unusedColumns, type ImportTable } from "@/lib/trades/import-columns";
import type { JournalIndex } from "@/lib/trades/import-duplicates";
import { readRow, type ImportedRow } from "@/lib/trades/import-rows";
import { detectDateOrder, type DateOrder } from "@/lib/trades/import-values";
import { TOGGLEABLE_CORE_FIELDS } from "@/lib/trades/types";
import { ImportReview, type ImportOutcome } from "./import-review";

// Pick a file or paste rows, match any column that wasn't recognised, check
// the trades (import-review.tsx), save. The columns step only appears when
// something in it needs an answer.

const FIELD_OPTIONS: { key: string; label: string }[] = [
  { key: "ticker", label: "Symbol" },
  { key: "mode", label: "Mode (trade / investment)" },
  { key: "status", label: "Status" },
  { key: "result", label: "Result" },
  ...TOGGLEABLE_CORE_FIELDS.map((f) => (f.key === "direction" ? { ...f, label: "Side (long or short)" } : f)),
  { key: "lots", label: "Lots" },
  { key: "setup", label: "Setup" },
  { key: "rules_followed", label: "Followed your rules? (yes / no)" },
];

const inputClass =
  "w-full border px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 outline-none field rounded-md";

// The only cap on CSV, JSON and pasted text: they are read entirely in the
// browser, and a multi-hundred-MB file would hang the tab without a word.
const MAX_IMPORT_BYTES = MAX_UPLOAD_BYTES;
/** The import route's own ceiling. */
const MAX_ROWS = 20_000;

/** The seeded fields (0002, 0034) notes and mistakes go to. */
const NOTES_KEYS = ["notes_additional", "notes_why_entered"];
const MISTAKES_KEY = "trade_mistakes";

function tooBig(bytes: number): string {
  const mb = (n: number) => `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `That is ${mb(bytes)}. The limit is ${mb(MAX_IMPORT_BYTES)}: split it and import one part at a time.`;
}

/** Excel's "Unicode Text" and MetaTrader write UTF-16, which file.text() garbles. */
async function textOf(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? "utf-16le" : bytes[0] === 0xfe && bytes[1] === 0xff ? "utf-16be" : "utf-8";
  return new TextDecoder(encoding).decode(bytes);
}

type Step = "input" | "columns" | "review" | "done";

export function ImportWizard({
  tradeFieldDefinitions,
  investmentFieldDefinitions,
  journal,
  accountBalance,
  strategyNames,
  progress,
}: {
  tradeFieldDefinitions: FieldDefinition[];
  investmentFieldDefinitions: FieldDefinition[];
  /** What is already saved, for spotting repeats. */
  journal: JournalIndex;
  accountBalance: number | null;
  strategyNames: string[];
  /** The bar toward the pattern report, shown once trades are saved. */
  progress: ReactNode;
}) {
  const router = useRouter();
  const id = useId();
  const [step, setStep] = useState<Step>("input");
  const [table, setTable] = useState<ImportTable>({ headers: [], rows: [] });
  const [mapping, setMapping] = useState<Record<string, ImportTarget>>({});
  const [chosenOrder, setChosenOrder] = useState<DateOrder | null>(null);
  const [read, setRead] = useState<ImportedRow[]>([]);
  const [pasted, setPasted] = useState("");
  const [jsonRows, setJsonRows] = useState<Record<string, unknown>[] | null>(null);
  const [fileName, setFileName] = useState("");
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [outcome, setOutcome] = useState<ImportOutcome | null>(null);
  const [error, setError] = useState<string | null>(null);
  const jsonKey = useRef(newIdempotencyKey());
  const jsonBusy = useRef(false);

  const notesField = NOTES_KEYS.map((key) => tradeFieldDefinitions.find((f) => f.key === key)).find(Boolean);
  const mistakesField = tradeFieldDefinitions.find((f) => f.key === MISTAKES_KEY);
  const order = detectDateOrder(
    table.headers
      .filter((h) => mapping[h] === "entry_date" || mapping[h] === "exit_date")
      .flatMap((h) => table.rows.map((r) => r[h] ?? "")),
  );
  const missing = missingColumns(mapping);

  function startOver() {
    setStep("input");
    setTable({ headers: [], rows: [] });
    setMapping({});
    setChosenOrder(null);
    setRead([]);
    setJsonRows(null);
    setOutcome(null);
    setError(null);
  }

  function openReview(t: ImportTable, m: Record<string, ImportTarget>, o: DateOrder | null) {
    setRead(t.rows.map((r) => readRow(r, m, o)));
    setStep("review");
  }

  function openTable(cells: string[][]) {
    const next = toTable(cells);
    if (next.rows.length === 0) {
      setError("There are no trades to read there. It needs one row for each trade.");
      return;
    }
    if (next.rows.length > MAX_ROWS) {
      setError(`That is ${next.rows.length.toLocaleString("en-US")} rows. Import at most ${MAX_ROWS.toLocaleString("en-US")} at a time.`);
      return;
    }
    const guessed = guessMapping(next.headers, [...tradeFieldDefinitions, ...investmentFieldDefinitions]);
    // No field to keep notes in: say the column goes unused.
    if (!notesField) for (const h of next.headers) if (guessed[h] === "notes") guessed[h] = "ignore";
    setTable(next);
    setMapping(guessed);
    const dates = next.headers
      .filter((h) => guessed[h] === "entry_date" || guessed[h] === "exit_date")
      .flatMap((h) => next.rows.map((r) => r[h] ?? ""));
    const found = detectDateOrder(dates);
    if (missingColumns(guessed).length === 0 && found !== "ask") openReview(next, guessed, found);
    else setStep("columns");
  }

  function readText(raw: string) {
    // Blank lines only: a tab in front is an empty first cell, and losing it
    // would put every name over the wrong column.
    const text = raw.replace(/^(?:[^\S\t]*[\r\n])+/, "").trimEnd();
    // Tabs mean a spreadsheet copy, whatever commas its cells hold.
    const delimiter = text.split(/[\r\n]/, 1)[0].includes("\t") ? "\t" : undefined;
    openTable(Papa.parse<string[]>(text, { header: false, skipEmptyLines: true, delimiter }).data);
  }

  async function handleFile(file: File) {
    startOver();
    setFileName(file.name);
    if (file.size > MAX_IMPORT_BYTES) {
      setError(tooBig(file.size));
      return;
    }
    setParsing(true);
    const extension = file.name.split(".").pop()?.toLowerCase();
    try {
      if (extension === "csv" || extension === "tsv" || extension === "txt") {
        readText(await textOf(file));
      } else if (extension === "xlsx") {
        const formData = new FormData();
        formData.append("file", file);
        const res = await fetch("/api/trades/import/parse-xlsx", { method: "POST", body: formData });
        if (!res.ok) {
          setError(await failureMessage(res, "That Excel file couldn't be read. Check it opens correctly."));
          return;
        }
        const data = (await res.json()) as { cells: string[][]; truncated?: boolean };
        if (data.truncated) setError(`That file has more than ${MAX_ROWS.toLocaleString("en-US")} rows. Split it and import one part at a time.`);
        else openTable(data.cells);
      } else if (extension === "json") {
        const parsed: unknown = JSON.parse(await textOf(file));
        jsonKey.current = newIdempotencyKey();
        setJsonRows((Array.isArray(parsed) ? parsed : [parsed]) as Record<string, unknown>[]);
      } else {
        setError("Unsupported file type. Use .csv, .xlsx or .json.");
      }
    } catch (err) {
      // The parser's own words name its internals, not what to do about it.
      console.error("[import] failed to read file:", err);
      setError(
        extension === "json"
          ? "That JSON file couldn't be read. Check it's valid JSON exported from Trading Lenz."
          : "That file couldn't be read. Check it opens correctly, then try again.",
      );
    } finally {
      setParsing(false);
    }
  }

  function takeFile(input: HTMLInputElement) {
    const file = input.files?.[0];
    // So picking the same file again still counts as a change.
    input.value = "";
    if (file) void handleFile(file);
  }

  // A file picked before the page had started up fired its change at nobody:
  // its name showed and nothing happened. Taken here instead.
  const fileInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (fileInput.current?.files?.length) takeFile(fileInput.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on arrival
  }, []);

  function finish(result: ImportOutcome) {
    setOutcome(result);
    setStep("done");
    setPasted("");
    if (result.imported > 0) signalTradesImported();
    router.refresh();
  }

  // A journal exported from here goes straight back in: its rows are already
  // trades, with nothing to match or read.
  async function importJson() {
    if (jsonBusy.current || !jsonRows) return;
    jsonBusy.current = true;
    setImporting(true);
    setError(null);
    try {
      const res = await fetch("/api/trades/import-json", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": jsonKey.current },
        body: JSON.stringify({ rows: jsonRows }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        imported?: number;
        skipped?: number;
        errors?: { row: number; message: string }[];
        error?: string;
      };
      if (!res.ok || typeof data.imported !== "number") {
        setError(data.error ?? "Import failed. Nothing was saved.");
        return;
      }
      finish({
        imported: data.imported,
        skipped: data.skipped ?? 0,
        errors: (data.errors ?? []).map((e) => (e.row > 0 ? `Row ${e.row}: ${e.message}` : e.message)),
      });
    } catch {
      setError("Import failed. Check your connection and try again.");
    } finally {
      setImporting(false);
      jsonBusy.current = false;
    }
  }

  if (step === "review") {
    return (
      <ImportReview
        read={read}
        unused={unusedColumns(table, mapping)}
        journal={journal}
        accountBalance={accountBalance}
        fields={{ notesFieldId: notesField?.id ?? null, mistakesFieldId: mistakesField?.id ?? null }}
        strategyNames={strategyNames}
        mistakeChoices={mistakesField?.options.choices ?? []}
        onBack={startOver}
        onColumns={() => setStep("columns")}
        onDone={finish}
      />
    );
  }

  if (step === "done" && outcome) {
    return (
      <section aria-label="Import finished" className="flex max-w-3xl flex-col gap-5">
        <p role="status" className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
          Added {countOf(outcome.imported, "trade")}.
          {outcome.skipped > 0 && ` Skipped ${outcome.skipped} already in your journal.`}
        </p>
        {outcome.errors.length > 0 && (
          <ul className="max-h-40 overflow-y-auto text-sm text-amber-700 dark:text-amber-400">
            {outcome.errors.map((e, i) => (
              <li key={i}>{e}</li>
            ))}
          </ul>
        )}
        {progress}
        <div className="flex flex-wrap gap-2">
          <Link href="/trades" className={`rounded-lg px-4 py-2 text-sm ${MAIN_BUTTON}`}>
            See your trades
          </Link>
          <button
            type="button"
            onClick={startOver}
            className="rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 hover:border-zinc-500 dark:border-zinc-700 dark:text-zinc-200"
          >
            Import more
          </button>
        </div>
      </section>
    );
  }

  if (step === "columns") {
    const effective = order === "ask" ? chosenOrder : order;
    const sample = (h: string) => table.rows.map((r) => r[h]).find((v) => v?.trim()) ?? "";
    return (
      <section aria-label="Match columns" className="flex max-w-3xl flex-col gap-5">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
            Match your columns ({countOf(table.rows.length, "row")})
          </h2>
          <p role="status" className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
            {missing.length > 0
              ? `Not found yet: ${missing.join(", ")}. Choose the column for each one, or fill it in by hand on the next step.`
              : "Every column a trade needs is matched."}
          </p>
        </div>
        <div className="flex flex-col gap-2">
          {table.headers.map((header, i) => (
            <div key={header} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-center gap-3">
              <label htmlFor={`${id}-c${i}`} className="min-w-0 text-sm text-zinc-800 dark:text-zinc-200">
                <span className="block truncate font-medium">{header}</span>
                <span className="block truncate text-xs text-zinc-500">{sample(header) || "Empty"}</span>
              </label>
              <select
                id={`${id}-c${i}`}
                value={mapping[header] ?? "ignore"}
                onChange={(e) => {
                  const target = e.target.value as ImportTarget;
                  // One column per field: choosing it here frees it elsewhere.
                  setMapping((prev) =>
                    Object.fromEntries(
                      table.headers.map((h) => [h, h === header ? target : target !== "ignore" && prev[h] === target ? "ignore" : (prev[h] ?? "ignore")]),
                    ),
                  );
                }}
                className={inputClass}
              >
                <option value="ignore">Don&apos;t use</option>
                <optgroup label="Trade fields">
                  {FIELD_OPTIONS.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      {opt.label}
                    </option>
                  ))}
                  {notesField && <option value="notes">Notes</option>}
                </optgroup>
                {tradeFieldDefinitions.length > 0 && (
                  <optgroup label="Your fields">
                    {tradeFieldDefinitions.map((field) => (
                      <option key={field.id} value={`custom:${field.id}`}>
                        {field.label}
                      </option>
                    ))}
                  </optgroup>
                )}
                {investmentFieldDefinitions.length > 0 && (
                  <optgroup label="Investment fields">
                    {investmentFieldDefinitions.map((field) => (
                      <option key={field.id} value={`custom:${field.id}`}>
                        {field.label}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
            </div>
          ))}
        </div>

        {order === "ask" && (
          <div role="group" aria-labelledby={`${id}-order`}>
            <p id={`${id}-order`} className="mb-2 text-sm font-medium text-zinc-900 dark:text-zinc-100">
              In your dates, what does 03/04/2026 mean?
            </p>
            <div className="flex gap-2">
              {(
                [
                  ["mdy", "March 4"],
                  ["dmy", "3 April"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={chosenOrder === value}
                  onClick={() => setChosenOrder(value)}
                  className={choiceClass(chosenOrder === value)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="flex items-center gap-4">
          <button
            type="button"
            disabled={!Object.values(mapping).includes("ticker") || (order === "ask" && !chosenOrder)}
            onClick={() => openReview(table, mapping, effective)}
            className={`rounded-lg px-4 py-2 text-sm disabled:opacity-50 ${MAIN_BUTTON}`}
          >
            Check the trades
          </button>
          <button type="button" onClick={startOver} className="text-sm text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100">
            Start over
          </button>
        </div>
      </section>
    );
  }

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <div>
        <label htmlFor={`${id}-paste`} className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
          Paste your trades
        </label>
        <p className="mt-0.5 text-sm text-zinc-500">
          Copy the rows from your spreadsheet or broker, with the column names on top. One row for each trade: symbol,
          side, entry date and price, exit date and price. Add the number of shares so it counts toward your report.
        </p>
        <textarea
          id={`${id}-paste`}
          value={pasted}
          onChange={(e) => setPasted(e.target.value)}
          rows={8}
          spellCheck={false}
          placeholder={"Symbol\tSide\tEntry Date\tEntry Price\tExit Date\tExit Price\tQuantity"}
          className={`${inputClass} mt-2 font-mono !text-[13px]`}
        />
        <button
          type="button"
          disabled={!pasted.trim()}
          onClick={() => {
            const text = pasted;
            startOver();
            setPasted(text);
            if (text.length > MAX_IMPORT_BYTES) setError(tooBig(text.length));
            else readText(text);
          }}
          className={`mt-2 rounded-lg px-4 py-2 text-sm disabled:opacity-50 ${MAIN_BUTTON}`}
        >
          Read these rows
        </button>
      </div>

      <div>
        <label htmlFor={`${id}-file`} className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
          Or upload a file
        </label>
        <p className="mt-0.5 text-sm text-zinc-500">
          CSV or Excel, or a JSON export from Trading Lenz.{" "}
          <a href="/example-trades.csv" download="trading-lenz-example.csv" className="font-medium text-primary hover:underline">
            Download an example CSV
          </a>
        </p>
        <input
          id={`${id}-file`}
          type="file"
          accept=".csv,.tsv,.txt,.xlsx,.json"
          ref={fileInput}
          onChange={(e) => takeFile(e.target)}
          className="mt-2 block text-sm text-zinc-700 file:mr-3 file:cursor-pointer file:rounded-lg file:border file:border-solid file:border-zinc-300 file:bg-transparent file:px-4 file:py-2 file:text-sm file:font-medium file:text-zinc-700 hover:file:border-zinc-500 dark:text-zinc-300 dark:file:border-zinc-700 dark:file:text-zinc-200"
        />
        {parsing && <p className="mt-2 text-sm text-zinc-500">Reading {fileName}…</p>}
      </div>
      <FormError>{error}</FormError>

      {jsonRows && (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-zinc-700 dark:text-zinc-300">
            Found {countOf(jsonRows.length, "trade")} in {fileName}.
          </p>
          <button
            type="button"
            onClick={() => void importJson()}
            disabled={importing}
            className={`w-fit rounded-lg px-4 py-2 text-sm disabled:opacity-50 ${MAIN_BUTTON}`}
          >
            {importing ? "Saving…" : `Save ${countOf(jsonRows.length, "trade")}`}
          </button>
        </div>
      )}
    </div>
  );
}
