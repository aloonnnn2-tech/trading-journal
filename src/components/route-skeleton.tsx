import { DayTapeFallback } from "@/components/journal/day-tape-view";
import type { ReactNode } from "react";

// Building blocks for route loading screens (a page's loading.tsx). Grey
// shapes only -- never a figure, a name or a count, so nothing on a loading
// screen can say something untrue (docs/design-audit.md, "the one rule").
// Same vocabulary as src/app/dashboard/loading.tsx and analytics/loading.tsx.

/**
 * The page frame. `data-route-loading` tells the guided tour the page is still
 * on its way, so it waits instead of reporting a step's target as missing
 * (pageStillLoading() in src/components/tour/tour-overlay.tsx).
 */
export function SkeletonPage({ children }: { children: ReactNode }) {
  return (
    <div data-route-loading className="flex w-full flex-1 flex-col">
      <DayTapeFallback />
      <div className="flex flex-1 flex-col gap-6 px-4 py-3 sm:px-5">{children}</div>
    </div>
  );
}

/** A page title with its one-line description underneath. */
export function SkeletonHeading({ subtitle = true }: { subtitle?: boolean }) {
  return (
    <div className="animate-pulse">
      <div className="h-7 w-32 rounded-md bg-zinc-200 dark:bg-zinc-800" />
      {subtitle && <div className="mt-4 h-4 w-72 max-w-full rounded-md bg-zinc-100 dark:bg-zinc-800/60" />}
    </div>
  );
}

export function SkeletonSection({ className = "" }: { className?: string }) {
  return (
    <div
      className={`animate-pulse ${className}`}
    >
      <div className="h-full w-full rounded-md bg-zinc-100 dark:bg-zinc-800/60" />
    </div>
  );
}

/** A plain bar, for a row of buttons or tabs. */
export function SkeletonBar({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded-md bg-zinc-100 dark:bg-zinc-800/60 ${className}`} />;
}
