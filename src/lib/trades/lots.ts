import type { EditableCoreField } from "./types";

// Lots: how forex, gold and silver are sized. `shares` stays the unit count
// every calculation in the app reads (0.05 lots of EURUSD = 5,000 units);
// `lots` and `contract_size` record what the user typed (migration 0084).
//
// Everything that behaves differently for these trades keys off `lots` being
// set, so a trade logged before lots existed keeps its numbers untouched.
//
// Accounts are taken to be in US dollars, as in the rest of the app.

const CURRENCIES = new Set([
  "USD", "EUR", "GBP", "JPY", "CHF", "AUD", "NZD", "CAD", "SEK", "NOK", "DKK", "PLN", "CZK", "HUF",
  "TRY", "ZAR", "MXN", "SGD", "HKD", "CNH", "ILS", "THB", "RON",
]);
// Ounces in one lot.
const METALS: Record<string, number> = { XAU: 100, XAG: 5000, XPT: 100, XPD: 100 };
const COINS = new Set([
  "BTC", "ETH", "SOL", "XRP", "ADA", "DOGE", "LTC", "BCH", "BNB", "AVAX", "DOT", "LINK", "MATIC", "TRX", "XLM",
]);
const DOLLARS = new Set(["USD", "USDT", "USDC"]);

export interface Instrument {
  kind: "forex" | "metal" | "crypto";
  base: string;
  quote: string;
  /** Units in one lot at most brokers. The user can change it per trade. */
  contractSize: number;
  /** What the units are: "oz" for metals, "units" for a currency. */
  unit: "units" | "oz" | "coins";
}

// Account types brokers add to a symbol: XAUUSDm, EURUSDpro.
const SUFFIX = "[A-Z]|PRO|ECN|RAW|STD|CASH|SPOT";
const QUOTE = new RegExp(`^(USDT|USDC|[A-Z]{3})(?:${SUFFIX})?$`);

/** What a ticker is, through broker spellings: "EUR/USD", "EURUSD=X",
 *  "XAUUSD.m", "XAUUSDm", "OANDA:EURUSD". Null for stocks and anything not
 *  recognised. "GOLD" is not: it is also a stock's ticker. */
export function findInstrument(ticker: string | null | undefined): Instrument | null {
  const clean = (ticker ?? "")
    .trim()
    .toUpperCase()
    .replace(/^[A-Z_]+:/, "")
    .replace(/^#/, "")
    .replace(/=X$/, "")
    .replace(/[.#+!].*$/, "")
    .replace(/[\s/\\_-]/g, "");
  if (clean === "SILVER") return findInstrument("XAGUSD");
  // Coins are 3 to 5 letters, so the split is tried at each length.
  for (let split = 3; split <= 5; split++) {
    const base = clean.slice(0, split);
    const quote = QUOTE.exec(clean.slice(split))?.[1];
    if (!quote) continue;
    if (METALS[base] && CURRENCIES.has(quote)) {
      return { kind: "metal", base, quote, contractSize: METALS[base], unit: "oz" };
    }
    if (CURRENCIES.has(base) && CURRENCIES.has(quote) && base !== quote) {
      return { kind: "forex", base, quote, contractSize: 100_000, unit: "units" };
    }
    if (COINS.has(base) && DOLLARS.has(quote)) {
      return { kind: "crypto", base, quote, contractSize: 1, unit: "coins" };
    }
  }
  return null;
}

/** The instrument when it's one sized in lots. Crypto isn't: one lot is one
 *  coin, so the ordinary size box already takes it. */
export function lotInstrument(ticker: string | null | undefined): Instrument | null {
  const found = findInstrument(ticker);
  return found && found.kind !== "crypto" ? found : null;
}

/**
 * What one unit of the price is worth in dollars, at `price`. 1 for anything
 * priced in dollars; 1/price when the dollar comes first (USDJPY at 150: a yen
 * is worth 1/150). Null for a pair with no dollar in it (EURGBP): that needs
 * another pair's rate, and a P/L in pounds must never be shown as dollars.
 */
export function quoteToUsd(ticker: string | null | undefined, price: number): number | null {
  const found = findInstrument(ticker);
  if (!found || DOLLARS.has(found.quote)) return 1;
  if (found.base === "USD") return price > 0 ? 1 / price : null;
  return null;
}

/** A pair with no dollar in it: no P/L in dollars can be worked out. */
export function hasNoDollar(ticker: string | null | undefined): boolean {
  return quoteToUsd(ticker, 1) == null;
}

/** Whether the trade's prices are in dollars already. */
export function pricedInUsd(ticker: string | null | undefined): boolean {
  const found = findInstrument(ticker);
  return !found || DOLLARS.has(found.quote);
}

// Sizes are decimals: 0.07 x 100000 is 7000.000000000001 in floating point.
const tidy = (n: number) => Math.round(n * 1e8) / 1e8;
const cents = (n: number) => Math.round(n * 100) / 100;
const num = (v: unknown): number | null => {
  if (v == null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

type CoreEdits = Partial<Record<EditableCoreField, unknown>>;
interface SizedTrade {
  ticker?: string | null;
  shares?: number | null;
  lots?: number | null;
  contract_size?: number | null;
}

/** Units in one lot of `ticker`: what the user set for it on this device, else
 *  what most brokers use. */
export function contractSizeFor(ticker: string | null | undefined): number | null {
  const inst = lotInstrument(ticker);
  return inst && (rememberedContractSize(ticker ?? "") ?? inst.contractSize);
}

/**
 * The size fields that must change along with `edits`, so lots x contract
 * size always equals the units. Used by the page while typing and by the
 * server on every save and import; the server's answer is the one stored.
 */
export function settleLots(before: SizedTrade, edits: CoreEdits): Pick<CoreEdits, "shares" | "lots" | "contract_size"> {
  const has = (key: EditableCoreField) => Object.prototype.hasOwnProperty.call(edits, key);
  const after = { ...before, ...edits } as SizedTrade;
  const inst = lotInstrument(after.ticker);
  const lots = num(after.lots);

  if (has("lots") || has("contract_size")) {
    if (lots == null) {
      // The Lots box was emptied: no size. (Only a contract size: nothing yet.)
      return has("lots") && !has("shares") && num(before.shares) != null ? { shares: null } : {};
    }
    const contract = num(after.contract_size) ?? inst?.contractSize ?? 1;
    return { lots, contract_size: contract, shares: tidy(lots * contract) };
  }

  if (has("ticker") && after.ticker !== before.ticker) {
    const units = num(after.shares);
    // No longer something sized in lots: the units stand on their own.
    if (!inst) return lots != null ? { lots: null, contract_size: null } : {};
    const old = lotInstrument(before.ticker);
    if (lots != null && old && old.contractSize !== inst.contractSize) {
      return { contract_size: inst.contractSize, shares: tidy(lots * inst.contractSize) };
    }
    if (lots == null && units != null) {
      const contract = contractSizeFor(after.ticker) ?? inst.contractSize;
      // A size typed before the ticker was "0.5", meaning lots. One that was
      // already on a pair is units.
      const typed = old ? tidy(units / contract) : (lotsFromScan(after.ticker, units, contract) ?? units);
      return { lots: typed, contract_size: contract, shares: tidy(typed * contract) };
    }
    return {};
  }

  if (has("shares") && lots != null) {
    const units = num(after.shares);
    const contract = num(after.contract_size) ?? inst?.contractSize ?? 1;
    return units == null ? { lots: null } : { lots: tidy(units / contract) };
  }
  return {};
}

export interface SizeBeforeTicker {
  before: SizedTrade;
  /** What the last keystroke made of it. */
  made: SizedTrade;
}

/**
 * The size while a ticker is being retyped. Every keystroke is worked out from
 * the size as it was before the first one: going through "XAU" on the way to
 * "XAGUSD" must not turn 0.1 lots into units and back into 0.002 lots.
 * `last` is what this returned for the previous keystroke; it is dropped when
 * the size has been changed since. Null edits: the size isn't touched.
 */
export function retypeTicker(
  trade: SizedTrade,
  ticker: string,
  last: SizeBeforeTicker | null,
): { edits: Pick<CoreEdits, "shares" | "lots" | "contract_size"> | null; memory: SizeBeforeTicker | null } {
  const same =
    last != null &&
    last.made.shares === trade.shares &&
    last.made.lots === trade.lots &&
    last.made.contract_size === trade.contract_size;
  const before = same ? last.before : trade;
  if (before.shares == null && before.lots == null) return { edits: null, memory: null };
  if (!same && !lotInstrument(trade.ticker) && !lotInstrument(ticker)) return { edits: null, memory: null };

  const made = {
    shares: before.shares ?? null,
    lots: before.lots ?? null,
    contract_size: before.contract_size ?? null,
    ...settleLots(before, { ticker }),
  } as SizedTrade;
  return {
    edits: { lots: made.lots, contract_size: made.contract_size, shares: made.shares },
    memory: { before: { ...before }, made },
  };
}

/** What the position is worth in dollars at the entry price. */
export function positionValue(ticker: string | null | undefined, entry: number | null, units: number | null): number | null {
  if (entry == null || units == null) return null;
  const rate = quoteToUsd(ticker, entry);
  return rate == null ? null : cents(Math.abs(entry * units) * rate);
}

/** What hitting the stop costs, in dollars. */
export function riskAtStop(
  ticker: string | null | undefined,
  entry: number | null,
  stop: number | null,
  units: number | null,
): number | null {
  if (entry == null || stop == null || units == null) return null;
  const rate = quoteToUsd(ticker, stop);
  return rate == null ? null : cents(Math.abs((entry - stop) * units) * rate);
}

export interface LotMoneyFields extends SizedTrade {
  ticker: string;
  entry_price: number | null;
  stop_loss: number | null;
  dollar_amount: number | null;
  risk_amount: number | null;
  risk_percent: number | null;
}

/**
 * Every field that follows from `edits` on a trade sized in lots.
 *
 * One direction only: lots (or its contract size) drives units, value and
 * risk, and none of them writes back to it. A risk amount the user typed --
 * one that isn't what the stop costs -- stays until they clear it.
 */
export function deriveLotMoney(before: LotMoneyFields, edits: CoreEdits, accountBalance: number | null): CoreEdits {
  const settled = settleLots(before, edits);
  const after = { ...before, ...edits, ...settled } as LotMoneyFields;
  const risk = (t: LotMoneyFields) => riskAtStop(t.ticker, num(t.entry_price), num(t.stop_loss), num(t.shares));

  const derived: CoreEdits = { ...settled };
  derived.dollar_amount = positionValue(after.ticker, num(after.entry_price), num(after.shares));

  let amount = num(after.risk_amount);
  if (!Object.prototype.hasOwnProperty.call(edits, "risk_amount")) {
    const was = risk(before);
    // Before lots, risk was worked out as if every price were in dollars.
    const old =
      before.lots == null && before.entry_price != null && before.stop_loss != null && before.shares != null
        ? Math.abs((before.entry_price - before.stop_loss) * before.shares)
        : null;
    const matches = (n: number | null) => n != null && amount != null && Math.abs(n - amount) <= 0.011;
    const typed = amount != null && !matches(was) && !matches(old);
    if (!typed) {
      amount = risk(after);
      derived.risk_amount = amount;
    }
  }
  if (accountBalance != null && accountBalance > 0 && !Object.prototype.hasOwnProperty.call(edits, "risk_percent")) {
    derived.risk_percent = amount == null ? null : Math.round((amount / accountBalance) * 10_000) / 100;
  }
  return derived;
}

/** A quantity in the thousands is units (50,000 euros, 5,000 ounces); nobody
 *  trades a thousand lots. */
export const isUnits = (quantity: number) => quantity >= 1000;

/**
 * A size read off a screenshot. MetaTrader prints lots ("buy 0.50"); a
 * quantity in the thousands is units already.
 */
export function lotsFromScan(
  ticker: string | null | undefined,
  quantity: number,
  contractSize = lotInstrument(ticker)?.contractSize,
): number | null {
  if (!lotInstrument(ticker) || !contractSize || !(quantity > 0)) return null;
  return isUnits(quantity) ? tidy(quantity / contractSize) : quantity;
}

/** The same, with the contract size it was worked out with: the two must be
 *  saved together or the units come out wrong. */
export function sizeFromScan(
  ticker: string | null | undefined,
  quantity: number,
): { lots: number; contract_size: number } | null {
  const contract = contractSizeFor(ticker);
  const lots = contract && lotsFromScan(ticker, quantity, contract);
  return contract && lots ? { lots, contract_size: contract } : null;
}

export type OldSizeProblem =
  /** 0.5 units of EURUSD: almost surely 0.5 lots. */
  | { kind: "tiny"; lots: number; contract_size: number }
  /** Yen counted as dollars. Converting keeps the units. */
  | { kind: "currency"; quote: string; lots: number; contract_size: number }
  /** Pounds counted as dollars, with no dollar in the pair to convert by. */
  | { kind: "no-rate"; quote: string };

/**
 * What is wrong with the size of a forex or metal trade saved without lots
 * (before lots existed, or from a CSV). Its numbers are never changed behind
 * the user's back: the trade page says this and offers the fix.
 */
export function oldSizeProblem(trade: SizedTrade): OldSizeProblem | null {
  const inst = lotInstrument(trade.ticker);
  const units = num(trade.shares);
  if (!inst || trade.lots != null || !units) return null;
  const contract = contractSizeFor(trade.ticker) ?? inst.contractSize;
  if (Math.abs(units) < (inst.kind === "metal" ? 1 : 100)) return { kind: "tiny", lots: Math.abs(units), contract_size: contract };
  if (pricedInUsd(trade.ticker)) return null;
  if (inst.base !== "USD") return { kind: "no-rate", quote: inst.quote };
  return { kind: "currency", quote: inst.quote, lots: tidy(Math.abs(units) / contract), contract_size: contract };
}

/**
 * The trade as the fee rules should see it. A broker charges forex per lot,
 * so "per share" means per lot here, and a percentage is of the dollar value.
 * Without this a $0.005-a-share stock fee would charge 5,000 units $25.
 */
export function feeView<
  T extends {
    ticker?: string | null;
    lots?: number | null;
    entry_price: number | null;
    exit_price: number | null;
    shares: number | null;
    partial_exits?: unknown;
  },
>(trade: T): T {
  const { lots, shares, ticker } = trade;
  if (!lots || !shares) return trade;
  const perLot = Math.abs(shares / lots);
  const price = (p: number | null) => {
    const rate = p == null ? null : quoteToUsd(ticker, p);
    return p == null || rate == null ? null : p * rate * perLot;
  };
  return {
    ...trade,
    lots: null,
    shares: lots,
    entry_price: price(trade.entry_price),
    exit_price: price(trade.exit_price),
    ...(Array.isArray(trade.partial_exits)
      ? {
          partial_exits: trade.partial_exits.map((s: { price: number; shares: number }) => ({
            ...s,
            price: price(s.price) ?? s.price,
            shares: s.shares / perLot,
          })),
        }
      : {}),
  };
}

// The contract size a user set for a symbol, offered again on the next trade.
const key = (ticker: string) => `lot-size:${ticker.trim().toUpperCase()}`;

export function rememberedContractSize(ticker: string): number | null {
  try {
    const n = Number(window.localStorage.getItem(key(ticker)));
    return n > 0 && Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

export function rememberContractSize(ticker: string, size: number): void {
  try {
    window.localStorage.setItem(key(ticker), String(size));
  } catch {
    // Private mode or full storage: the default is offered next time.
  }
}
