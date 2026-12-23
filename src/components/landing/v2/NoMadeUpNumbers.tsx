import { MIN_COMPARISON_SAMPLE } from "@/lib/mistakes/analyze";
import { Num } from "@/components/ui/Num";

// "No made-up numbers" (Phase 3C of docs/design-audit.md).
//
// The sample card is one row of the free Mistakes panel on /insights in its
// withheld state, in the app's own words (src/app/insights/mistake-tracker.tsx).
// The minimum is the app's constant, imported rather than typed, so the card
// can't drift from what the app actually does. "Oversized position" is one of
// the mistakes the app detects on its own; the 3-trade count is illustrative,
// which the caption says.

export function NoMadeUpNumbers() {
  return (
    <section className="mx-auto w-full max-w-[77rem] px-6 sm:px-10">
      <div className="grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
        <h2 className="text-3xl font-bold tracking-heading text-zinc-900 dark:text-zinc-50 sm:text-4xl lg:text-h2">
          Every number comes from your trades. If we can’t compute it, we say so.
        </h2>

        <figure className="m-0">
          <div className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-subtle dark:bg-card sm:p-6">
            <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">Mistakes</p>
            <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2 border-t border-zinc-200 pt-3 text-sm dark:border-subtle">
              <span>
                <span className="font-medium text-zinc-900 dark:text-zinc-50">Oversized position</span>
                <span className="ml-2 text-zinc-500 dark:text-zinc-400">Detected</span>
              </span>
              <span className="text-zinc-600 dark:text-zinc-400">
                <Num>3</Num> trades
              </span>
            </div>
            <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
              Not enough trades on both sides to compare performance yet. Needs at least{" "}
              {MIN_COMPARISON_SAMPLE} with an R multiple in each group.
            </p>
          </div>
          <figcaption className="mt-3 text-sm text-zinc-500 dark:text-zinc-400">
            Sample card, in the app’s own words.
          </figcaption>
        </figure>
      </div>
    </section>
  );
}
