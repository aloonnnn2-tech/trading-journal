import { NextResponse } from "next/server";
import { getUserIdFromHeader } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { markPatternReportSeen } from "@/lib/pattern-report/queries";

/** The user has opened their unlocked pattern report. Takes no body. */
export async function PATCH() {
  const userId = await getUserIdFromHeader();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const stored = await markPatternReportSeen(await createClient(), userId);
  return NextResponse.json({ ok: true, stored });
}
