import { Page } from "@/components/ui/Page";
import { createClient } from "@/lib/supabase/server";
import { requireUserId } from "@/lib/supabase/auth";
import { getUserSettings } from "@/lib/settings/queries";
import { getGoalProgress } from "@/lib/goals/queries";
import { getMistakeReport } from "@/lib/mistakes/queries";
import { GoalManager } from "./goal-manager";

export default async function GoalsPage() {
  const userId = await requireUserId();
  const supabase = await createClient();
  // Goal progress needs the timezone from settings; the mistake report does
  // not. So the mistake report starts immediately, and goal progress starts
  // the moment settings land, rather than everything queueing behind the
  // settings read. Both degrade to empty rather than breaking the page:
  // goals reads a hand-applied migration (0036), and the mistake labels read
  // 0033/0034.
  const settingsPromise = getUserSettings(supabase, userId);
  const [progress, mistakes] = await Promise.all([
    settingsPromise.then((s) => getGoalProgress(supabase, s.timezone)).catch(() => []),
    getMistakeReport(supabase).catch(() => ({
      summaries: [],
      tradesAnalysed: 0,
      nothingTagged: true,
    })),
  ]);

  return (
    <Page
      title="Goals"
      tourId="tour-goals"
      description="Commitments measured from your own trades. Every goal here is something the app can count. Nothing is ticked off by hand, and nothing is scored by guesswork."
    >
      <GoalManager
        initialProgress={progress}
        mistakeLabels={mistakes.summaries.map((s) => s.label)}
      />
    </Page>
  );
}
