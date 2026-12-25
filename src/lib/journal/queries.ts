import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { localDateParts, startOfLocalDayIso } from "@/lib/dates/local-day";
import { dayKey } from "@/lib/dashboard/performance-view";
import { buildTape, TAPE_LOOKBACK_DAYS, type TapeDay, type TapeRow } from "./day-tape";

/** The last four working weeks, newest first. RLS scopes it to the caller. */
export async function getDayTape(supabase: SupabaseClient, timezone: string | null): Promise<TapeDay[]> {
  const now = new Date();
  const { year, month, day } = localDateParts(now, timezone);
  const rows = await fetchAllRows<TapeRow>((from, to) =>
    supabase
      .from("trades")
      .select("id, ticker, exit_date, dollar_pl")
      .eq("status", "closed")
      .gte("exit_date", startOfLocalDayIso(year, month, day - (TAPE_LOOKBACK_DAYS - 1), timezone))
      .lt("exit_date", startOfLocalDayIso(year, month, day + 1, timezone))
      .order("exit_date", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to),
  );
  return buildTape(rows, dayKey(now, timezone), timezone);
}
