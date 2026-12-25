import type { SupabaseClient } from "@supabase/supabase-js";
import { log } from "@/lib/observability/log";
import { isMissingColumnError } from "@/lib/settings/queries";
import { REPORT_TRADES } from "@/lib/trades/backfill";
import { getPatternReportSeenAt } from "./queries";

// How far an account is from its first pattern report. Counts exactly the
// trades the report itself counts, so the bar can never say ten while the
// report still says nine.

export interface ReportProgress {
  /** Closed trades that count, demo ones left out. */
  closed: number;
  /** Open trades of the user's own: they count once closed. */
  open: number;
  /** The journal also holds demo trades, which don't count. */
  hasDemo: boolean;
}

export type ProgressStage = "counting" | "ready";

/** What to show, or null for nothing: the report has been opened. */
export function progressStage(closed: number, seenAt: string | null | undefined): ProgressStage | null {
  if (seenAt) return null;
  if (closed < REPORT_TRADES) return "counting";
  // Undefined: 0084 isn't applied, so an opening can't be remembered, and a
  // link that never goes away is worse than none.
  return seenAt === undefined ? null : "ready";
}

/** "4 of 10 closed trades logged. 6 to go for your first pattern report." */
export function progressSentence(closed: number): string {
  return `${closed} of ${REPORT_TRADES} closed trades logged. ${REPORT_TRADES - closed} to go for your first pattern report.`;
}

/** What else is worth saying under the bar, or null. */
export function progressNote({ open, hasDemo }: Pick<ReportProgress, "open" | "hasDemo">): string | null {
  const parts = [
    open === 1 && "1 open trade will count once it closes.",
    open > 1 && `${open} open trades will count once they close.`,
    hasDemo && "Demo trades don't count.",
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" ") : null;
}

async function countTrades(
  supabase: SupabaseClient,
  which: "closed" | "open" | "demo",
  demoMarked: boolean,
): Promise<number> {
  if (which === "demo" && !demoMarked) return 0;
  let q = supabase.from("trades").select("id", { count: "exact", head: true });
  if (demoMarked) q = q.eq("is_demo", which === "demo");
  if (which !== "demo") q = q.eq("status", which).neq("mode", "investment");
  if (which === "closed") q = q.not("exit_date", "is", null);
  const { count, error, status } = await q;
  if (error) {
    // A HEAD request has no body, so a missing column arrives without its
    // code: any refused request with the filter is retried without it.
    if (demoMarked && (isMissingColumnError(error) || status === 400)) return countTrades(supabase, which, false);
    throw error;
  }
  return count ?? 0;
}

/** Null when there is nothing to show. Never throws: a bar isn't worth a page. */
export async function getReportProgress(
  supabase: SupabaseClient,
  userId: string,
): Promise<(ReportProgress & { stage: ProgressStage }) | null> {
  try {
    const seenAt = await getPatternReportSeenAt(supabase, userId);
    if (seenAt) return null;
    const [closed, open, demo] = await Promise.all([
      countTrades(supabase, "closed", true),
      countTrades(supabase, "open", true),
      countTrades(supabase, "demo", true),
    ]);
    const stage = progressStage(closed, seenAt);
    return stage && { stage, closed, open, hasDemo: demo > 0 };
  } catch (error) {
    log.warn("pattern_report.progress_failed", { error });
    return null;
  }
}
