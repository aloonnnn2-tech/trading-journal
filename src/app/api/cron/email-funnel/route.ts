import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { runFunnel } from "@/lib/email/run-funnel";
import { funnelSender } from "@/lib/email/send";
import { log } from "@/lib/observability/log";
import { serverSecret } from "@/lib/server-env";
import { createAdminClient } from "@/lib/supabase/admin";

// The email funnel (src/lib/email/run-funnel.ts). Called hourly by netlify/functions/email-funnel-cron.mts with CRON_SECRET, the
// same way /api/cron/auto-execute is. Sends nothing for a part whose switch
// in email_settings is off, which is how every part starts.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function secretMatches(provided: string, expected: string): boolean {
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  const secret = serverSecret("CRON_SECRET");
  if (!secret) return NextResponse.json({ error: "CRON_SECRET is not configured" }, { status: 503 });
  const header = request.headers.get("authorization") ?? "";
  const provided = header.startsWith("Bearer ") ? header.slice("Bearer ".length) : "";
  if (!provided || !secretMatches(provided, secret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const result = await runFunnel({
      admin: createAdminClient(),
      getSender: () => funnelSender(),
      secret,
      now: new Date(),
      postalAddress: serverSecret("EMAIL_POSTAL_ADDRESS")?.trim() || undefined,
    });
    if (result.failures.length > 0) log.error("email_funnel.failures", { failures: result.failures });
    return NextResponse.json(result);
  } catch (error) {
    log.error("email_funnel.run_failed", { error });
    return NextResponse.json({ error: "Run failed" }, { status: 500 });
  }
}
