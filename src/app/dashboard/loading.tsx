const PANELS = ["lg:col-span-6 h-[400px]", "lg:col-span-3 h-80", "lg:col-span-3 h-80"];

// The same frame as the real page: key figures across the top, panels under
// them, so nothing jumps when the figures land.
export default function DashboardLoading() {
  return (
    // data-route-loading: tells the guided tour this page is still on its
    // way, so it does not report a step's target as missing while the real
    // page streams in. See pageStillLoading() in tour-overlay.tsx.
    <div data-route-loading className="flex w-full flex-1 animate-pulse flex-col gap-8 px-4 py-6 lg:px-8">
      <div className="flex flex-col gap-5">
        <div className="h-11 w-44 rounded-md bg-zinc-100 dark:bg-zinc-800" />
        <div className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4 lg:grid-cols-[17rem_13rem_repeat(4,minmax(0,1fr))] lg:gap-x-10">
          <div className="col-span-2 h-24 rounded-md bg-zinc-100 dark:bg-zinc-800 lg:col-span-1" />
          <div className="col-span-2 h-16 rounded-md bg-zinc-100 dark:bg-zinc-800 lg:col-span-1" />
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-12 rounded-md bg-zinc-100 dark:bg-zinc-800" />
          ))}
        </div>
      </div>
      <div className="grid gap-x-10 gap-y-8 lg:grid-cols-6">
        {PANELS.map((size, i) => (
          <div key={i} className={`rounded-md bg-zinc-100 dark:bg-zinc-800 ${size}`} />
        ))}
      </div>
    </div>
  );
}
