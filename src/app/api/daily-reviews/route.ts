import { NextResponse } from "next/server";
import { z } from "zod";
import { MAX_NOTE, saveDailyReview } from "@/lib/daily-review/queries";
import { reviewNow, reviewSession } from "@/lib/daily-review/session";
import { rowLimitResponse } from "@/lib/limits";
import { enforceRateLimit } from "@/lib/rate-limit";
import { getUserIdFromHeader } from "@/lib/supabase/auth";
import { isMissingTableError } from "@/lib/supabase/errors";
import { createClient } from "@/lib/supabase/server";
import { logEvent, SERVER_SESSION_ID } from "@/lib/tracking/log";

const bodySchema = z
  .object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    traded: z.boolean(),
    note: z
      .string()
      .max(MAX_NOTE)
      .transform((s) => s.trim() || null)
      .nullable()
      .optional()
      .transform((v) => v ?? null),
  })
  .strict();

/** Completes the after-close review of the trading day that can be reviewed now. */
export async function POST(request: Request) {
  const userId = await getUserIdFromHeader();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const limited = await enforceRateLimit(`daily-review:${userId}`, 20, 60_000);
  if (limited) return limited;

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Expected { date, traded, note }" }, { status: 400 });

  // A page left open overnight would otherwise answer for the wrong day.
  if (reviewSession(reviewNow())?.date !== parsed.data.date) {
    return NextResponse.json({ error: "That day's review has closed." }, { status: 409 });
  }

  try {
    await saveDailyReview(await createClient(), userId, parsed.data);
  } catch (error) {
    if (isMissingTableError(error)) {
      return NextResponse.json({ error: "Not available yet (migration 0084)." }, { status: 503 });
    }
    const full = rowLimitResponse(error);
    if (full) return full;
    throw error;
  }
  void logEvent(userId, SERVER_SESSION_ID, "daily_review_completed", {
    traded: parsed.data.traded,
    noted: parsed.data.note !== null,
  });
  return NextResponse.json({ ok: true });
}
