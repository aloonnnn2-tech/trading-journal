import { Num } from "@/components/ui/Num";
import { sampleHighlights } from "@/lib/sample-report/highlights";

// The result, not the dashboard: the three answers a pattern report gives,
// from the sample trades (src/lib/sample-report). Static, and every figure is
// in the server HTML.

export function HeroPanel() {
  const { trades, findings } = sampleHighlights();
  return (
    <div className="rounded-2xl border border-subtle bg-card px-6 pt-5 pb-1">
      <p className="text-sm text-zinc-500 dark:text-zinc-400">What {trades} trades can tell you</p>
      <dl className="mt-3">
        {findings.map((f) => (
          <div key={f.question} className="border-t border-zinc-200 py-5 first:border-0 dark:border-subtle">
            <dt className="text-sm text-zinc-500 dark:text-zinc-400">{f.question}</dt>
            <dd className="mt-1 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
              <span className="text-3xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50 sm:text-4xl">
                {f.answer}
              </span>
              {f.money && (
                <span className="text-xl font-semibold">
                  <Num signed>{f.money}</Num>
                </span>
              )}
            </dd>
            <dd className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">{f.basis}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
