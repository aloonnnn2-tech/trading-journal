/**
 * Who would get which funnel email right now. Reads only: sends and changes
 * nothing, and ignores the on/off switches so it can be read before turning
 * one on. Addresses are masked.
 *
 *   npm run email:preview                    (the LIVE database, from .env.local)
 *   npm run email:preview -- 2026-12-29      as it would be that afternoon;
 *                                            weekly emails go out Tuesday to Thursday
 *
 * With GMAIL_SCRIPT_URL and GMAIL_SCRIPT_SECRET set it also asks the mailbox
 * who already got the win-back email by hand, as a real run does.
 */
import { createClient } from "@supabase/supabase-js";
import { describeDue, enabledParts, reviewFunnel, SENDING_PARTS } from "../src/lib/email/run-funnel";
import { funnelSender, type CheckAddress } from "../src/lib/email/send";

async function main() {
  const day = process.argv[2];
  const now = day ? new Date(`${day}T15:00:00Z`) : new Date();
  if (Number.isNaN(now.getTime())) throw new Error("Give the day as YYYY-MM-DD.");
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const [parts, { due, counts }, sender] = await Promise.all([
    enabledParts(admin),
    reviewFunnel(admin, now, new Set(SENDING_PARTS)),
    funnelSender(),
  ]);
  // Two at a time: the Gmail script gets slow when asked for more.
  const known: (Awaited<ReturnType<CheckAddress>> | undefined)[] = [];
  for (let i = 0; sender && i < due.length; i += 2) {
    known.push(...(await Promise.all(due.slice(i, i + 2).map((d) => sender.check(d.email)))));
  }
  console.log(`Switched on: ${[...parts].join(", ") || "nothing"}`);
  if (!process.env.EMAIL_POSTAL_ADDRESS) console.log("No EMAIL_POSTAL_ADDRESS here: tips, weekly numbers and the comeback email won't go out without one.");
  console.log(`Engaged: ${counts.engaged}, cold: ${counts.cold}`);
  console.log(`${due.length} due${sender ? "" : " (mailbox not checked)"}:`);
  describeDue(due).forEach((line, i) => {
    const skip = known[i]?.bounced ? "  SKIPPED: address bounces" : due[i].key === "comeback" && known[i]?.winback ? "  SKIPPED: got your win-back email" : "";
    console.log(`  ${line}${skip}`);
  });
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
