import { NextResponse } from "next/server";
import { z } from "zod";
import { HONEYPOT_FIELD, MAX_EMAIL_LENGTH, POPUP_PATHS } from "@/lib/checklist-popup/constants";
import { enabledParts } from "@/lib/email/run-funnel";
import { log } from "@/lib/observability/log";
import { clientIpKey, enforceRateLimit } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

// The checklist popup's address box. Anyone can post here, so, like the
// waitlist (src/app/api/waitlist/route.ts): a limit per IP, a honeypot, a
// service-role-only table, and one answer for every address, so nobody can
// use it to test who is on the list.
//
// One more limit than the waitlist has, because an address given here gets
// email: a daily ceiling for the whole site, so the form can't be used to
// send mail to a long list of strangers.
const HOUR_MS = 60 * 60_000;
const PER_IP_PER_HOUR = 5;
const SITE_PER_DAY = 100;

const UNIQUE_VIOLATION = "23505";

const bodySchema = z.object({
  email: z.string().trim().max(MAX_EMAIL_LENGTH).toLowerCase().pipe(z.email()),
  path: z.enum(POPUP_PATHS),
});

/** Is the popup switched on? Asked only at the moment it would show. */
export async function GET() {
  const on = await enabledParts(createAdminClient()).then((p) => p.has("popup"), () => false);
  return NextResponse.json({ on }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const trap = (raw as Record<string, unknown> | null)?.[HONEYPOT_FIELD];
  if (typeof trap === "string" && trap.trim() !== "") return NextResponse.json({ ok: true, emailed: false });

  const parsed = bodySchema.safeParse(raw);
  if (!parsed.success) return NextResponse.json({ error: "Invalid email" }, { status: 400 });

  const admin = createAdminClient();
  let emailed: boolean;
  try {
    const parts = await enabledParts(admin);
    if (!parts.has("popup")) return NextResponse.json({ error: "Not available" }, { status: 503 });
    // The checklist email is the first of the welcome series.
    emailed = parts.has("welcome");
  } catch (error) {
    log.error("checklist.settings_failed", { error });
    return NextResponse.json({ error: "Could not save" }, { status: 500 });
  }

  const tooMany = "That's a few too many tries. Wait a while and try again.";
  const limited =
    (await enforceRateLimit(`checklist:${clientIpKey(request.headers)}`, PER_IP_PER_HOUR, HOUR_MS, tooMany)) ??
    (await enforceRateLimit("checklist:site", SITE_PER_DAY, 24 * HOUR_MS, tooMany));
  if (limited) return limited;

  // An address already there is left exactly as it is: someone who has
  // unsubscribed must not be put back by whoever types their address.
  const { error } = await admin
    .from("email_contacts")
    .insert({ email: parsed.data.email, source: "checklist", source_path: parsed.data.path });
  if (error && error.code !== UNIQUE_VIOLATION) {
    log.error("checklist.insert_failed", { error });
    return NextResponse.json({ error: "Could not save" }, { status: 500 });
  }
  return NextResponse.json({ ok: true, emailed });
}
