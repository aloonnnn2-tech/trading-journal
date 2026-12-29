import { NextResponse } from "next/server";
import { serverSecret } from "@/lib/server-env";
import { createAdminClient } from "@/lib/supabase/admin";
import { log } from "@/lib/observability/log";
import { unsubscribeAccount, unsubscribeContact } from "@/lib/email/unsubscribe";
import { verifyContactToken, verifyUnsubscribeToken } from "@/lib/email/unsubscribe-token";

// Stops all funnel email to one person. Two callers:
//   * the mailbox's one-click "Unsubscribe" button (RFC 8058): a POST to the
//     List-Unsubscribe URL, the id and t in the query, body
//     "List-Unsubscribe=One-Click"; answered with a bare 200;
//   * the Unsubscribe button on /unsubscribe: a form POST with the same
//     fields, redirected back to that page to show it worked.
// The id is `c` (a funnel contact) or `u` (an account: emails sent before the
// funnel carry it, and those links must keep working).
// Only POST: a GET would let link scanners unsubscribe people by preloading.
export const runtime = "nodejs";

export async function POST(request: Request) {
  const url = new URL(request.url);
  let form: FormData | null = null;
  try {
    form = await request.formData();
  } catch {
    form = null;
  }
  const field = (name: string) => {
    const v = form?.get(name);
    return typeof v === "string" ? v : (url.searchParams.get(name) ?? "");
  };
  const contactId = field("c");
  const userId = field("u");
  const token = field("t");
  const oneClick = form?.get("List-Unsubscribe") === "One-Click";

  const secret = serverSecret("CRON_SECRET");
  const valid =
    secret && (contactId ? verifyContactToken(contactId, token, secret) : verifyUnsubscribeToken(userId, token, secret));
  if (!valid) {
    return oneClick
      ? NextResponse.json({ error: "Invalid link" }, { status: 400 })
      : NextResponse.redirect(new URL("/unsubscribe?error=1", url), 303);
  }

  let ok = true;
  try {
    const admin = createAdminClient();
    await (contactId ? unsubscribeContact(admin, contactId, new Date()) : unsubscribeAccount(admin, userId, new Date()));
  } catch (error) {
    log.error("email.unsubscribe_failed", { error });
    ok = false;
  }

  if (oneClick) return ok ? new NextResponse("Unsubscribed", { status: 200 }) : new NextResponse("Failed", { status: 500 });
  return NextResponse.redirect(new URL(ok ? "/unsubscribe?done=1" : "/unsubscribe?error=1", url), 303);
}
