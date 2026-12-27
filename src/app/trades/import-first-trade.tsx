import Link from "next/link";
import { AddTradeButton } from "./new-trade-button";
import { ScreenshotTradeButton } from "./screenshot-trade-button";

// Shown on the Dashboard and Trades pages while the journal is empty (Phase
// 4D; the spec's banner). "A file", not the spec's "CSV": the importer
// takes files, but no broker's CSV export is confirmed, and the wording
// shouldn't read as if one were. Each option is the real control, not a link
// to a page that has it.
export function ImportFirstTrade({ accountBalance }: { accountBalance: number | null }) {
  return (
    <section
      aria-labelledby="import-first-trade"
      className="flex flex-col gap-3 border-y border-zinc-200 py-5 dark:border-subtle sm:flex-row sm:items-center sm:justify-between"
    >
      <div>
        <h2 id="import-first-trade" className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
          Bring in your last 10 closed trades
        </h2>
        <p className="mt-0.5 text-sm text-zinc-600 dark:text-zinc-400">
          Drop all the screenshots at once, or paste them from a spreadsheet. Ten closed trades unlock your first pattern report.{" "}
          <Link href="/sample-report" className="font-medium text-primary hover:underline">
            See a sample report
          </Link>
        </p>
      </div>
      <div className="flex flex-wrap items-start gap-2">
        <ScreenshotTradeButton accountBalance={accountBalance} label="From screenshots" />
        <Link
          href="/trades/import"
          className="rounded-lg border border-zinc-300 px-4 py-2 text-sm font-medium text-zinc-700 hover:border-zinc-500 dark:border-zinc-700 dark:text-zinc-200"
        >
          Paste or upload a file
        </Link>
        <AddTradeButton label="Enter it manually" />
      </div>
    </section>
  );
}
