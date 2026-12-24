import { Page } from "@/components/ui/Page";
import { LedgerSection } from "@/components/ui/Ledger";
import { createClient } from "@/lib/supabase/server";
import { requireUserId } from "@/lib/supabase/auth";
import { getUserSettings } from "@/lib/settings/queries";
import { isPaidUser } from "@/lib/settings/plan";
import { listApiKeys } from "@/lib/ai-keys/queries";
import { listConsentedProviders } from "@/lib/ai-keys/consent";
import { listPeriodReviews, stalePeriodReviewIds } from "@/lib/ai-reviews/queries";
import { ReviewsManager } from "./reviews-manager";

import { SeePlansButton } from "@/components/plans/SeePlansButton";
export default async function ReviewsPage() {
  const userId = await requireUserId();
  const supabase = await createClient();
  const settings = await getUserSettings(supabase, userId);

  if (!isPaidUser(settings)) {
    return (
      <Page title="AI Reviews" tourId="tour-reviews" description="Your week or month, analysed for edges, leaks and habits.">
        <LedgerSection title="This is a paid-plan feature">
          <p className="max-w-2xl text-sm text-zinc-500">
            Pick a week, a month or a custom range and get it analysed: your biggest edge,
            your biggest leak, the behaviours behind them, and up to three priorities for
            next time. Runs on your own API key. Free options available.
          </p>
          <SeePlansButton feature="period-review" />
        </LedgerSection>
      </Page>
    );
  }

  // Each falls back to empty rather than throwing: all three read tables added
  // by hand-applied migrations, and a pending one must degrade to an empty
  // state instead of a broken page. The generate route reports it properly.
  const [reviews, apiKeys, consentedProviders] = await Promise.all([
    listPeriodReviews(supabase).catch(() => []),
    listApiKeys(supabase).catch(() => []),
    listConsentedProviders(supabase).catch(() => []),
  ]);

  // One query for the whole list -- see stalePeriodReviewIds.
  const staleIds = await stalePeriodReviewIds(supabase, reviews, settings.timezone).catch(
    () => [],
  );

  return (
    <Page
      title="AI Reviews"
      tourId="tour-reviews"
      description="Your week or month, analysed for edges, leaks and habits. Judged on process, not just on profit."
    >

      <ReviewsManager
        keys={apiKeys}
        initialConsents={consentedProviders}
        initialReviews={reviews}
        initialStaleIds={staleIds}
      />
    </Page>
  );
}
