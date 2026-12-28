import type { Metadata } from "next";
import { FlaskConical } from "lucide-react";
import { PatternReportView } from "@/app/insights/pattern-report";
import { Num } from "@/components/ui/Num";
import { Page } from "@/components/ui/Page";
import { Pane } from "@/components/ui/Pane";
import { formatR } from "@/lib/format/figure";
import { formatMoney } from "@/lib/format/money";
import { buildPatternReport } from "@/lib/pattern-report/report";
import { SAMPLE_TRADES, sampleReportTrades, sampleResult } from "@/lib/sample-report/trades";
import { requireUserId } from "@/lib/supabase/auth";
import { ClearSample } from "./clear-sample";

export const metadata: Metadata = { title: "Sample report" };

const day = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const TH = "px-3 py-2 text-left font-medium first:pl-4 last:pr-4 sm:first:pl-5 sm:last:pr-5";
const TD = "whitespace-nowrap px-3 py-2 first:pl-4 last:pr-4 sm:first:pl-5 sm:last:pr-5";

/** A finished pattern report, before the user has logged anything. Built
 *  from lib/sample-report alone: it reads and writes nothing of theirs. */
export default async function SampleReportPage() {
  await requireUserId("/sample-report");
  const report = buildPatternReport(sampleReportTrades());

  return (
    <Page title="Sample report">
      <div
        role="note"
        className="flex flex-col gap-3 border-b border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-900 dark:text-amber-200 sm:flex-row sm:items-center sm:justify-between sm:px-5"
      >
        <p className="flex items-start gap-2">
          <FlaskConical className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>
            <strong className="font-semibold">You&apos;re looking at sample trades.</strong> They&apos;re made up, prices
            included, and they aren&apos;t in your journal. Ten closed trades of your own give you this report.
          </span>
        </p>
        <div className="shrink-0">
          <ClearSample />
        </div>
      </div>

      <PatternReportView report={report} sample />

      <Pane title={`The ${SAMPLE_TRADES.length} sample trades`} flush>
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm text-zinc-700 dark:text-zinc-300">
            <thead className="border-b border-subtle text-[13px] text-zinc-500 dark:text-zinc-400">
              <tr>
                <th className={TH}>Ticker</th>
                <th className={TH}>Side</th>
                <th className={TH}>Setup</th>
                <th className={TH}>Held</th>
                <th className={`${TH} !text-right`}>Entry</th>
                <th className={`${TH} !text-right`}>Exit</th>
                <th className={`${TH} !text-right`}>P/L</th>
                <th className={`${TH} !text-right`}>R</th>
                <th className={TH}>Rules</th>
              </tr>
            </thead>
            <tbody>
              {SAMPLE_TRADES.map((t) => {
                const { dollar_pl, r_multiple } = sampleResult(t);
                return (
                  <tr key={t.id} className="border-b border-subtle last:border-0">
                    <td className={`${TD} font-medium text-zinc-900 dark:text-zinc-50`}>
                      {t.ticker}
                      <span className="ml-2 rounded bg-amber-500/10 px-1.5 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                        Sample
                      </span>
                    </td>
                    <td className={TD}>{t.direction === "long" ? "Long" : "Short"}</td>
                    <td className={TD}>{t.setup}</td>
                    <td className={TD}>
                      {day.format(new Date(t.entryDate))} to {day.format(new Date(t.exitDate))}
                    </td>
                    <td className={`${TD} text-right`}>
                      <Num>{t.entry.toFixed(2)}</Num>
                    </td>
                    <td className={`${TD} text-right`}>
                      <Num>{t.exit.toFixed(2)}</Num>
                    </td>
                    <td className={`${TD} text-right`}>
                      <Num signed>{formatMoney(dollar_pl, { sign: "always" })}</Num>
                    </td>
                    <td className={`${TD} text-right`}>
                      <Num signed>{formatR(r_multiple)}</Num>
                    </td>
                    <td className={TD}>{t.mistake ?? "Followed"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Pane>
    </Page>
  );
}
