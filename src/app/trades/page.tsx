import { PaneBody } from "@/components/ui/Pane";
import { Page } from "@/components/ui/Page";
import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requireUserId } from "@/lib/supabase/auth";
import { takeDueMonthlyCosts } from "@/lib/monthly-costs/queries";
import { listFolders } from "@/lib/folders/queries";
import { listFieldDefinitions } from "@/lib/fields/definitions";
import {
  getStatusCounts,
  listDistinctEmotions,
  listDistinctMarkets,
  listFilteredClosedTrades,
  listTradesPage,
  toTradeSortField,
  type TradeListFilters,
} from "@/lib/trades/queries";
import { buildSummaryFigures } from "@/lib/trades/summary-strip";
import { getShowTradeSummary } from "@/lib/settings/trade-summary";
import { listAllTradeStrategyLinks, listStrategies } from "@/lib/strategies/queries";
import { getAccountBalance } from "@/lib/account/queries";
import type { Trade } from "@/lib/trades/types";
import { ORDER_TYPE_LABELS } from "@/lib/trades/order-labels";
import { tradesHref, type TradesSearchParams } from "@/lib/trades/active-filters";
import { AddTradeButton, QuickTradeButton } from "./new-trade-button";
import { OpenScreenshotImport, ScreenshotTradeButton } from "./screenshot-trade-button";
import { TradeFilters } from "./trade-filters";
import { TradeList } from "./trade-list";
import { SummaryStrip } from "./summary-strip";
import { ReportProgress } from "@/components/report-progress";
import { MissingExitDateNotice } from "@/components/missing-exit-date-notice";
import { getReportProgress } from "@/lib/pattern-report/progress";
import { getClosedMissingExitDate } from "@/lib/trades/missing-exit-date";
import { ImportFirstTrade } from "./import-first-trade";
import { Menu, MENU_ITEM } from "@/components/ui/Menu";
import { Num } from "@/components/ui/Num";
import { PendingLinkHint } from "@/components/nav/pending-link-hint";

const PAGE_SIZE = 50;

export default async function TradesPage({
  searchParams,
}: {
  searchParams: Promise<TradesSearchParams>;
}) {
  const params = await searchParams;
  const userId = await requireUserId();
  const supabase = await createClient();
  // Monthly costs (0057) that have come due are taken from cash before
  // the balance is read, so it is right the moment it is shown. Only the cash
  // reads below wait for it; it never throws.
  const monthlyCosts = takeDueMonthlyCosts(supabase, userId);
  // Setup -> Settings can turn the summary strip off (0052). Unknown (0052
  // unapplied, or a failed read) shows it, as before. Off also skips its
  // query, not just its markup.
  const showSummary = getShowTradeSummary(supabase, userId).then((show) => show !== false, () => true);

  // Validated rather than cast. `status` goes straight into .eq("status", …)
  // against a Postgres enum, so ?status=anything-else came back as a 22P02
  // from the database rather than as an empty list.
  const STATUSES: Trade["status"][] = ["pending", "open", "closed", "expired"];
  const requested = params.status as Trade["status"] | undefined;
  const status = requested && STATUSES.includes(requested) ? requested : undefined;
  const sortBy = toTradeSortField(params.sort);
  const sortDir = (params.dir as "asc" | "desc" | undefined) ?? "desc";
  const page = Math.max(1, Number(params.page) || 1);

  const plMin = params.plMin ? Number(params.plMin) : undefined;
  const plMax = params.plMax ? Number(params.plMax) : undefined;
  // Number("") is 0, which would silently filter to "risk >= 0" -- so an
  // absent or unparseable bound stays undefined rather than becoming a filter.
  const riskMin = Number.isFinite(Number(params.riskMin)) && params.riskMin ? Number(params.riskMin) : undefined;
  const riskMax = Number.isFinite(Number(params.riskMax)) && params.riskMax ? Number(params.riskMax) : undefined;

  // One filter set for the table and the summary strip above it, so the
  // strip always describes the trades the table is filtered to.
  const filters: TradeListFilters = {
    search: params.q,
    status,
    folderId: params.folder,
    strategyId: params.strategy,
    market: params.market,
    emotion: params.emotion,
    direction: params.direction,
    orderType: params.orderType && (params.orderType === "unset" || params.orderType in ORDER_TYPE_LABELS) ? params.orderType : undefined,
    plMin,
    plMax,
    riskMin,
    riskMax,
    customField: params.fieldKey && params.fieldValue ? { key: params.fieldKey, value: params.fieldValue } : undefined,
  };

  const [{ trades, total }, summaryTrades, counts, folders, strategies, tradeStrategyLinks, emotions, markets, fieldDefs, account, reportProgress, missingExitDate] =
    await Promise.all([
      listTradesPage(supabase, { ...filters, sortBy, sortDir, page, pageSize: PAGE_SIZE }),
      // Every closed trade matching the filters, across all pages (4B).
      showSummary.then((show) => (show ? listFilteredClosedTrades(supabase, filters) : null)),
      getStatusCounts(supabase),
      listFolders(supabase),
      listStrategies(supabase),
      listAllTradeStrategyLinks(supabase),
      listDistinctEmotions(supabase),
      listDistinctMarkets(supabase),
      listFieldDefinitions(supabase, "trade"),
      monthlyCosts.then(() => getAccountBalance(supabase)),
      getReportProgress(supabase, userId),
      getClosedMissingExitDate(supabase),
    // A failed read must not end the request while a withdrawal is half-written.
    ]).finally(() => monthlyCosts);
  const accountBalance = account.hasTransactions ? account.balance : null;

  const strategyNameById = new Map(strategies.map((s) => [s.id, s.name]));
  const stratNamesByTradeId: Record<string, string[]> = {};
  for (const [tradeId, strategyIds] of Object.entries(tradeStrategyLinks)) {
    stratNamesByTradeId[tradeId] = strategyIds
      .map((id) => strategyNameById.get(id))
      .filter((name): name is string => Boolean(name));
  }

  // Only text/dropdown fields support a simple exact-match filter -- other
  // types (number, checkbox, multi_select, etc.) store non-string values
  // and need dedicated controls this filter doesn't attempt to provide.
  const filterableFields = fieldDefs.filter((f) => f.field_type === "text" || f.field_type === "dropdown");

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const buildHref = (overrides: Partial<TradesSearchParams>) => tradesHref(params, overrides);

  return (
    <Page
      title="Trades"
      tabs={
        <nav aria-label="Status" className="flex w-full gap-5 overflow-x-auto overflow-y-hidden [scrollbar-width:none] sm:w-auto">
        <StatusTab href={buildHref({ status: undefined, page: "1" })} label="All" count={counts.all} active={!status} />
        <StatusTab href={buildHref({ status: "pending", page: "1" })} label="Pending" count={counts.pending} active={status === "pending"} />
        <StatusTab href={buildHref({ status: "open", page: "1" })} label="Open" count={counts.open} active={status === "open"} />
        <StatusTab href={buildHref({ status: "closed", page: "1" })} label="Closed" count={counts.closed} active={status === "closed"} />
        {/* Only once there is one. A tab reading "Expired 0" on every account
            that has never placed a day order is a permanent piece of clutter
            explaining a feature most people will not use. */}
        {counts.expired > 0 && (
          <StatusTab href={buildHref({ status: "expired", page: "1" })} label="Expired" count={counts.expired} active={status === "expired"} />
        )}
      </nav>
      }
      action={
        // Phones add trades, import and export from the tab bar instead.
        <div className="hidden items-center gap-2 sm:flex">
          <Menu label="Import/Export" tourIds={["trades-import", "trades-export"]}>
            <Link href="/trades/import" className={MENU_ITEM}>
              Import trades
            </Link>
            <ExportLinks folderId={params.folder} />
          </Menu>
          <Menu label="Add trade" variant="primary" tourIds={["trades-screenshot"]}>
            <QuickTradeButton accountBalance={accountBalance} asMenuItem />
            <AddTradeButton label="Full form" asMenuItem />
            <ScreenshotTradeButton accountBalance={accountBalance} asMenuItem />
          </Menu>
        </div>
      }
    >
      <OpenScreenshotImport accountBalance={accountBalance} />
      {/* Phase 4D: an empty journal says how to start it. */}
      {counts.all === 0 && (
        <PaneBody>
          <ImportFirstTrade accountBalance={accountBalance} />
        </PaneBody>
      )}
      {counts.all > 0 && reportProgress && (
        <PaneBody className="flex flex-col gap-4">
          <ReportProgress progress={reportProgress} />
          {/* Only here while counting: these trades would, with a date. */}
          {reportProgress.stage === "counting" && <MissingExitDateNotice missing={missingExitDate} />}
        </PaneBody>
      )}


      <PaneBody className="flex flex-col gap-4 !py-3">
      <TradeFilters
        params={params}
        status={status}
        folders={folders}
        strategies={strategies}
        markets={markets}
        emotions={emotions}
        fields={filterableFields}
      />

      {/* Phase 4B: the filtered closed trades at a glance, across all pages. */}
      {summaryTrades && <SummaryStrip figures={buildSummaryFigures(summaryTrades)} />}
      </PaneBody>

      {/* Rows open the trade side panel (Phase 4A) -- see trade-list.tsx. */}
      <div className="flex flex-col">
      <TradeList trades={trades} stratNamesByTradeId={stratNamesByTradeId} />
      </div>

      <div className="flex items-center justify-between px-4 py-3 text-sm text-zinc-500 sm:px-5">
        <span>
          {total === 0 ? "No trades" : `Showing ${(page - 1) * PAGE_SIZE + 1}-${Math.min(page * PAGE_SIZE, total)} of ${total}`}
        </span>
        <div className="flex gap-2">
          <PageLink href={buildHref({ page: String(page - 1) })} disabled={page <= 1}>
            Prev
          </PageLink>
          <span>
            Page {page} of {totalPages}
          </span>
          <PageLink href={buildHref({ page: String(page + 1) })} disabled={page >= totalPages}>
            Next
          </PageLink>
        </div>
      </div>
    </Page>
  );
}

function ExportLinks({ folderId }: { folderId?: string }) {
  const query = folderId ? `&folder=${folderId}` : "";
  return (
    <>
      {[
        ["csv", "CSV"],
        ["xlsx", "Excel"],
        ["json", "JSON"],
      ].map(([format, label]) => (
        <a key={format} href={`/api/trades/export?format=${format}${query}`} className={MENU_ITEM}>
          Export as {label}
        </a>
      ))}
    </>
  );
}

function StatusTab({
  href,
  label,
  count,
  active,
}: {
  href: string;
  label: string;
  count: number;
  active: boolean;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`relative -mb-px flex h-10 items-center gap-1.5 whitespace-nowrap border-b-2 text-[13px] sm:h-12 ${
        active
          ? "border-primary font-medium text-zinc-900 dark:text-zinc-50"
          : "border-transparent text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
      }`}
    >
      {label} <Num className="text-zinc-500">{count}</Num>
      <PendingLinkHint />
    </Link>
  );
}

function PageLink({
  href,
  disabled,
  children,
}: {
  href: string;
  disabled: boolean;
  children: React.ReactNode;
}) {
  if (disabled) {
    return <span className="px-2 py-1 text-zinc-400 dark:text-zinc-700">{children}</span>;
  }
  return (
    <Link href={href} className="relative rounded px-2 py-1 hover:text-zinc-900 dark:hover:text-zinc-100">
      {children}
      <PendingLinkHint />
    </Link>
  );
}
