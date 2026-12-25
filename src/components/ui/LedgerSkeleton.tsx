import { DayTapeFallback } from "@/components/journal/day-tape-view";

// Loading shape of /analytics: the toolbar, the black band with its chart,
// then a pane, so nothing jumps when the page lands.
export function LedgerSkeleton() {
  return (
    // data-route-loading: tells the guided tour this page is still on its
    // way, so it does not report a step's target as missing while the real
    // page streams in. See pageStillLoading() in tour-overlay.tsx.
    <div data-route-loading className="flex w-full flex-1 flex-col">
      <DayTapeFallback />
      <div className="flex h-12 items-center px-4 sm:px-5">
        <div className="h-4 w-24 animate-pulse rounded bg-zinc-200 dark:bg-zinc-800" />
      </div>
      <div className="flex w-full animate-pulse flex-col gap-6 bg-zinc-950 px-4 py-5 sm:px-5">
        <div className="grid grid-cols-2 gap-6 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-14 rounded bg-zinc-800" />
          ))}
        </div>
        <div className="h-[360px] rounded bg-zinc-800/60" />
      </div>
      <div className="h-10 border-b border-subtle bg-band-raised" />
      <div className="m-4 h-64 animate-pulse rounded bg-zinc-100 sm:m-5 dark:bg-zinc-800/60" />
    </div>
  );
}
