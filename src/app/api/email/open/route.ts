import { verifyOpen } from "@/lib/email/tracking";
import { log } from "@/lib/observability/log";
import { serverSecret } from "@/lib/server-env";
import { createAdminClient } from "@/lib/supabase/admin";

// The 1x1 picture in funnel emails. Records when the email was last opened,
// which is what keeps someone "engaged" (src/lib/email/segment.ts). Always
// answers with the picture, so a bad link never shows as a broken image.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PIXEL = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams;
  const id = q.get("s") ?? "";
  if (verifyOpen(id, q.get("t") ?? "", serverSecret("CRON_SECRET") ?? "")) {
    const { error } = await createAdminClient()
      .from("email_sends")
      .update({ opened_at: new Date().toISOString() })
      .eq("id", id);
    if (error) log.error("email.open_failed", { error });
  }
  return new Response(PIXEL, { headers: { "Content-Type": "image/gif", "Cache-Control": "no-store, private" } });
}
