import { Suspense } from "react";
import { SkeletonSection } from "@/components/route-skeleton";
import { PaneRow } from "@/components/ui/Pane";
import { Page } from "@/components/ui/Page";
import { countOf } from "@/lib/format/count";
import { createClient } from "@/lib/supabase/server";
import { requireUserId } from "@/lib/supabase/auth";
import { countTradesWithoutPL, getInsights } from "@/lib/insights/queries";
import { getMistakeReport } from "@/lib/mistakes/queries";
import { getEdgeReport } from "@/lib/edge/queries";
import { isPaidUser } from "@/lib/settings/plan";
import { getUserSettings } from "@/lib/settings/queries";
import { InsightChart } from "./insight-chart";
import { Panel } from "@/components/ui/Panel";
import { MistakeTracker } from "./mistake-tracker";
import { EdgePanel, EdgeUpsell } from "./edge-panel";
import { PatternReport } from "./pattern-report";

export default async function InsightsPage() {
  const userId = await requireUserId();
  const supabase = await createClient();

  const settings = await getUserSettings(supabase, userId);
  // Find My Edge is the paid layer; everything above it on this page stays
  // free and unchanged. The report is only fetched for paid users -- it reads
  // the whole journal, and there is no reason to spend that on a page that
  // will render an upsell card instead.
  const paid = isPaidUser(settings);

  const [insights, withoutPL, mistakes, edge] = await Promise.all([
    getInsights(supabase, settings.timezone),
    countTradesWithoutPL(supabase),
    // Degrades to an empty report rather than taking the page down: it reads
    // strategy_rules (0033) and the Mistakes field (0034), either of which may
    // not be applied yet on a given environment.
    getMistakeReport(supabase).catch(() => ({
      summaries: [],
      tradesAnalysed: 0,
      nothingTagged: true,
    })),
    paid ? getEdgeReport(supabase, settings.timezone) : Promise.resolve(null),
  ]);

  return (
    <Page
      title="Insights"
      tourId="insights-header"
      description="Patterns detected across your closed trades. Each insight needs at least 5 trades in a segment and a win rate that differs meaningfully from your overall average."
    >

      {/* Free for everyone, and first: it is what ten closed trades earn. */}
      <Suspense fallback={<SkeletonSection className="h-44" />}>
        <PatternReport supabase={supabase} userId={userId} />
      </Suspense>

      {withoutPL > 0 && (
        <Panel className="text-sm text-zinc-500" data-testid="without-pl">
          {countOf(withoutPL, "closed trade")} left out because {withoutPL === 1 ? "it has" : "they have"} no P/L yet. Add the prices and size to count {withoutPL === 1 ? "it" : "them"}.
        </Panel>
      )}
      {insights.length === 0 ? (
        <Panel className="text-sm text-zinc-500">No group of trades wins clearly more or less often than your average yet. Each group needs at least 5 trades.</Panel>
      ) : (
        <PaneRow>
          {insights.map((insight) => (
            <Panel key={insight.id}>
              <div>
                <div>
                  <p className="text-xl font-semibold leading-snug tracking-tight text-zinc-900 dark:text-zinc-50">
                    {insight.text}
                  </p>
                  <p className="mt-1 text-sm text-zinc-500">
                    {countOf(insight.trades, "trade")} vs. {(insight.overallWinRate * 100).toFixed(0)}% overall win rate
                  </p>
                </div>
              </div>
              <div className="mt-3">
                <InsightChart data={insight.chart} highlightLabel={insight.segmentLabel} />
              </div>
            </Panel>
          ))}
        </PaneRow>
      )}

      {/* The deviation list above is the reason to open this page; these two
          deeper reads follow it. */}
      <section data-tour-id="tour-mistakes" data-shot="mistakes">
        <MistakeTracker
          summaries={mistakes.summaries}
          tradesAnalysed={mistakes.tradesAnalysed}
          nothingTagged={mistakes.nothingTagged}
        />
      </section>

      <section data-tour-id="tour-edge" data-shot="edge">
        {edge ? (
          <EdgePanel
            edges={edge.edges}
            leaks={edge.leaks}
            overallExpectancy={edge.overallExpectancy}
            tradesAnalysed={edge.tradesAnalysed}
            excludedForSample={edge.excludedForSample}
          />
        ) : (
          <EdgeUpsell />
        )}
      </section>
    </Page>
  );
}
