import { feeView, pricedInUsd } from "@/lib/trades/lots";
import { readPartialExits } from "@/lib/trades/partial-exits";
import type { CommissionRule, FeeComponent, FeeSide } from "./types";

export interface CommissionTradeInput {
  /** "investment" is never charged -- see resolveCommission. */
  mode?: string | null;
  asset_type: string | null;
  market: string | null;
  status: string;
  direction: string | null;
  entry_price: number | null;
  exit_price: number | null;
  shares: number | null;
  /** Sized in lots: fees are per lot, not per unit (feeView). */
  ticker?: string | null;
  lots?: number | null;
  /** For fee lines charged only on some order types. */
  order_type?: string | null;
  /**
   * The fee the user chose on this trade (0056). Set: that fee, whatever the
   * matching would pick. Null/absent: matched automatically as before.
   */
  commission_rule_id?: string | null;
  /** Sales of part of the position (0079): each pays an exit fee, and the
   *  final exit pays only on the shares left. */
  partial_exits?: unknown;
}

export interface CommissionBreakdown {
  /** Fee charged to open the position (0 until the trade is actually open). */
  entryFee: number;
  /** Fee charged to close it (0 until the trade is closed). */
  exitFee: number;
  /** Fees on partial sells: the fee typed on a sale, else the rule's. */
  partialFees: number;
  /** entryFee + partialFees + exitFee -- what to store on trades.commission. */
  total: number;
}

const norm = (value: string | null): string => (value ?? "").trim().toLowerCase();

/**
 * First enabled rule whose scoping matches this trade, by sort_order. A rule
 * with a null asset_type/market matches anything, so a specific "crypto" rule
 * placed above a catch-all wins for crypto trades and the catch-all still
 * covers everything else.
 */
export function matchCommissionRule(
  rules: CommissionRule[],
  trade: Pick<CommissionTradeInput, "asset_type" | "market" | "commission_rule_id">,
): CommissionRule | null {
  // A fee chosen on the trade itself wins over matching -- even one switched
  // off, since switching a fee off is about which trades it picks up, not
  // about undoing an explicit choice. A choice whose fee was deleted falls
  // back to matching (the column is ON DELETE SET NULL anyway).
  if (trade.commission_rule_id) {
    const chosen = rules.find((r) => r.id === trade.commission_rule_id);
    if (chosen) return chosen;
  }
  const assetType = norm(trade.asset_type);
  const market = norm(trade.market);

  const matches = rules
    .filter((rule) => rule.enabled)
    .filter((rule) => {
      if (rule.asset_type != null && norm(rule.asset_type) !== assetType) return false;
      if (rule.market != null && norm(rule.market) !== market) return false;
      return true;
    })
    .sort((a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at));

  return matches[0] ?? null;
}

/** Clamp one side's fee to the rule's optional floor/cap. */
function clampFee(rule: CommissionRule, fee: number): number {
  let result = fee;
  if (rule.min_fee != null && Number.isFinite(rule.min_fee)) result = Math.max(result, Number(rule.min_fee));
  if (rule.max_fee != null && Number.isFinite(rule.max_fee)) result = Math.min(result, Number(rule.max_fee));
  return Math.max(result, 0);
}

/**
 * Fee for a single side (one fill) at `price` for `shares` units. Returns 0
 * when the rule doesn't bill that side, or when the inputs it needs are
 * missing -- an unknown fee is reported as 0 rather than guessed, matching
 * how the rest of this app treats un-computable numbers.
 */
export function sideFee(
  rule: CommissionRule,
  side: "entry" | "exit",
  price: number | null,
  shares: number | null,
  /** Only multi-line rules need it: it decides which fill is the sell. */
  direction: string | null = "long",
  /** The trade's order type (market, limit...), for fee lines charged only on some. */
  orderType: string | null = null,
): number {
  if (rule.components && rule.components.length > 0) {
    return rule.components.reduce((sum, c) => sum + componentFee(c, side, price, shares, direction, orderType), 0);
  }
  if (rule.applies_to !== "both" && rule.applies_to !== side) return 0;

  const amount = Number(rule.amount);
  if (!Number.isFinite(amount)) return 0;

  switch (rule.rule_type) {
    case "flat":
      return clampFee(rule, amount);
    case "per_unit": {
      if (shares == null || !Number.isFinite(shares)) return 0;
      return clampFee(rule, amount * Math.abs(shares));
    }
    case "percent": {
      if (price == null || shares == null || !Number.isFinite(price) || !Number.isFinite(shares)) return 0;
      return clampFee(rule, (amount / 100) * Math.abs(price * shares));
    }
    default:
      return 0;
  }
}

/** Whether a fee line is charged on this fill. A long buys to enter and sells to exit; a short the reverse. */
function chargesOn(lineSide: FeeSide, side: "entry" | "exit", direction: string | null): boolean {
  if (lineSide === "both" || lineSide === side) return true;
  if (lineSide === "entry" || lineSide === "exit") return false;
  const isSell = direction === "short" ? side === "entry" : side === "exit";
  return lineSide === (isSell ? "sell" : "buy");
}

/**
 * Whether a fee line's "only when" holds for this fill. A condition on order
 * type needs the trade to have one: a trade with no order type recorded does
 * not match "market orders only", because claiming it did would be a guess.
 */
function conditionHolds(
  c: FeeComponent,
  price: number | null,
  direction: string | null,
  orderType: string | null,
): boolean {
  const w = c.only_when;
  if (!w) return true;
  if (w.direction && (direction ?? "long") !== w.direction) return false;
  if (w.order_types && w.order_types.length > 0) {
    if (!orderType || !w.order_types.map((o) => o.toLowerCase()).includes(orderType.toLowerCase())) return false;
  }
  if (w.price_below != null && !(price != null && price < w.price_below)) return false;
  if (w.price_at_least != null && !(price != null && price >= w.price_at_least)) return false;
  return true;
}

/**
 * The amount a line charges: its own, or the band the fill falls in. Bands
 * are checked smallest limit first; the first whose limit the fill is within
 * wins, and a band with no limit catches the rest. Without the measure a band
 * needs (no price for a value band), the first band applies.
 */
function tierAmount(c: FeeComponent, value: number | null, shares: number | null): number {
  const tiers = c.tiers?.filter((t) => Number.isFinite(Number(t.amount)));
  if (!tiers || tiers.length === 0) return Number(c.amount);
  const sorted = [...tiers].sort((a, b) => (a.up_to ?? Infinity) - (b.up_to ?? Infinity));
  const measure = c.tier_by === "shares" ? shares : value;
  if (measure == null) return Number(sorted[0].amount);
  const band = sorted.find((t) => t.up_to == null || measure <= Number(t.up_to)) ?? sorted[sorted.length - 1];
  return Number(band.amount);
}

/**
 * One fee line for one fill. Same bases and clamping as a single-line rule,
 * plus an optional cap as a percent of the fill's value -- which is how IBKR
 * states its maximum ("1% of trade value"), and why a fixed dollar cap
 * couldn't express it.
 */
export function componentFee(
  c: FeeComponent,
  side: "entry" | "exit",
  price: number | null,
  shares: number | null,
  direction: string | null = "long",
  /** The trade's order type (market, limit...), for fee lines charged only on some. */
  orderType: string | null = null,
): number {
  if (!chargesOn(c.side, side, direction)) return 0;
  if (!conditionHolds(c, price, direction, orderType)) return 0;
  const hasPrice = price != null && Number.isFinite(price);
  const hasShares = shares != null && Number.isFinite(shares);
  const value = hasPrice && hasShares ? Math.abs(price * shares) : null;
  const amount = tierAmount(c, value, hasShares ? Math.abs(shares) : null);
  if (!Number.isFinite(amount)) return 0;
  // A fee stated in another currency: fixed amounts and limits convert at
  // the stored rate; a percentage is of the trade's own value already.
  const rate = c.currency && c.fx_rate != null && Number.isFinite(c.fx_rate) && c.fx_rate > 0 ? Number(c.fx_rate) : 1;

  let fee: number;
  switch (c.basis) {
    case "flat":
      fee = amount * rate;
      break;
    case "per_unit":
      if (!hasShares) return 0;
      fee = amount * rate * Math.abs(shares);
      break;
    case "percent":
      if (value == null) return 0;
      fee = (amount / 100) * value;
      break;
    default:
      return 0;
  }
  if (c.min_fee != null && Number.isFinite(c.min_fee)) fee = Math.max(fee, Number(c.min_fee) * rate);
  if (c.max_fee != null && Number.isFinite(c.max_fee)) fee = Math.min(fee, Number(c.max_fee) * rate);
  // The percent cap applies after the minimum, as IBKR applies it: on a tiny
  // order the 1% cap can undercut the $1 minimum.
  if (c.max_percent != null && Number.isFinite(c.max_percent) && value != null) {
    fee = Math.min(fee, (Number(c.max_percent) / 100) * value);
  }
  return Math.max(fee, 0);
}

/**
 * Each fee line's charge for one fill, for showing the breakdown ("Commission
 * $1.00 · SEC fee $0.02"). A single-line rule reports as one line named after
 * the rule.
 */
export function feeLines(
  rule: CommissionRule,
  side: "entry" | "exit",
  price: number | null,
  shares: number | null,
  direction: string | null = "long",
  /** The trade's order type (market, limit...), for fee lines charged only on some. */
  orderType: string | null = null,
): { label: string; fee: number }[] {
  if (rule.components && rule.components.length > 0) {
    return rule.components.map((c) => ({ label: c.label, fee: componentFee(c, side, price, shares, direction, orderType) }));
  }
  return [{ label: rule.name, fee: sideFee(rule, side, price, shares, direction, orderType) }];
}

/**
 * Fees actually incurred so far. A pending order hasn't filled, so it owes
 * nothing; an open position has paid to enter; a closed one has paid both
 * sides. This is what gets stored on trades.commission and subtracted from
 * dollar_pl -- deliberately *not* the projected round trip, so an open
 * trade's P&L isn't docked for an exit fee it hasn't paid yet.
 */
export function computeCommission(
  rule: CommissionRule | null,
  input: CommissionTradeInput,
): CommissionBreakdown {
  const trade = feeView(input);
  const none = { entryFee: 0, exitFee: 0, partialFees: 0, total: 0 };
  if (trade.status === "pending") return none;
  const sales = trade.status === "open" || trade.status === "closed" ? readPartialExits(trade.partial_exits) : [];
  if (!rule) {
    // No rule: only the fees typed on sales.
    const typed = sales.reduce((sum, s) => sum + (s.fee ?? 0), 0);
    return { ...none, partialFees: typed, total: typed };
  }

  const entryFee = sideFee(rule, "entry", trade.entry_price, trade.shares, trade.direction, trade.order_type);
  const partialFees = sales.reduce(
    (sum, s) => sum + (s.fee ?? sideFee(rule, "exit", s.price, s.shares, trade.direction, trade.order_type)),
    0,
  );
  // The final exit sells only what the sales left.
  const sold = sales.reduce((sum, s) => sum + s.shares, 0);
  const remaining = trade.shares != null && sold > 0 ? Math.max(Math.abs(trade.shares) - sold, 0) : trade.shares;
  const exitFee =
    trade.status === "closed" ? sideFee(rule, "exit", trade.exit_price, remaining, trade.direction, trade.order_type) : 0;

  return { entryFee, exitFee, partialFees, total: entryFee + partialFees + exitFee };
}

/**
 * What to store on trades.commission: the single entry point every write
 * path goes through (updateTrade, both import routes), so the rules for
 * *whether* a trade is charged at all live in exactly one place.
 *
 * Returns null -- meaning "no fee recorded" -- rather than 0 in the three
 * cases where a fee was never assessed, so the UI can show "—" instead of a
 * "$0.00" that reads like a calculated result:
 *   - investment-mode trades, which have no entry/exit price or share count
 *     to charge against (that whole card is hidden in TradeCard) and are
 *     excluded from commissions by design;
 *   - pending orders, which haven't filled, so nothing has been paid;
 *   - trades no enabled rule matches.
 */
export function resolveCommission(
  rules: CommissionRule[],
  trade: CommissionTradeInput,
): number | null {
  if (trade.mode === "investment") return null;
  if (trade.status === "pending") return null;
  const rule = matchCommissionRule(rules, trade);
  if (!rule) {
    // Fees typed on partial sells count even with no rule to match.
    const typed = computeCommission(null, trade);
    return typed.partialFees > 0 ? typed.total : null;
  }
  return computeCommission(rule, trade).total;
}

/** A price worked out on the per-lot view, put back as a market price. Only
 *  for pairs priced in dollars; the others get no break-even line. */
function lotPrice(trade: CommissionTradeInput, solve: (view: CommissionTradeInput) => number | null): number | null {
  if (!trade.lots || !trade.shares || !pricedInUsd(trade.ticker)) return null;
  const price = solve(feeView(trade));
  return price == null ? null : price / Math.abs(trade.shares / trade.lots);
}

/**
 * The price at which the position actually breaks even once the *full round
 * trip* of fees is paid -- including the exit fee not yet incurred. Buy 1
 * share at $90 with a $2.50-per-side rule and this returns $95: the price
 * has to cover both fees before the trade is genuinely profitable, which is
 * the whole point of showing it on the chart next to the entry line.
 *
 * Solved by fixed-point iteration rather than a closed form because a
 * percent-based exit fee depends on the very price being solved for, and
 * min/max clamping makes the closed form piecewise. The iteration is a
 * contraction (its derivative is the fee rate, typically <1%), so it
 * converges to machine precision in a handful of passes; 40 is far beyond
 * what's needed and still costs nothing.
 */
export function computeBreakevenPrice(
  rule: CommissionRule | null,
  trade: CommissionTradeInput,
): number | null {
  if (!rule) return null;
  if (trade.lots) return lotPrice(trade, (view) => computeBreakevenPrice(rule, view));
  const { entry_price: entry, shares } = trade;
  if (entry == null || shares == null) return null;
  if (!Number.isFinite(entry) || !Number.isFinite(shares) || shares === 0) return null;

  const isShort = trade.direction === "short";
  const absShares = Math.abs(shares);
  const entryFee = sideFee(rule, "entry", entry, shares, trade.direction, trade.order_type);

  let breakeven = entry;
  for (let i = 0; i < 40; i++) {
    const exitFee = sideFee(rule, "exit", breakeven, shares, trade.direction, trade.order_type);
    const shift = (entryFee + exitFee) / absShares;
    const next = isShort ? entry - shift : entry + shift;
    if (Math.abs(next - breakeven) < 1e-10) {
      breakeven = next;
      break;
    }
    breakeven = next;
  }

  // A short whose fees exceed the entire position value has no reachable
  // break-even (price can't go below zero), and any non-finite result means
  // the iteration diverged on absurd inputs -- report "unknown" rather than
  // drawing a nonsense line on the chart.
  if (!Number.isFinite(breakeven) || breakeven <= 0) return null;
  return breakeven;
}

/**
 * The price that covers only the fee already paid to get in: entry plus the
 * entry fee spread over the shares (minus, for a short). Buy 1 share at $80
 * with a $2.50 fee and this is $82.50 -- the first point the trade stops
 * being underwater for what it has cost so far. The full break-even above
 * also covers the exit fee still to come ($85.00 in the same example); the
 * trade card shows both, because both are true and traders think in each.
 */
export function computeEntryCoverPrice(
  rule: CommissionRule | null,
  trade: CommissionTradeInput,
): number | null {
  if (!rule) return null;
  if (trade.lots) return lotPrice(trade, (view) => computeEntryCoverPrice(rule, view));
  const { entry_price: entry, shares } = trade;
  if (entry == null || shares == null || !Number.isFinite(entry) || !Number.isFinite(shares) || shares === 0) {
    return null;
  }
  const shift = sideFee(rule, "entry", entry, shares, trade.direction, trade.order_type) / Math.abs(shares);
  const price = trade.direction === "short" ? entry - shift : entry + shift;
  return Number.isFinite(price) && price > 0 ? price : null;
}
