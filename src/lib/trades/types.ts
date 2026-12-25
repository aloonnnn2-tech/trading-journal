import type { EntityType } from "@/lib/fields/types";

export type TradeStatus = "pending" | "open" | "closed" | "expired";

/**
 * How the order was placed.
 *
 * Null means unspecified, and null is load-bearing: every trade written before
 * migration 0039 has it, some of those are live resting orders, and
 * auto-execution deliberately keeps its original behaviour for them rather
 * than retroactively applying stricter fill rules to an order somebody is
 * waiting on.
 */
export type TradeOrderType =
  | "market"
  | "limit"
  | "stop"
  | "stop_limit"
  | "trailing_stop"
  | "other";

/** How long a resting order stays alive. */
export type TradeTimeInForce = "gtc" | "day";
export type TradeResult = "open" | "win" | "loss" | "break_even";
export type TradeDirection = "long" | "short";

/** Why part of a position was sold -- the reasons the "Sell part" form offers. */
export type PartialExitReason = "earnings" | "reduce_risk" | "partial_profit" | "target" | "other";

/**
 * Part of an open position sold (bought back, for a short) before the rest
 * (0079). The rest is closed by exit_price/exit_date as usual; dollar_pl
 * counts every sale -- see src/lib/trades/compute.ts.
 */
export interface PartialExit {
  id: string;
  date: string;
  shares: number;
  price: number;
  reason: PartialExitReason;
  note?: string | null;
  /** This sale's fee as the user typed it. Null/absent: from the fee rule. */
  fee?: number | null;
}

export interface Trade {
  id: string;
  user_id: string;
  mode: EntityType;

  ticker: string;
  company_name: string | null;
  asset_type: string | null;
  market: string | null;
  direction: TradeDirection | null;

  status: TradeStatus;
  result: TradeResult;

  order_type: TradeOrderType | null;
  /** The user's own name for the order, when order_type is "other". */
  order_type_other: string | null;
  /** The limit leg of a stop-limit: the stop triggers, then it rests here. */
  limit_price: number | null;
  time_in_force: TradeTimeInForce;
  /** False: a resting order filled and the trade card asks for the real fill
   *  price. Null: nothing to ask. Absent until migration 0063 is applied. */
  fill_price_confirmed?: boolean | null;
  /** The resting order's own price when it filled (a stop-limit's stop). 0063. */
  order_price?: number | null;

  entry_price: number | null;
  exit_price: number | null;
  stop_loss: number | null;
  take_profit: number | null;
  /** Units: shares, coins, ounces, or units of a currency. */
  shares: number | null;
  /** Size in lots, for forex and metals (src/lib/trades/lots.ts); shares is
   *  then lots x contract_size. Absent until migration 0084 is applied. */
  lots?: number | null;
  contract_size?: number | null;
  position_size: number | null;
  dollar_amount: number | null;
  risk_amount: number | null;
  risk_percent: number | null;

  entry_date: string | null;
  exit_date: string | null;

  /** The user's own answer to "Followed your rules?". Null: not answered.
   *  Absent until migration 0085 is applied. */
  rules_followed?: boolean | null;

  /** Broker fees attributed to this trade: the entry-side fee once open,
   *  plus the exit-side fee once closed. dollar_pl is stored net of this. */
  commission: number | null;
  /** True when the user typed a commission by hand, pinning it against the
   *  automatic per-rule recalculation. */
  commission_manual: boolean;
  /** A fee the user chose on this trade (0056); null = matched automatically.
   *  Set through PUT /api/trades/[id]/fee, not the general PATCH. */
  commission_rule_id?: string | null;

  /** Net of commission -- see src/lib/trades/compute.ts. */
  dollar_pl: number | null;
  percent_return: number | null;
  r_multiple: number | null;
  risk_reward_ratio: number | null;

  custom_fields: Record<string, unknown>;
  // Values for strategy-scoped custom fields, namespaced by strategy id:
  // { [strategyId]: { [fieldKey]: value } }.
  strategy_field_values: Record<string, Record<string, unknown>>;

  /** Sales of part of the position, oldest first (0079). Absent until that
   *  migration is applied, which means none. */
  partial_exits?: PartialExit[] | null;

  // When each level was last set (0078). Stamped by the database, never sent
  // by the app; absent until that migration is applied.
  entry_levels_set_at?: string | null;
  stop_loss_set_at?: string | null;
  take_profit_set_at?: string | null;

  created_at: string;
  updated_at: string;
}

export type TradeCoreFields = Pick<
  Trade,
  | "entry_price"
  | "exit_price"
  | "stop_loss"
  | "take_profit"
  | "shares"
  | "risk_amount"
  | "direction"
  | "commission"
  | "partial_exits"
> &
  // Set on a trade sized in lots; compute.ts converts its P/L to dollars.
  Partial<Pick<Trade, "ticker" | "lots">>;

// Columns a client is allowed to PATCH directly. Derived P/L columns are
// server-computed and never accepted from the client.
export const EDITABLE_CORE_FIELDS = [
  "mode",
  "ticker",
  "company_name",
  "asset_type",
  "market",
  "direction",
  "status",
  "result",
  "order_type",
  "order_type_other",
  "limit_price",
  "time_in_force",
  "entry_price",
  "exit_price",
  "stop_loss",
  "take_profit",
  "shares",
  "lots",
  "contract_size",
  "position_size",
  "dollar_amount",
  "risk_amount",
  "risk_percent",
  "commission",
  "entry_date",
  "exit_date",
  "rules_followed",
] as const;
// partial_exits is deliberately not here: sales go through their own route
// (/api/trades/[id]/partial-exits), which validates the whole list against
// the trade, so CSV import/export, autosave and field toggles never see it.

export type EditableCoreField = (typeof EDITABLE_CORE_FIELDS)[number];

// Core fields a user is allowed to hide from the Trade Card. Ticker,
// Status, and Result are excluded -- they drive auto-bucketing and the
// list view, so they always stay visible.
export const TOGGLEABLE_CORE_FIELDS: { key: EditableCoreField; label: string }[] = [
  { key: "company_name", label: "Company Name" },
  { key: "asset_type", label: "Asset Type" },
  { key: "market", label: "Market" },
  { key: "direction", label: "Direction" },
  { key: "entry_price", label: "Entry Price" },
  { key: "exit_price", label: "Exit Price" },
  { key: "stop_loss", label: "Stop Loss" },
  { key: "take_profit", label: "Take Profit" },
  { key: "shares", label: "Number of Shares" },
  { key: "position_size", label: "Position Size" },
  { key: "dollar_amount", label: "Dollar Amount" },
  { key: "risk_amount", label: "Risk Amount" },
  { key: "risk_percent", label: "Risk %" },
  { key: "commission", label: "Commission" },
  { key: "entry_date", label: "Entry Date" },
  { key: "exit_date", label: "Exit Date" },
];
