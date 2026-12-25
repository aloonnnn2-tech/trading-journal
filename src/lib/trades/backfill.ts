import type { ParseResult } from "@/lib/ocr/types";
import type { FormValues } from "./screenshot-form";

// The rules behind importing several screenshots at once: what to flag on a
// row before it is saved. Flags inform; only blockedReason stops a save.

/** How many screenshots one import takes. Matches the reader's per-minute limit. */
export const MAX_BATCH = 20;

/** Closed trades the first pattern report needs. */
export const REPORT_TRADES = 10;

/**
 * Whether a row, once saved, counts toward the pattern report: the same
 * trades every statistic in the app counts, closed ones with an exit date.
 */
export function countsTowardReport(values: FormValues): boolean {
  return values.status === "closed" && Boolean(values.exit_date);
}

/** What a closed row is still missing, in words; null when nothing. */
export function missingForReport(values: FormValues): string | null {
  if (values.status !== "closed") return null;
  const missing = [
    !values.entry_price && "entry price",
    !values.exit_price && "exit price",
    !values.exit_date && "exit date",
    !values.shares && "number of shares",
  ].filter((v): v is string => Boolean(v));
  if (missing.length === 0) return null;
  const list = missing.length === 1 ? missing[0] : `${missing.slice(0, -1).join(", ")} and ${missing.at(-1)}`;
  return values.exit_date
    ? `Without the ${list} this trade has no profit or loss.`
    : `Add the ${list}. Without an exit date this trade won't count toward your report yet.`;
}

/** Something that makes the row wrong rather than incomplete. */
export function blockedReason(values: FormValues): string | null {
  if (values.entry_date && values.exit_date && values.exit_date < values.entry_date) {
    return "The exit date is before the entry date.";
  }
  return null;
}

/**
 * The reader takes one trade from a picture. A table of trades or a list of
 * positions holds more, and the rest must not go missing silently.
 */
export function looksLikeAList(result: Pick<ParseResult, "screenshotType"> | null): boolean {
  return result?.screenshotType === "history" || result?.screenshotType === "portfolio";
}

/**
 * Keys of rows that repeat an earlier row: the same ticker with the same
 * prices, size and exit date. A ticker alone is not a repeat -- people trade
 * one stock many times.
 */
export function repeatedRows(rows: { key: string; values: FormValues }[]): Set<string> {
  const seen = new Set<string>();
  const repeats = new Set<string>();
  for (const { key, values } of rows) {
    const ticker = values.ticker?.trim().toUpperCase();
    if (!ticker || (!values.entry_price && !values.shares)) continue;
    const id = [ticker, values.entry_price ?? "", values.exit_price ?? "", values.shares ?? "", values.exit_date ?? ""].join("|");
    if (seen.has(id)) repeats.add(key);
    else seen.add(id);
  }
  return repeats;
}

/** A Retry-After header in milliseconds, or null when it is missing or odd. */
export function retryAfterMs(header: string | null): number | null {
  const seconds = Number(header);
  return header !== null && Number.isFinite(seconds) && seconds >= 0 ? seconds * 1000 : null;
}
