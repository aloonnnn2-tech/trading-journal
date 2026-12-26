import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAllRows } from "@/lib/supabase/fetch-all";
import { computeDerivedFields } from "./compute";
import { settleLots } from "./lots";
import { settleClosedResult } from "./result";
import type { EditableCoreField, PartialExit, Trade, TradeCoreFields } from "./types";
import { partialExitsProblem, readPartialExits, sortSales } from "./partial-exits";
import type { StreakTrade } from "./streak";
import { listCommissionRules } from "@/lib/commissions/queries";
import { resolveCommission } from "@/lib/commissions/calculate";
import { findConflicts, type ConflictField, type TradePatch } from "./conflicts";

// "Column doesn't exist": PGRST204 is what PostgREST returns for an unknown
// column in a write payload, 42703 is raw Postgres's undefined_column.
const MISSING_COLUMN_CODES = new Set(["PGRST204", "42703"]);
const isMissingColumn = (error: { code?: string }) => MISSING_COLUMN_CODES.has(error.code ?? "");

// fetchAllRows: this backs the export routes, whose whole promise is "all
// my data" -- PostgREST's silent 1,000-row cap would otherwise quietly drop
// the oldest trades from a backup with no error anywhere.
export async function listTrades(supabase: SupabaseClient): Promise<Trade[]> {
  const data = await fetchAllRows<Trade>((from, to) =>
    supabase
      .from("trades")
      .select("*")
      .order("created_at", { ascending: false })
      .order("id", { ascending: true })
      .range(from, to),
  );
  return data;
}

export async function getTrade(supabase: SupabaseClient, id: string): Promise<Trade | null> {
  const { data, error } = await supabase.from("trades").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  return data as Trade | null;
}

// Position size starts blank: it used to be prefilled with the account's free
// cash, which read as a size the user had chosen.
export async function createBlankTrade(
  supabase: SupabaseClient,
  userId: string,
): Promise<Trade> {
  const { data, error } = await supabase
    .from("trades")
    .insert({
      user_id: userId,
      mode: "trade",
      ticker: "",
      status: "pending",
      result: "open",
      custom_fields: {},
      strategy_field_values: {},
    })
    .select()
    .single();

  if (error) throw error;
  return data as Trade;
}

// Merges core column changes + custom_fields changes, recomputes the
// derived P/L columns from the resulting row, and writes everything in
// one update. Caller is responsible for validating customFields against
// buildCustomFieldsSchema(...) before calling this.
/**
 * The update is a read, a merge in code, and a write -- so two saves landing
 * together (two tabs, autosave and the background order check) could each
 * merge into the same old row, and the second write would silently drop the
 * first one's custom-field values. Each write is now conditional on the row
 * being exactly as it was read (updated_at, bumped by a trigger on every
 * write); if it moved, read it again and merge again. A few rounds is plenty:
 * a trade is edited by one person.
 */
const UPDATE_ATTEMPTS = 4;

export class TradeConflictError extends Error {
  constructor(
    readonly fields: ConflictField[],
    readonly current: Trade,
  ) {
    super("Trade changed elsewhere");
    this.name = "TradeConflictError";
  }
}

/** The change would leave the trade's partial sells impossible (more sold
 *  than held, a sale before the entry...). The message is for the user. */
export class PartialExitsError extends Error {
  constructor(
    message: string,
    /** The edited core fields the sales were checked against (none when the
     *  change was to the sales themselves), so the trade page can set those
     *  aside and still save the rest. See save-refusal.ts. */
    readonly fields: string[] = [],
  ) {
    super(message);
    this.name = "PartialExitsError";
  }
}

// Edits that can make existing sales impossible, so they are checked again.
const SALE_SENSITIVE_FIELDS = ["mode", "status", "entry_price", "shares", "lots", "contract_size", "ticker", "entry_date", "exit_date"] as const;

export async function updateTrade(
  supabase: SupabaseClient,
  id: string,
  changes: {
    core?: Partial<Record<EditableCoreField, unknown>>;
    customFields?: Record<string, unknown>;
    strategyFieldValues?: Record<string, Record<string, unknown>>;
    /** Partial sells: given the sales as saved now, the list to save.
     *  Applied to the freshly read row on every attempt, so two sales
     *  logged at once both land. See /api/trades/[id]/partial-exits. */
    partialExits?: (current: PartialExit[]) => PartialExit[];
  },
  options: { base?: TradePatch } = {},
): Promise<Trade> {
  for (let attempt = 1; ; attempt++) {
    const existing = await getTrade(supabase, id);
    if (!existing) throw new Error("Trade not found");

    // Checked against the row as it is now, on every round: a change that
    // lands between rounds is exactly the case this is for.
    if (options.base) {
      const conflicts = findConflicts(
        {
          core: existing as unknown as Record<string, unknown>,
          customFields: existing.custom_fields ?? {},
          strategyFieldValues: existing.strategy_field_values ?? {},
        },
        changes,
        options.base,
      );
      if (conflicts.length > 0) throw new TradeConflictError(conflicts, existing);
    }

    const written = await writeMergedTrade(supabase, id, existing, changes);
    if (written) return written;
    if (attempt >= UPDATE_ATTEMPTS) {
      throw new TradeConflictError([], (await getTrade(supabase, id)) ?? existing);
    }
  }
}

/** The edited fields with lots, contract size and units kept in step. Before
 *  migration 0084 the row has no lots, so they are left out and units alone
 *  are saved. */
function withLots(existing: Trade, core: Partial<Record<EditableCoreField, unknown>> | undefined) {
  if (!core) return core;
  const settled = { ...core, ...settleLots(existing, core) };
  if (!Object.prototype.hasOwnProperty.call(existing, "lots")) {
    delete settled.lots;
    delete settled.contract_size;
  }
  return settled;
}

/** One merge-and-write against `existing`; null when the row moved since it was read. */
async function writeMergedTrade(
  supabase: SupabaseClient,
  id: string,
  existing: Trade,
  requested: Parameters<typeof updateTrade>[2],
): Promise<Trade | null> {
  const changes = { ...requested, core: withLots(existing, requested.core) };

  const currentSales = readPartialExits(existing.partial_exits);
  const nextSales = changes.partialExits ? sortSales(changes.partialExits(currentSales)) : currentSales;
  const mergedCore = { ...existing, ...changes.core, partial_exits: nextSales };
  const saleSensitiveEdits = SALE_SENSITIVE_FIELDS.filter(
    (key) => changes.core != null && Object.prototype.hasOwnProperty.call(changes.core, key),
  );
  const touchesSales = changes.partialExits != null || saleSensitiveEdits.length > 0;
  if (touchesSales && nextSales.length > 0) {
    const problem = partialExitsProblem(mergedCore as unknown as Trade, nextSales);
    if (problem) throw new PartialExitsError(problem, saleSensitiveEdits);
  }
  const mergedCustomFields = changes.customFields
    ? { ...existing.custom_fields, ...changes.customFields }
    : existing.custom_fields;

  // Merge one level deeper than custom_fields -- an incoming update only
  // ever carries the strategies it actually touched, so other strategies'
  // values (and other fields within the same strategy) must survive.
  let mergedStrategyFieldValues = existing.strategy_field_values;
  if (changes.strategyFieldValues) {
    mergedStrategyFieldValues = { ...existing.strategy_field_values };
    for (const [strategyId, values] of Object.entries(changes.strategyFieldValues)) {
      mergedStrategyFieldValues[strategyId] = {
        ...(mergedStrategyFieldValues[strategyId] ?? {}),
        ...values,
      };
    }
  }

  // Commission is resolved server-side from the user's rules on every save,
  // so it tracks changes to price/size/status automatically (an open trade
  // that gets closed picks up its exit-side fee without the user doing
  // anything). Two escapes: a trade the user typed a commission on by hand
  // (commission_manual) keeps that number, and a PATCH that sets commission
  // explicitly wins for this write and pins it from then on.
  const merged = mergedCore as unknown as Trade;
  const commissionTouched =
    changes.core != null && Object.prototype.hasOwnProperty.call(changes.core, "commission");
  const rawCommission = merged.commission;
  let commission: number | null =
    rawCommission != null && Number.isFinite(Number(rawCommission)) ? Number(rawCommission) : null;
  let commissionManual = existing.commission_manual;

  // Typing a value pins it. Clearing the field (an explicit null) releases
  // the pin and re-derives from the rules *in this same save* -- otherwise
  // "clear it to go back to automatic" would silently need a second edit
  // before the rule took over again.
  if (commissionTouched && commission != null) {
    commissionManual = true;
  } else if (commissionTouched || !existing.commission_manual) {
    commissionManual = false;
    const rules = await listCommissionRules(supabase);
    commission = resolveCommission(rules, {
      mode: merged.mode,
      asset_type: merged.asset_type,
      market: merged.market,
      status: merged.status,
      direction: merged.direction,
      entry_price: merged.entry_price,
      exit_price: merged.exit_price,
      shares: merged.shares,
      ticker: merged.ticker,
      lots: merged.lots,
      order_type: merged.order_type,
      commission_rule_id: merged.commission_rule_id ?? null,
      partial_exits: merged.partial_exits,
    });
  }

  const derived = computeDerivedFields({
    ...(mergedCore as unknown as TradeCoreFields),
    commission,
  });

  const basePayload: Record<string, unknown> = {
    ...(changes.core ?? {}),
    custom_fields: mergedCustomFields,
    strategy_field_values: mergedStrategyFieldValues,
    ...(changes.partialExits ? { partial_exits: nextSales } : {}),
    ...derived,
  };
  // `commission` can arrive via changes.core (it's an editable core field).
  // Drop it here and re-add the *resolved* value below, so the manual-vs-rule
  // decision above is the single source of truth for what gets written.
  delete basePayload.commission;

  // If this write closes the trade (or the trade is already closed), the
  // commission-net `dollar_pl` we just computed decides `result`, even over a
  // value sent with this save: the page shows it as calculated, not as a
  // choice. With no P/L to go by, the user's choice (just made, or already on
  // the row) is kept. See settleClosedResult. This also covers auto-execute
  // from the browser, which doesn't know the net P&L at decision time.
  const chosenResult = mergedCore.result as Trade["result"];
  if (mergedCore.status === "closed") {
    basePayload.result = settleClosedResult(derived.dollar_pl, chosenResult, mergedCore);
  }

  const write = () =>
    supabase
      .from("trades")
      .update({ ...basePayload, commission, commission_manual: commissionManual })
      .eq("id", id)
      // Only if nobody wrote since `existing` was read; otherwise no row
      // matches, data is null, and updateTrade merges again.
      .eq("updated_at", existing.updated_at)
      .select()
      .maybeSingle();
  let { data, error } = await write();
  // 0085 not applied yet: save everything else rather than refuse the edit.
  if (error && isMissingColumn(error) && "rules_followed" in basePayload) {
    delete basePayload.rules_followed;
    ({ data, error } = await write());
  }

  if (!error) return (data as Trade | null) ?? null;

  // Migration 0022 (which adds the commission columns) is applied by hand in
  // the Supabase SQL editor, so there's a window where this code is live and
  // those columns don't exist yet. Editing a trade is core functionality and
  // must not break during it -- retry without the commission columns, with
  // P&L recomputed gross to stay consistent with a fee that isn't stored.
  if (!isMissingColumn(error)) throw error;

  // `result` isn't part of DerivedFields, so re-spreading a gross recompute
  // over basePayload would leave the commission-net `result` decided above
  // sitting next to a newly gross-recomputed dollar_pl -- exactly the
  // closed/open-badge-style contradiction this function exists to prevent
  // (e.g. a thin win that fees turned into a loss keeps "loss" here next
  // to a positive gross P&L). Mirrors restoreTradeVersion's equivalent
  // fallback in history.ts: re-derive result from the gross value actually
  // being persisted, by the same rule as the primary path above.
  const grossDerived = computeDerivedFields({
    ...(mergedCore as unknown as TradeCoreFields),
    commission: null,
  });
  const retry = await supabase
    .from("trades")
    .update({
      ...basePayload,
      ...grossDerived,
      ...(mergedCore.status === "closed"
        ? { result: settleClosedResult(grossDerived.dollar_pl, chosenResult, mergedCore) }
        : {}),
    })
    .eq("id", id)
    .eq("updated_at", existing.updated_at)
    .select()
    .maybeSingle();

  if (retry.error) throw retry.error;
  return (retry.data as Trade | null) ?? null;
}

// Returns whether a row was actually deleted, so the route can 404 rather
// than report success for an id that didn't exist (or belonged to another
// user and was silently filtered out by RLS).
export async function deleteTrade(supabase: SupabaseClient, id: string): Promise<boolean> {
  const { data, error } = await supabase.from("trades").delete().eq("id", id).select("id");
  if (error) throw error;
  return (data?.length ?? 0) > 0;
}

export async function duplicateTrade(supabase: SupabaseClient, id: string): Promise<Trade> {
  const existing = await getTrade(supabase, id);
  if (!existing) throw new Error("Trade not found");

  const {
    id: _id,
    created_at: _createdAt,
    updated_at: _updatedAt,
    ...rest
  } = existing;

  const { data, error } = await supabase
    .from("trades")
    .insert({
      ...rest,
      status: "pending",
      result: "open",
      // A duplicate is forced back to "pending" -- a trade that, per its own
      // new status, hasn't happened yet -- so nothing exit-dependent should
      // survive the copy. Without this, the source trade's real exit price,
      // commission, and every derived P&L figure carried over verbatim onto
      // a trade the user just told the app is still unopened.
      // Nor the entry DATE: the copy is a new order that hasn't filled.
      // Carrying the source's date put the chart's Entry on the old trade's
      // day, where the new fill price never traded ("Entry is outside the
      // range", 2026-10-17). The fill stamps the real one.
      entry_date: null,
      exit_price: null,
      exit_date: null,
      commission: null,
      commission_manual: false,
      // A copy is the user's own trade, even of a demo one, so it survives
      // the switch to their own journal (0082).
      ...(Object.prototype.hasOwnProperty.call(rest, "is_demo") ? { is_demo: false } : {}),
      // Whether the rules were followed is about the original (0085).
      ...(Object.prototype.hasOwnProperty.call(rest, "rules_followed") ? { rules_followed: null } : {}),
      // Nor the sales (0079), when the column exists to carry any.
      ...(Object.prototype.hasOwnProperty.call(rest, "partial_exits") ? { partial_exits: [] } : {}),
      dollar_pl: null,
      percent_return: null,
      r_multiple: null,
      risk_reward_ratio: null,
    })
    .select()
    .single();

  if (error) throw error;
  return data as Trade;
}

export type TradeSortField = "created_at" | "entry_date" | "exit_date" | "ticker" | "dollar_pl";

const VALID_SORT_FIELDS = new Set<string>(["created_at", "entry_date", "exit_date", "ticker", "dollar_pl"]);

// Every generated link on /trades uses a value from this set, so this only
// ever matters for a hand-edited or stale bookmarked URL -- but an
// unvalidated value passed straight to .order() previously 500'd the whole
// page instead of just falling back to the default sort.
export function toTradeSortField(value: unknown): TradeSortField {
  return typeof value === "string" && VALID_SORT_FIELDS.has(value) ? (value as TradeSortField) : "created_at";
}

export interface TradeListFilters {
  search?: string;
  status?: Trade["status"];
  folderId?: string;
  strategyId?: string;
  market?: string;
  /** Exact match on the `direction` column. Added so Find My Edge can link a
   *  long/short segment to the trades behind it. */
  direction?: string;
  /** An order_type value, or "unset" for trades with none recorded. */
  orderType?: string;
  plMin?: number;
  plMax?: number;
  /** Inclusive bounds on risk_percent, for drilling into a risk band. */
  riskMin?: number;
  riskMax?: number;
  emotion?: string;
  customField?: { key: string; value: string };
  sortBy?: TradeSortField;
  sortDir?: "asc" | "desc";
  page?: number;
  pageSize?: number;
}

const EMOTION_FIELD_KEYS = ["emotion_before", "emotion_during", "emotion_after"];

// PostgREST's `.or()` syntax splits its argument on commas between
// conditions, so a value containing a comma (an emotion tag can be any
// free text the user typed on the Emotions page) needs to be wrapped in
// double quotes -- with any embedded double quotes escaped -- to be safely
// treated as one literal token. Backslashes must be escaped first: the
// value here is already a JSON.stringify() result, which backslash-escapes
// its own embedded quotes, and escaping quotes before backslashes would
// double-escape those, corrupting the token.
function quoteOrValue(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

// The list's filters, applied to a trades query. Shared by the list itself
// (listTradesPage) and the summary strip above it (listFilteredClosedTrades),
// so the strip can never describe a different set of trades from the table
// under it (Phase 4B of docs/design-audit.md).
//
// Ticker/company search relies on the pg_trgm GIN indexes (migration 0005);
// status filtering relies on the (user_id, status) btree index from migration
// 0001; folder/strategy filtering uses an inner join against the respective
// link table rather than fetching every trade and filtering in JS.
function filteredTradesQuery(
  supabase: SupabaseClient,
  filters: TradeListFilters,
  columns: string,
  options?: { count: "exact" },
) {
  const embeds: string[] = [];
  if (filters.folderId) embeds.push("trade_folders!inner(folder_id)");
  if (filters.strategyId) embeds.push("trade_strategies!inner(strategy_id)");
  let query = supabase
    .from("trades")
    .select(embeds.length > 0 ? `${columns}, ${embeds.join(", ")}` : columns, options);

  if (filters.status) query = query.eq("status", filters.status);
  if (filters.direction) query = query.eq("direction", filters.direction);
  if (filters.orderType === "unset") query = query.is("order_type", null);
  else if (filters.orderType) query = query.eq("order_type", filters.orderType);
  // Bounds are applied independently so a half-open band ("1% or more") works
  // without inventing an upper limit the user never asked for.
  if (filters.riskMin !== undefined) query = query.gte("risk_percent", filters.riskMin);
  if (filters.riskMax !== undefined) query = query.lt("risk_percent", filters.riskMax);
  if (filters.folderId) query = query.eq("trade_folders.folder_id", filters.folderId);
  if (filters.strategyId) query = query.eq("trade_strategies.strategy_id", filters.strategyId);
  if (filters.search) {
    // Strip LIKE wildcards so a typed % or _ is searched for literally
    // rather than silently widening the match to any run of characters.
    const term = filters.search.replace(/[%_]/g, "");
    // Quote the pattern rather than trusting the raw term. or() is the one
    // place in this file that takes filter *syntax* instead of a value, and
    // PostgREST parses that syntax before any value is bound: commas split
    // conditions and parentheses group them, so a search for "ABC)" or
    // "A,B" was parsed as filter structure rather than as the text being
    // searched -- breaking the query outright at best. quoteOrValue wraps
    // the whole pattern in double quotes and escapes what would end them,
    // which is what makes the term a single literal token. The surrounding
    // % stay wildcards: quoting governs the filter grammar, not LIKE.
    const pattern = quoteOrValue(`%${term}%`);
    query = query.or(`ticker.ilike.${pattern},company_name.ilike.${pattern}`);
  }
  if (filters.market) query = query.eq("market", filters.market);
  if (filters.plMin != null) query = query.gte("dollar_pl", filters.plMin);
  if (filters.plMax != null) query = query.lte("dollar_pl", filters.plMax);
  if (filters.emotion) {
    // Emotion fields are stored as tag-type custom fields (string arrays),
    // one per before/during/after slot -- a trade matches if any slot
    // contains the requested emotion.
    const value = quoteOrValue(JSON.stringify([filters.emotion]));
    query = query.or(
      EMOTION_FIELD_KEYS.map((key) => `custom_fields->${key}.cs.${value}`).join(","),
    );
  }
  if (filters.customField) {
    query = query.contains("custom_fields", { [filters.customField.key]: filters.customField.value });
  }
  return query;
}

// Server-side filtered/sorted/paginated trade list -- the query that
// scales to 100k+ trades.
export async function listTradesPage(
  supabase: SupabaseClient,
  filters: TradeListFilters,
): Promise<{ trades: Trade[]; total: number }> {
  const page = filters.page ?? 1;
  const pageSize = filters.pageSize ?? 50;
  const sortBy = filters.sortBy ?? "created_at";
  const sortDir = filters.sortDir ?? "desc";

  const query = filteredTradesQuery(supabase, filters, "*", { count: "exact" })
    .order(sortBy, { ascending: sortDir === "asc", nullsFirst: false })
    .range((page - 1) * pageSize, page * pageSize - 1);

  const { data, error, count } = await query;
  if (error) throw error;
  return { trades: data as unknown as Trade[], total: count ?? 0 };
}

/** The columns the summary strip's stats read. */
export interface SummaryTrade {
  id: string;
  dollar_pl: number | null;
  r_multiple: number | null;
  entry_date: string | null;
  exit_date: string | null;
}

/**
 * Every closed trade matching the list's filters, across all pages -- what
 * the summary strip above the trade table summarises. "Closed" is
 * getAnalyticsSummary's definition exactly (status closed, an exit date, not
 * investment mode), so with no filters the strip and /analytics agree.
 * Page and sort are ignored: the strip describes the filtered set, not the
 * 50 rows on screen. Paged past PostgREST's silent 1,000-row cap.
 */
export async function listFilteredClosedTrades(
  supabase: SupabaseClient,
  filters: TradeListFilters,
): Promise<SummaryTrade[]> {
  // The cast: supabase-js can't parse a select list passed through a
  // function parameter, so it types the rows as a parse error. The columns
  // are fixed here and mapped field by field below.
  const data = await fetchAllRows<Record<string, unknown>>((from, to) =>
    (filteredTradesQuery(supabase, filters, "id, dollar_pl, r_multiple, entry_date, exit_date")
      .eq("status", "closed")
      .not("exit_date", "is", null)
      .neq("mode", "investment")
      // Chronological, with an id tiebreaker so pages can't repeat or skip
      // rows -- and so any order-dependent figure walks the trades in order.
      .order("exit_date", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to)) as unknown as PromiseLike<{
      data: Record<string, unknown>[] | null;
      error: { message?: string; code?: string } | null;
    }>,
  );
  return data.map((row) => ({
    id: row.id as string,
    dollar_pl: row.dollar_pl as number | null,
    r_multiple: row.r_multiple as number | null,
    entry_date: row.entry_date as string | null,
    exit_date: row.exit_date as string | null,
  }));
}

export async function getStatusCounts(
  supabase: SupabaseClient,
): Promise<{ all: number; pending: number; open: number; closed: number; expired: number }> {
  const base = () => supabase.from("trades").select("*", { count: "exact", head: true });

  const [all, pending, open, closed, expired] = await Promise.all([
    base(),
    base().eq("status", "pending"),
    base().eq("status", "open"),
    base().eq("status", "closed"),
    base().eq("status", "expired"),
  ]);

  return {
    all: all.count ?? 0,
    pending: pending.count ?? 0,
    open: open.count ?? 0,
    closed: closed.count ?? 0,
    expired: expired.count ?? 0,
  };
}

// Narrow row shape for the "needs attention" streak (dashboard) -- only
// the columns getMissingFields() reads, not custom_fields/notes, and
// bounded to the last year so the query can't grow unbounded over years
// of usage.
export async function listTradesForStreak(supabase: SupabaseClient): Promise<StreakTrade[]> {
  const since = new Date();
  since.setUTCDate(since.getUTCDate() - 400);

  // Date-bounded but not count-bounded: an active tracker can log more than
  // 1,000 trades in 400 days, and the silent page cap would then compute the
  // streak over a truncated window.
  const load = (columns: string) =>
    fetchAllRows<StreakTrade>((from, to) =>
      supabase
        .from("trades")
        .select(columns)
        .gte("created_at", since.toISOString())
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to) as unknown as PromiseLike<{ data: StreakTrade[] | null; error: { code?: string } | null }>,
    );
  const columns =
    "id, mode, status, created_at, ticker, direction, entry_price, exit_price, stop_loss, entry_date, exit_date, dollar_amount, shares, position_size";
  // With lots, so a forex trade is judged as its own page judges it. Before
  // migration 0084 there are none.
  try {
    return await load(`${columns}, lots`);
  } catch (error) {
    if (!isMissingColumn(error as { code?: string })) throw error;
    return load(columns);
  }
}

// Distinct emotion values, for populating the emotion filter dropdown on
// the trades list. (Strategy tags used to come from this same query --
// they're now real rows in `strategies`, see lib/strategies/queries.ts.)
//
// Selects the three emotion keys out of the jsonb column server-side
// rather than `select("custom_fields")`. This runs on *every* /trades page
// view just to populate one dropdown, and custom_fields holds every note
// the user has ever written on a trade -- pulling the whole column meant
// shipping the user's entire notes corpus over the wire (and into server
// memory) on each page load. PostgREST's `->` operator projects the keys
// we actually need, so the payload is now a few short string arrays per
// row instead of the full document.
export async function listDistinctEmotions(supabase: SupabaseClient): Promise<string[]> {
  const { data, error } = await supabase
    .from("trades")
    .select(EMOTION_FIELD_KEYS.map((key) => `${key}:custom_fields->${key}`).join(", "));
  if (error) throw error;

  const emotions = new Set<string>();
  for (const row of data as unknown as Record<string, unknown>[]) {
    for (const key of EMOTION_FIELD_KEYS) {
      const value = row[key];
      if (Array.isArray(value)) {
        for (const emotion of value) {
          if (typeof emotion === "string" && emotion.trim() !== "") emotions.add(emotion);
        }
      }
    }
  }
  return Array.from(emotions).sort();
}

export async function listDistinctMarkets(supabase: SupabaseClient): Promise<string[]> {
  const { data, error } = await supabase
    .from("trades")
    .select("market")
    .not("market", "is", null);
  if (error) throw error;

  const markets = new Set<string>();
  for (const row of data as { market: string | null }[]) {
    if (row.market) markets.add(row.market);
  }
  return Array.from(markets).sort();
}
