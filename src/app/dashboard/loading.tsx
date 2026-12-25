const PANELS = ["lg:col-span-6 h-[400px]", "lg:col-span-3 h-80", "lg:col-span-3 h-80"];

// The same frame as the real page: key figures across the top, panels under
// them, so nothing jumps when the figures land.
export default function DashboardLoading() {
  return (
    // data-route-loading: tells the guided tour this page is still on its
    // way, so it does not report a step's target as missing while the real
    // page streams in. See pageStillLoading() in tour-overlay.tsx.
    <div data-route-loading className="flex w-full flex-1 flex-col">
      <DayTapeFallback />
      <div className="flex h-12 items-center border-b border-subtle px-4 sm:px-5">
        <div className="h-4 w-24 animate-pulse rounded bg-zinc-100 dark:bg-zinc-800" />
      </div>
      <div className="animate-pulse px-4 py-4 sm:px-5">
        <div className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4 lg:grid-cols-[17rem_13rem_repeat(4,minmax(0,1fr))] lg:gap-x-10">
          <div className="col-span-2 h-24 rounded-md bg-zinc-100 dark:bg-zinc-800 lg:col-span-1" />
          <div className="col-span-2 h-16 rounded-md bg-zinc-100 dark:bg-zinc-800 lg:col-span-1" />
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-12 rounded-md bg-zinc-100 dark:bg-zinc-800" />
          ))}
        </div>
      </div>
      <div className="grid animate-pulse gap-5 px-4 sm:px-5 lg:grid-cols-6">
        {PANELS.map((size, i) => (
          <div key={i} className={`rounded-md bg-zinc-100 dark:bg-zinc-800 ${size}`} />
        ))}
      </div>
    </div>
  );
}import { DayTapeFallback } from "@/components/journal/day-tape-view";

