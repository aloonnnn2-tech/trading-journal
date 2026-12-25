import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { requireUserId } from "@/lib/supabase/auth";
import { getUserSettings } from "@/lib/settings/queries";
import { getDayTape } from "@/lib/journal/queries";
import { DayTapeFallback, DayTapeView } from "./day-tape-view";

/** Your last trading days, on top of every page. Streams in on its own, so it
 *  never holds a page back; a failed read leaves it out. */
export function DayTape() {
  return (
    <Suspense fallback={<DayTapeFallback />}>
      <Loaded />
    </Suspense>
  );
}

async function Loaded() {
  const userId = await requireUserId();
  const supabase = await createClient();
  const settings = await getUserSettings(supabase, userId).catch(() => null);
  const days = await getDayTape(supabase, settings?.timezone ?? null).catch(() => null);
  return days && <DayTapeView days={days} />;
}
