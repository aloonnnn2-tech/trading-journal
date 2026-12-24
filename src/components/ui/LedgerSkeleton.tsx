// Loading shape of the statement pages (/dashboard, /analytics): the black
// band, then ruled sections. It matches Ledger.tsx, so nothing jumps when the
// real page lands.
export function LedgerSkeleton({ chartInBand = false }: {
  /** Analytics: a tall band with a chart in it. The Dashboard's is one slim row. */
  chartInBand?: boolean;
}) {
  return (
    // data-route-loading: tells the guided tour this page is still on its
    // way, so it does not report a step's target as missing while the real
    // page streams in. See pageStillLoading() in tour-overlay.tsx.
    <div data-route-loading className="flex w-full flex-1 flex-col">
      <div className="border-b border-subtle bg-zinc-950">
        <div className={`mx-auto flex w-full max-w-7xl animate-pulse flex-col px-4 sm:px-8 ${chartInBand ? "gap-10 py-6 sm:py-10" : "gap-5 py-5"}`}>
          <div className="h-7 w-40 bg-zinc-800" />
          {!chartInBand && <div className="h-14 w-64 bg-zinc-800 lg:hidden" />}
          <div className="grid grid-cols-2 gap-6 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-16 bg-zinc-800" />
            ))}
          </div>
          {chartInBand && <div className="h-[360px] bg-zinc-800" />}
        </div>
      </div>
      <div
        className={`mx-auto grid w-full max-w-7xl animate-pulse px-4 sm:px-8 ${chartInBand ? "gap-16 py-8 sm:py-14" : "gap-x-10 gap-y-8 py-6 lg:grid-cols-2"}`}
      >
        {Array.from({ length: 2 }).map((_, i) => (
          <div key={i} className="border-t-2 border-zinc-900 pt-5 dark:border-zinc-100">
            <div className="h-8 w-48 bg-zinc-200 dark:bg-zinc-800" />
            <div className="mt-6 h-64 bg-zinc-100 dark:bg-zinc-800/60" />
          </div>
        ))}
      </div>
    </div>
  );
}
