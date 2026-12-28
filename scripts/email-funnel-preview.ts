/**
 * Who would get which funnel email right now. Reads only: sends and changes
 * nothing, and ignores the on/off switches so it can be read before turning
 * one on. Addresses are masked.
 *
 *   npm run email:preview       (the LIVE database, from .env.local)
 */
import { createClient } from "@supabase/supabase-js";
import { describeDue, enabledParts, findDue } from "../src/lib/email/run-funnel";

async function main() {
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const [parts, due] = await Promise.all([enabledParts(admin), findDue(admin, new Date(), new Set(["abandonment", "welcome"]))]);
  console.log(`Switched on: ${[...parts].join(", ") || "nothing"}`);
  console.log(`${due.length} due:`);
  for (const line of describeDue(due)) console.log(`  ${line}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
