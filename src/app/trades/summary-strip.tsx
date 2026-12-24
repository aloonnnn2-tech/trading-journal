import { Num } from "@/components/ui/Num";
import type { SummaryFigure } from "@/lib/trades/summary-strip";

// The summary strip above the trade table (Phase 4B). Server-rendered: the
// figures come in with the page and change only when the filters do. The
// logic -- which figure can be shown, and why not -- is in
// src/lib/trades/summary-strip.ts.
//
// A figure that can't be given is "—", with the reason on hover (title) and
// the same reason as text for screen readers, where a title isn't read
// reliably.

export function SummaryStrip({ figures }: { figures: SummaryFigure[] }) {
  return (
    <dl
      aria-label="Summary of the filtered closed trades"
      className="grid grid-cols-2 gap-x-6 gap-y-4 py-2 sm:grid-cols-3 lg:grid-cols-6"
    >
      {figures.map((figure) => (
        <div key={figure.key} className="flex min-w-0 flex-col gap-0.5">
          <dt className="text-sm text-zinc-500 dark:text-zinc-400">{figure.label}</dt>
          <dd className="text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
            {figure.value !== null ? (
              <Num signed={figure.tone !== undefined || figure.key === "expectancy"}>{figure.value}</Num>
            ) : (
              <span title={figure.reason} className="cursor-help text-zinc-400 dark:text-zinc-600">
                <span aria-hidden>—</span>
                <span className="sr-only">Not shown: {figure.reason}</span>
              </span>
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}
