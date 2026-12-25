import type { OcrCoreField, ParseResult } from "@/lib/ocr/types";
import { shouldAutofill } from "@/lib/ocr/types";
import { deriveBatchedMoneyFields } from "./derive-inputs";
import { deriveLotMoney, lotInstrument, lotsFromScan, rememberedContractSize } from "./lots";
import type { EditableCoreField } from "./types";

// The screenshot importer's form: which fields it shows, how a reading fills
// them, and what is sent to save them. Shared by the one-screenshot review
// and the list for several at once, so the two can't save a trade differently.

export type FieldType = "text" | "number" | "date" | "direction" | "status" | "order_type" | "time_in_force";

export interface FieldDef {
  key: OcrCoreField;
  label: string;
  type: FieldType;
}

/** What the form holds: every value as the text in its input. */
export type FormValues = Record<string, string>;

// Order Type sits with Direction and Status: it used to be folded away under
// "Show N more detected fields", so a type the reader DID capture went
// unseen -- and it now decides the "at what price did it fill?" question.
export const PRIMARY: FieldDef[] = [
  { key: "ticker", label: "Ticker", type: "text" },
  { key: "direction", label: "Direction", type: "direction" },
  { key: "order_type", label: "Order Type", type: "order_type" },
  { key: "status", label: "Status", type: "status" },
  { key: "entry_price", label: "Entry Price", type: "number" },
  { key: "exit_price", label: "Exit Price", type: "number" },
  { key: "stop_loss", label: "Stop Loss", type: "number" },
  { key: "take_profit", label: "Take Profit", type: "number" },
  { key: "shares", label: "Number of Shares", type: "number" },
];

export const MORE: FieldDef[] = [
  { key: "company_name", label: "Company Name", type: "text" },
  { key: "asset_type", label: "Asset Type", type: "text" },
  { key: "market", label: "Market", type: "text" },
  { key: "position_size", label: "Position Size", type: "number" },
  { key: "dollar_amount", label: "Dollar Amount", type: "number" },
  { key: "risk_amount", label: "Risk Amount", type: "number" },
  { key: "risk_percent", label: "Risk %", type: "number" },
  { key: "entry_date", label: "Entry Date", type: "date" },
  { key: "exit_date", label: "Exit Date", type: "date" },
  { key: "limit_price", label: "Limit Price (stop-limit)", type: "number" },
  { key: "time_in_force", label: "Time in Force", type: "time_in_force" },
];

const ALL_FIELDS = [...PRIMARY, ...MORE];

export function fieldDef(key: OcrCoreField): FieldDef {
  return ALL_FIELDS.find((f) => f.key === key)!;
}

// Without these the trade can't be saved honestly, and nothing may stand in
// for them: an unread direction used to default to "long" and status to
// "open", so a short trade saved as long without a word on screen.
export const REQUIRED: OcrCoreField[] = ["ticker", "direction", "status"];

export function missingRequired(values: FormValues): OcrCoreField[] {
  return REQUIRED.filter((k) => !values[k]?.trim());
}

/** Whether the size is read as lots: forex, gold and silver, unless it's plainly units. */
export function sizedInLots(values: FormValues): boolean {
  return lotInstrument(values.ticker) != null && !(Number(values.shares) >= 1000);
}

export const ORDER_TYPE_OPTIONS: [string, string][] = [
  ["market", "Market"],
  ["limit", "Limit"],
  ["stop", "Stop"],
  ["stop_limit", "Stop limit"],
  ["trailing_stop", "Trailing stop"],
  ["other", "Other"],
];

const NUMERIC_KEYS = new Set<OcrCoreField>(ALL_FIELDS.filter((f) => f.type === "number").map((f) => f.key));
const DATE_KEYS = new Set<OcrCoreField>(["entry_date", "exit_date"]);

export function toInput(key: OcrCoreField, value: unknown): string {
  if (value == null) return "";
  if (DATE_KEYS.has(key)) return String(value).slice(0, 10);
  return String(value);
}

/**
 * Fills only what was read beside its own label with confidence. Nothing is
 * assumed: no default direction or status, and an exit price never flips the
 * status to Closed (it can be a target, not a fill). Everything else is a
 * suggestion the user accepts, or left blank for them.
 */
export function detectedValues(parsed: Pick<ParseResult, "core">): FormValues {
  const next: FormValues = {};
  for (const { key } of ALL_FIELDS) {
    const f = parsed.core[key];
    if (shouldAutofill(f)) next[key] = toInput(key, f!.value);
  }
  return next;
}

/** The `core` body for POST /api/trades. Check missingRequired() first. */
export function buildCore(
  values: FormValues,
  accountBalance: number | null,
  /** The words the screenshot used, kept when the order type is "Other". */
  otherOrderType?: string,
): Record<string, unknown> {
  const core: Record<string, unknown> = {
    ticker: values.ticker,
    direction: values.direction,
    status: values.status,
  };
  for (const { key } of ALL_FIELDS) {
    if (key === "ticker" || key === "direction" || key === "status") continue;
    const raw = values[key];
    if (raw === undefined || raw === "") continue;
    core[key] = NUMERIC_KEYS.has(key) ? Number(raw) : raw;
  }
  if (core.order_type === "other" && otherOrderType) core.order_type_other = otherOrderType.slice(0, 64);

  // MetaTrader and most forex apps print lots: 0.50 of EURUSD is 50,000
  // units, not half a unit (./lots.ts).
  const lots = typeof core.shares === "number" ? lotsFromScan(values.ticker, core.shares) : null;
  if (lots != null) {
    delete core.shares;
    delete core.dollar_amount;
    core.lots = lots;
    core.contract_size = rememberedContractSize(values.ticker) ?? lotInstrument(values.ticker)?.contractSize;
    const blank = {
      ticker: values.ticker, entry_price: null, stop_loss: null, shares: null, dollar_amount: null, risk_amount: null, risk_percent: null,
    };
    Object.assign(core, deriveLotMoney(blank, core, accountBalance));
  }

  // A screenshot showing Entry/Stop/Shares but no explicit Risk Amount
  // (most order tickets don't print one) used to save with Risk Amount
  // blank and no R Multiple, despite every input needed to compute it
  // having just been detected -- this runs the same derivation the
  // trade page itself uses for a normal one-field-at-a-time edit.
  const moneyEdits = (
    [
      ["entry_price", core.entry_price],
      ["stop_loss", core.stop_loss],
      ["shares", core.shares],
      ["dollar_amount", core.dollar_amount],
    ] as [EditableCoreField, unknown][]
  ).filter(([, value]) => value != null);
  const derived = deriveBatchedMoneyFields(
    moneyEdits,
    { entry_price: null, shares: null, dollar_amount: null, stop_loss: null, risk_amount: null },
    accountBalance,
  );
  // Only what the form didn't already provide: a risk amount typed by hand wins.
  for (const [field, value] of Object.entries(derived)) {
    if (!(field in core)) core[field] = value;
  }
  return core;
}
