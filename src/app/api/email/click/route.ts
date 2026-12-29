import { NextResponse } from "next/server";
import { verifyClick } from "@/lib/email/tracking";
import { log } from "@/lib/observability/log";
import { serverSecret } from "@/lib/server-env";
import { createAdminClient } from "@/lib/supabase/admin";

// The button in funnel emails: records the click and goes on to the page. The
// page is part of what the token signs, so this can't be used to send people
// anywhere else; a link that doesn't check out leads to the homepage.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const id = url.searchParams.get("s") ?? "";
  const to = url.searchParams.get("to") ?? "";
  const valid = verifyClick(id, to, url.searchParams.get("t") ?? "", serverSecret("CRON_SECRET") ?? "");
  if (valid) {
    const { error } = await createAdminClient()
      .from("email_sends")
      .update({ clicked_at: new Date().toISOString() })
      .eq("id", id);
    // Not recorded is our problem, not theirs: they still get to the page.
    if (error) log.error("email.click_failed", { error });
  }
  const res = NextResponse.redirect(new URL(valid ? to : "/", url), 303);
  res.headers.set("Cache-Control", "no-store, private");
  return res;
}
