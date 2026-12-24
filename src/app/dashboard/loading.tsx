const PANELS = ["lg:col-span-6 h-[316px]", "lg:col-span-3 h-80", "lg:col-span-3 h-80", "lg:col-span-2 h-64", "lg:col-span-2 h-64", "lg:col-span-2 h-64"];

// The same frame as the real page: account panel on the left, panels filling
// the rest, so nothing jumps when the figures land.
export default function DashboardLoading() {
  return (
    // data-route-loading: tells the guided tour this page is still on its
    // way, so it does not report a step's target as missing while the real
    // page streams in. See pageStillLoading() in tour-overlay.tsx.
    <div data-route-loading className="grid w-full flex-1 lg:grid-cols-[18rem_minmax(0,1fr)]">
      <div className="bg-zinc-950">
        <div className="flex animate-pulse flex-col gap-5 px-4 py-5 lg:px-5">
          <div className="h-10 w-36 bg-zinc-800" />
          <div className="h-16 bg-zinc-800" />
          <div className="h-16 bg-zinc-800" />
          <div className="h-40 bg-zinc-800" />
        </div>
      </div>
      <div className="grid content-start bg-zinc-50 dark:bg-background lg:grid-cols-6">
        {PANELS.map((size, i) => (
          <div key={i} className={`border-b border-r border-zinc-200 bg-white p-4 dark:border-subtle dark:bg-card ${size}`}>
            <div className="h-4 w-28 animate-pulse bg-zinc-200 dark:bg-zinc-800" />
          </div>
        ))}
      </div>
    </div>
  );
}
