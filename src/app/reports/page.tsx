import { Page } from "@/components/ui/Page";
import { LedgerSection } from "@/components/ui/Ledger";
import { Suspense } from "react";
import { createClient } from "@/lib/supabase/server";
import { requireUserId } from "@/lib/supabase/auth";
import { getUserSettings } from "@/lib/settings/queries";
import { isPaidUser } from "@/lib/settings/plan";
import { buildTradingReport, resolveReportPeriod, REPORT_PRESETS, type ReportPreset } from "@/lib/report/build";
import { ReportView } from "./report-view";
import { loadPeriodRuleAdherence } from "@/lib/overall-rules/load";

import { SeePlansButton } from "@/components/plans/SeePlansButton";
function isPreset(value: string | undefined): value is ReportPreset {
  return value !== undefined && (REPORT_PRESETS as readonly string[]).includes(value);
}

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ preset?: string; from?: string; to?: string }>;
}) {
  const params = await searchParams;
  const userId = await requireUserId();
  const supabase = await createClient();
  const settings = await getUserSettings(supabase, userId);

  if (!isPaidUser(settings)) {
    return (
      <Page title="Reports" tourId="tour-reports" description="Your month as a document you can keep or share.">
        <LedgerSection title="This is a paid-plan feature">
          <p className="max-w-2xl text-sm text-zinc-500">
            A printable performance report for any period: headline figures, best and worst
            strategy, most frequent mistake, best and worst trade, and your risk profile. Every
            number computed by the app from your own trades. No API key needed.
          </p>
          <SeePlansButton feature="reports" />
        </LedgerSection>
      </Page>
    );
  }

  const preset: ReportPreset = isPreset(params.preset) ? params.preset : "last_month";
  const period = resolveReportPeriod(
    preset,
    settings.timezone,
    params.from && params.to ? { startDate: params.from, endDate: params.to } : undefined,
  );

  // Degrades rather than breaking: the report reads several hand-applied
  // migrations, and a pending one must not take the page down.
  const [report, rules] = period
    ? await Promise.all([
        buildTradingReport(supabase, period, settings.timezone).catch(() => null),
        // The overall rules (0081) for the same window, prices checked for at
        // most a few seconds. Absent before the migration or with no rules.
        loadPeriodRuleAdherence(
          supabase,
          userId,
          { start: period.startIso, end: period.endIso },
          { maxSymbols: 15, waitMs: 5_000 },
        ).catch(() => null),
      ])
    : [null, null];

  return (
    <Page
      title="Reports"
      tourId="tour-reports"
      description="Every figure is computed by the app from your closed trades. Nothing here is written by a model."
      className="print:max-w-none print:p-0"
    >

      {/* useSearchParams needs a Suspense boundary in a server-rendered page. */}
      <Suspense fallback={<p className="text-sm text-zinc-500">Loading…</p>}>
        <ReportView report={report} preset={preset} ruleAdherence={rules?.adherence ?? null} />
      </Suspense>
    </Page>
  );
}
