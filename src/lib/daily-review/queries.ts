import type { SupabaseClient } from "@supabase/supabase-js";
import { log } from "@/lib/observability/log";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { isMissingTableError } from "@/lib/supabase/errors";

// After-close reviews (0084), through the caller's own RLS client.

export const MAX_NOTE = 300;

export interface DailyReviewState {
  done: boolean;
  /** The user already has a trade entered or closed on that day. */
  hasTrades: boolean;
}

/** Null when the review can't be offered: 0084 isn't applied, or the read failed. */
export async function getDailyReviewState(supabase: SupabaseClient, date: string): Promise<DailyReviewState | null> {
  // Trade dates are whole days, stored as midnight UTC.
  const start = `${date}T00:00:00Z`;
  const end = new Date(Date.parse(start) + 86_400_000).toISOString();
  const [review, trades] = await Promise.all([
    supabase.from("daily_reviews").select("id").eq("review_date", date).maybeSingle(),
    supabase
      .from("trades")
      .select("id")
      .or(`and(entry_date.gte.${start},entry_date.lt.${end}),and(exit_date.gte.${start},exit_date.lt.${end})`)
      .limit(1),
  ]);
  if (review.error) {
    if (!isMissingTableError(review.error)) log.warn("daily_review.read_failed", { error: review.error });
    return null;
  }
  return { done: review.data !== null, hasTrades: (trades.data?.length ?? 0) > 0 };
}

/** One review a day: answering again replaces the answer. Throws on failure. */
export async function saveDailyReview(
  supabase: SupabaseClient,
  userId: string,
  review: { date: string; traded: boolean; note: string | null },
): Promise<void> {
  const { error } = await supabase
    .from("daily_reviews")
    .upsert(
      { user_id: userId, review_date: review.date, traded: review.traded, note: review.note },
      { onConflict: "user_id,review_date" },
    );
  if (error) throw error;
}

/** The days reviewed in the last 400, for the streak. Empty before 0084. */
export async function listReviewedDays(supabase: SupabaseClient): Promise<Set<string>> {
  const since = new Date(Date.now() - 400 * 86_400_000).toISOString().slice(0, 10);
  try {
    const rows = await fetchAllRows<{ review_date: string }>((from, to) =>
      supabase
        .from("daily_reviews")
        .select("review_date")
        .gte("review_date", since)
        .order("review_date", { ascending: true })
        .range(from, to),
    );
    return new Set(rows.map((r) => r.review_date));
  } catch (error) {
    if (!isMissingTableError(error)) log.warn("daily_review.list_failed", { error });
    return new Set();
  }
}
