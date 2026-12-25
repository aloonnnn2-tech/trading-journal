import { Pane } from "@/components/ui/Pane";
import { Num } from "@/components/ui/Num";
import { formatR } from "@/lib/format/figure";
import { countOf } from "@/lib/format/count";
import Link from "next/link";
import { Panel } from "@/components/ui/Panel";
import { ShowMoreOnPhone } from "@/components/mobile/show-more-on-phone";
import { MIN_COMPARISON_SAMPLE, type MistakeSource, type MistakeSummary } from "@/lib/mistakes/analyze";

// The mistake tracker section of /insights.
//
// Server-rendered and non-interactive: every figure is a pure function of the
// journal, so there is nothing to fetch on the client.
//
// The comparison is presented as **two cohorts side by side**, never as a cost
// attributed to the mistake. "Trades where this happened averaged -0.08R
// against +0.51R elsewhere" is what the data supports; "moving your stop costs
// you 0.59R per trade" is a causal claim it does not -- a trader moves stops on
// trades already going against them, so the mistake and the loss share a cause.

const SOURCE_LABELS: Record<MistakeSource, string> = {
  detected: "Detected",
  rule: "Broken rule",
  tagged: "You tagged it",
};

// One line per mistake from `sm` up, under one header; on a phone the two
// figures sit below the name with their own labels.
const GRID = "sm:grid sm:grid-cols-[minmax(0,1fr)_10rem_10rem_6rem] sm:items-baseline sm:gap-x-4";

function MistakeRow({ summary }: { summary: MistakeSummary }) {
  const { withMistake, withoutMistake, expectancyGap } = summary;

  return (
    <div className={`${GRID} border-t border-zinc-200 py-2.5 dark:border-subtle`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2 sm:contents">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium text-zinc-900 dark:text-zinc-50">
            {summary.label}
          </span>
          {summary.sources.map((source) => (
            <span
              key={source}
              className="text-xs text-zinc-500"
            >
              {SOURCE_LABELS[source]}
            </span>
          ))}
        </div>
        <span className="text-sm text-zinc-600 dark:text-zinc-400 sm:order-last sm:text-right">
          {withMistake.trades} trade{withMistake.trades === 1 ? "" : "s"}
        </span>
      </div>

      {expectancyGap === null ? (
        // Withheld, and said so. A gap computed from four trades looks exactly
        // as authoritative as one from four hundred unless the absence is
        // explained.
        <p className="mt-1.5 text-xs text-zinc-500 sm:col-span-2 sm:mt-0">
          Not enough trades on both sides to compare performance yet. Needs at least{" "}
          {MIN_COMPARISON_SAMPLE} with an R multiple in each group.
        </p>
      ) : (
        <div className="mt-1.5 grid grid-cols-2 gap-x-8 sm:contents">
          <div>
            <p className="text-xs text-zinc-500 sm:hidden">With this mistake</p>
            <p className="mt-0.5 text-sm text-zinc-800 sm:mt-0 dark:text-zinc-200">
              <Num signed>{formatR(withMistake.expectancy)}</Num>
              <span className="ml-2 text-xs text-zinc-500">
                over {withMistake.withR} trade{withMistake.withR === 1 ? "" : "s"}
              </span>
            </p>
          </div>
          <div>
            <p className="text-xs text-zinc-500 sm:hidden">
              Every other trade
            </p>
            <p className="mt-0.5 text-sm text-zinc-800 sm:mt-0 dark:text-zinc-200">
              <Num signed>{formatR(withoutMistake.expectancy)}</Num>
              <span className="ml-2 text-xs text-zinc-500">
                over {countOf(withoutMistake.withR, "trade")}
              </span>
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

export function MistakeTracker({
  summaries,
  tradesAnalysed,
  nothingTagged,
}: {
  summaries: MistakeSummary[];
  tradesAnalysed: number;
  nothingTagged: boolean;
}) {
  return (
    <Pane
      title="Mistakes"
      description={
        tradesAnalysed === 0 ? (
            <>
              Recurring errors across your closed trades. Detected from your own data, taken from
              broken plan rules, and tagged by you on the trade form. Nothing to show until you
              have closed a few.
            </>
          ) : (
            <>
              Recurring errors across your {tradesAnalysed} closed trade
              {tradesAnalysed === 1 ? "" : "s"}. Detected from your own data, taken from broken
              plan rules, and tagged by you on the trade form.
            </>
          )
      }
    >

      {summaries.length === 0 ? (
        <Panel className="text-sm text-zinc-500">
          No mistakes found yet. This fills in as you tag them on a trade, define plan rules on
          the{" "}
          <Link href="/strategies" className="text-primary hover:underline">
            Strategies page
          </Link>
          , or log enough trades for moved stops and oversized positions to be detectable.
        </Panel>
      ) : (
        <Panel className="flex flex-col">
          <div className={`${GRID} hidden pb-2 text-xs text-zinc-500`}>
            <span>Mistake</span>
            <span>With this mistake</span>
            <span>Every other trade</span>
            <span className="text-right">Trades</span>
          </div>
          <ShowMoreOnPhone count={summaries.length} noun="mistakes" className="flex flex-col">
            {summaries.map((summary) => (
              <MistakeRow key={summary.label} summary={summary} />
            ))}
          </ShowMoreOnPhone>

          <p className="mt-3 border-t border-zinc-200 pt-3 text-xs text-zinc-500 dark:border-subtle">
            These are two groups of trades compared side by side, not a cost attributed to the
            mistake. A stop often gets moved on a trade that was already going against you, so
            the mistake and the loss can share a cause.
            {nothingTagged && (
              <>
                {" "}
                Nothing has been tagged by hand yet: the <strong>Mistakes</strong> field on the
                trade form captures the ones only you know about.
              </>
            )}
          </p>
        </Panel>
      )}
    </Pane>
  );
}
