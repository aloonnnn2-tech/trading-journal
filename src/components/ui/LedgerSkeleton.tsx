// Loading shape of the statement pages (/dashboard, /analytics): the black
// band, then ruled sections. It matches Ledger.tsx, so nothing jumps when the
// real page lands.
export function LedgerSkeleton({ chartInBand = false }: { chartInBand?: boolean }) {
  return (
    // data-route-loading: tells the guided tour this page is still on its
    // way, so it does not report a step's target as missing while the real
    // page streams in. See pageStillLoading() in tour-overlay.tsx.
    <div data-route-loading className="flex w-full flex-1 flex-col">
      <div className="border-b border-subtle bg-zinc-950">
        <div className="mx-auto flex w-full max-w-7xl animate-pulse flex-col gap-10 px-4 py-6 sm:px-8 sm:py-10">
          <div className="h-7 w-40 bg-zinc-800" />
          {!chartInBand && <div className="h-24 w-full max-w-2xl bg-zinc-800" />}
          <div className="grid grid-cols-2 gap-6 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-16 bg-zinc-800" />
            ))}
          </div>
          {chartInBand && <div className="h-[360px] bg-zinc-800" />}
        </div>
      </div>
      <div className="mx-auto flex w-full max-w-7xl animate-pulse flex-col gap-16 px-4 py-8 sm:px-8 sm:py-14">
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
