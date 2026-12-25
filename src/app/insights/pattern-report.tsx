import Link from "next/link";
import type { ReactNode } from "react";
import { Num } from "@/components/ui/Num";
import { Pane, PaneBody } from "@/components/ui/Pane";
import { countOf } from "@/lib/format/count";
import { formatR } from "@/lib/format/figure";
import { formatMoney } from "@/lib/format/money";
import {
  EARLY_READ_UNDER,
  PATTERN_MIN_TRADES,
  type MistakeFinding,
  type PatternReport as Report,
  type RulesFinding,
  type SetupFinding,
} from "@/lib/pattern-report/report";
import { getPatternReport, getPatternReportSeenAt } from "@/lib/pattern-report/queries";
import { REPORT_TRADES } from "@/lib/trades/backfill";
import type { SupabaseClient } from "@supabase/supabase-js";
import { ReportSeen } from "./report-seen";

// The free pattern report at the top of /insights. The findings come from
// lib/pattern-report; this file only words them. A mistake is worded as "the
// trades it was on lost", never "it cost you": see mistake-tracker.tsx.

const LINK = "font-medium text-primary hover:underline";

/** How much weight a finding can bear, always said. */
function Basis({ trades, children }: { trades: number; children: ReactNode }) {
  return (
    <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
      {children}
      {trades < EARLY_READ_UNDER && <> Early read.</>}
    </p>
  );
}

function Finding({ label, title, children }: { label: string; title: ReactNode; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <h3 className="text-[13px] text-zinc-500 dark:text-zinc-400">{label}</h3>
      <p className="mt-1 text-xl font-semibold leading-snug tracking-tight break-words text-zinc-900 dark:text-zinc-50">
        {title}
      </p>
      {children}
    </div>
  );
}

const Say = ({ children }: { children: ReactNode }) => (
  <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">{children}</p>
);

function Setup({ finding }: { finding: SetupFinding }) {
  const label = "Best setup";
  if (finding.kind === "untagged") {
    return (
      <Finding label={label} title="No setups added yet">
        <Say>
          Open a trade and choose its strategy. {PATTERN_MIN_TRADES} trades with the same one are enough to appear
          here. <Link href="/trades?status=closed" className={LINK}>Your closed trades</Link>
        </Say>
      </Finding>
    );
  }
  if (finding.kind === "too_few") {
    return (
      <Finding label={label} title="Not enough trades with one setup">
        <Say>
          {finding.name} is closest, with {countOf(finding.trades, "trade")}. A setup needs {PATTERN_MIN_TRADES} to be
          compared.
        </Say>
      </Finding>
    );
  }
  const { setup, unit, compared } = finding;
  const average = unit === "r" ? formatR(setup.average) : formatMoney(setup.average, { sign: "always" });
  return (
    <Finding label={label} title={finding.kind === "best" ? setup.name : "No setup is ahead yet"}>
      <Say>
        {finding.kind === "none_ahead" && <>{setup.name} is closest: </>}
        <Num signed>{average}</Num> per trade on average.
      </Say>
      <Basis trades={setup.averagedOver}>
        {countOf(setup.trades, "trade")}, {countOf(setup.wins, "winner")}
        {setup.averagedOver < setup.trades && <> (average from the {setup.averagedOver} with a stop)</>}.
        {compared === 1 && <> The only setup with {PATTERN_MIN_TRADES} or more trades so far.</>}
      </Basis>
      {setup.url && (
        <Link href={setup.url} className={`mt-1 inline-block text-sm ${LINK}`}>
          See the trades
        </Link>
      )}
    </Finding>
  );
}

function Mistake({ finding }: { finding: MistakeFinding }) {
  const label = "Most costly mistake";
  if (finding.kind === "none_recorded") {
    return (
      <Finding label={label} title="No mistakes recorded">
        <Say>
          When a trade goes off plan, answer &quot;Followed your rules?&quot; with No or pick what went wrong in its
          Mistakes field.
        </Say>
      </Finding>
    );
  }
  if (finding.kind === "none_costly") {
    return (
      <Finding label={label} title="Nothing stands out">
        <Say>No mistake shows up on {PATTERN_MIN_TRADES} or more trades that lost money overall.</Say>
      </Finding>
    );
  }
  return (
    <Finding label={label} title={finding.label}>
      <Say>
        Trades with this mistake made <Num signed>{formatMoney(finding.totalPL, { sign: "always" })}</Num> in total.
      </Say>
      <Basis trades={finding.trades}>{countOf(finding.trades, "trade")}.</Basis>
    </Finding>
  );
}

function Rules({ finding, closedTrades }: { finding: RulesFinding; closedTrades: number }) {
  const label = "Rules followed";
  if (finding.kind === "not_judged") {
    return (
      <Finding label={label} title="Not answered yet">
        <Say>
          Answer &quot;Followed your rules?&quot; on a closed trade, or{" "}
          <Link href="/strategies" className={LINK}>
            save your rules
          </Link>{" "}
          and the app checks what it can.
        </Say>
      </Finding>
    );
  }
  return (
    <Finding label={label} title={<Num>{`${Math.round(finding.rate * 100)}%`}</Num>}>
      <Say>
        You followed your rules on {finding.followed} of {countOf(finding.judged, "trade")}.
      </Say>
      <Basis trades={finding.judged}>
        {finding.judged < closedTrades
          ? `${finding.judged} of ${closedTrades} closed trades have an answer or a rule the app could check.`
          : "Every closed trade counted."}
      </Basis>
    </Finding>
  );
}

export function PatternReportView({ report, firstTime = false }: { report: Report; firstTime?: boolean }) {
  if (!report.unlocked) {
    return (
      <PaneBody data-tour-id="pattern-report">
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Your first pattern report opens at {REPORT_TRADES} closed trades. You have {report.closedTrades}.{" "}
          <Link href="/trades" className={LINK}>
            Go to your trades
          </Link>
        </p>
      </PaneBody>
    );
  }
  return (
    <section data-tour-id="pattern-report" data-shot="patterns">
      {firstTime && <ReportSeen trades={report.closedTrades} />}
      <Pane
        title="Your pattern report"
        description={
          <>
            Built from your {countOf(report.closedTrades, "closed trade")}. A setup or a mistake needs{" "}
            {PATTERN_MIN_TRADES} trades to be named here. Anything resting on fewer than {EARLY_READ_UNDER} is an early
            read: treat it as something to watch, not a conclusion.
          </>
        }
      >
        <div className="grid gap-x-10 gap-y-7 md:grid-cols-3">
          <Setup finding={report.setup} />
          <Mistake finding={report.mistake} />
          <Rules finding={report.rules} closedTrades={report.closedTrades} />
        </div>
      </Pane>
    </section>
  );
}

/** Loads and shows it. Behind Suspense: saved rules can wait on prices. */
export async function PatternReport({ supabase, userId }: { supabase: SupabaseClient; userId: string }) {
  const [report, seenAt] = await Promise.all([
    getPatternReport(supabase, userId),
    getPatternReportSeenAt(supabase, userId),
  ]);
  return <PatternReportView report={report} firstTime={seenAt === null} />;
}
