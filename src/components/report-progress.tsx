import Link from "next/link";
import {
  progressNote,
  progressSentence,
  type ProgressStage,
  type ReportProgress as Progress,
} from "@/lib/pattern-report/progress";
import { REPORT_TRADES } from "@/lib/trades/backfill";

/**
 * How close the first pattern report is, on the Dashboard, Trades and
 * Insights until it has been opened. It counts trades written down, whatever
 * they made, and has no deadline and nothing to lose.
 */
export function ReportProgress({ progress }: { progress: Progress & { stage: ProgressStage } }) {
  if (progress.stage === "ready") {
    return (
      <p className="text-sm text-zinc-700 dark:text-zinc-300">
        Your pattern report is ready.{" "}
        <Link href="/insights" className="font-medium text-primary hover:underline">
          Open it
        </Link>
      </p>
    );
  }
  const sentence = progressSentence(progress.closed);
  const note = progressNote(progress);
  return (
    <div className="flex max-w-xl flex-col gap-2">
      <p className="text-sm text-zinc-700 dark:text-zinc-300">{sentence}</p>
      <div
        role="progressbar"
        aria-label="Closed trades logged toward your first pattern report"
        aria-valuemin={0}
        aria-valuemax={REPORT_TRADES}
        aria-valuenow={progress.closed}
        aria-valuetext={sentence}
        className="h-1.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800"
      >
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-500 motion-reduce:transition-none"
          style={{ width: `${(progress.closed / REPORT_TRADES) * 100}%` }}
        />
      </div>
      {note && <p className="text-sm text-zinc-500 dark:text-zinc-400">{note}</p>}
    </div>
  );
}
