import type { ParseResult } from "@/lib/ocr/types";
import { pricedInUsd } from "./lots";
import { sizedInLots, type FormValues } from "./screenshot-form";

// The rules behind importing several screenshots at once: what to flag on a
// row before it is saved. Flags inform; only blockedReason stops a save.

/** How many screenshots one import takes. Matches the reader's per-minute limit. */
export const MAX_BATCH = 20;

/** Closed trades the first pattern report needs. */
export const REPORT_TRADES = 10;

/**
 * Whether a row, once saved, counts toward the pattern report: the same
 * trades every statistic in the app counts, closed ones with an exit date and
 * a profit or loss.
 */
export function countsTowardReport(values: FormValues): boolean {
  return values.status === "closed" && missingForReport(values) === null;
}

/** Why a closed row won't count yet, in words; null when it will. */
export function missingForReport(values: FormValues): string | null {
  if (values.status !== "closed") return null;
  const missing = [
    !values.entry_price && "entry price",
    !values.exit_price && "exit price",
    !values.exit_date && "exit date",
    !values.shares && (sizedInLots(values) ? "lots" : "number of shares"),
  ].filter((v): v is string => Boolean(v));
  if (missing.length > 0) {
    const list = missing.length === 1 ? missing[0] : `${missing.slice(0, -1).join(", ")} and ${missing.at(-1)}`;
    return `Add the ${list}, or this trade won't count toward your report.`;
  }
  // No exchange rate to turn it into dollars, so it has no P/L (./lots.ts).
  return pricedInUsd(values.ticker) || values.ticker.toUpperCase().startsWith("USD")
    ? null
    : "This pair isn't priced in dollars, so it has no profit or loss and won't count toward your report.";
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
