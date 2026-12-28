import "server-only";
import { revalidateTag, unstable_cache } from "next/cache";
import { createClient } from "@supabase/supabase-js";
import { log } from "@/lib/observability/log";
import type { FeaturedReview } from "./types";

// The homepage's reviews: only those Alon picked (4-5 stars, a quote, the
// writer's permission). Cached, because every homepage visit waited on this
// one query for a list that changes a few times a month.
//
// Everything that can change the list calls refreshFeaturedReviews(): the
// admin's pick, the writer's edit or delete, and account deletion. The writer
// can take their words back at any time, so that must show at once. The five
// minutes are only a backstop, for a change made straight in the database.

const TAG = "featured-reviews";
const BACKSTOP_SECONDS = 300;

const loadFeaturedReviews = unstable_cache(
  async (): Promise<FeaturedReview[]> => {
    // Signed out on purpose, and no cookies: one cached list serves everyone,
    // so nothing in it may depend on who asked.
    const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data, error } = await supabase.rpc("public_featured_reviews");
    // Thrown, not returned as []: a thrown error is not cached.
    if (error) throw error;
    if (!Array.isArray(data)) throw new Error("public_featured_reviews returned no list");
    return (data as { rating: number; comment: string; display_name: string | null; reviewed_at: string }[]).map((r) => ({
      rating: r.rating,
      comment: r.comment,
      displayName: r.display_name,
      reviewedAt: r.reviewed_at,
    }));
  },
  // The project's address, so a build pointed at the dev database can never
  // read what a build pointed at production cached.
  [TAG, process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""],
  { tags: [TAG], revalidate: BACKSTOP_SECONDS },
);

/** Never throws: no reviews is a normal state, and the homepage must render
 *  either way. */
export async function listFeaturedReviews(): Promise<FeaturedReview[]> {
  try {
    return await loadFeaturedReviews();
  } catch {
    return [];
  }
}

/** Drops the cached list, so the next homepage visit reads it fresh. Never
 *  throws: the change it follows has already been saved. */
export function refreshFeaturedReviews(): void {
  try {
    // expire 0: the old list is not served even once more.
    revalidateTag(TAG, { expire: 0 });
  } catch (error) {
    log.error("reviews.refresh_failed", { error });
  }
}
