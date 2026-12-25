import { Page } from "@/components/ui/Page";
import { createClient } from "@/lib/supabase/server";
import { requireUserId } from "@/lib/supabase/auth";
import { countPostings, listMonthlyCosts, takeDueMonthlyCosts } from "@/lib/monthly-costs/queries";
import { listCommissionRules } from "@/lib/commissions/queries";
import { CommissionManager } from "./commission-manager";
import { TrackPageView } from "@/components/track-page-view";

export default async function CommissionsPage() {
  const userId = await requireUserId();
  const supabase = await createClient();
  await takeDueMonthlyCosts(supabase, userId);
  const [monthlyCosts, takenCounts] = await Promise.all([
    listMonthlyCosts(supabase).catch(() => null),
    countPostings(supabase).catch(() => ({})),
  ]);

  const rules = await listCommissionRules(supabase);

  // The asset types in the user's own trades, offered as "Which trades?"
  // choices -- free text on the trade card, so they are whatever the user
  // has actually typed. RLS scopes this to the caller. Fails quiet: the form
  // still takes a typed type.
  const { data: typed } = await supabase
    .from("trades")
    .select("asset_type")
    .not("asset_type", "is", null)
    .limit(2000);
  const assetTypes = [
    ...new Map(
      (typed ?? [])
        .map((r) => String((r as { asset_type: string | null }).asset_type ?? "").trim())
        .filter(Boolean)
        .map((t) => [t.toLowerCase(), t] as const),
    ).values(),
  ].sort((a, b) => a.localeCompare(b));

  return (
    <Page
      title="Commissions"
      description="What your broker charges. Every trade's profit and loss is recorded after these fees, and each trade shows the price it has to reach to break even."
    >
      <TrackPageView event="commissions_viewed" />
      <CommissionManager
        initialRules={rules}
        assetTypes={assetTypes}
        monthlyCosts={monthlyCosts}
        takenCounts={takenCounts}
      />
    </Page>
  );
}
