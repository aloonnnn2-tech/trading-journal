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

/** What a ticker is, through broker spellings: "EUR/USD", "EURUSD=X",
 *  "XAUUSD.m", "XAUUSDm". Null for stocks and anything not recognised. */
export function findInstrument(ticker: string | null | undefined): Instrument | null {
  const clean = (ticker ?? "").trim().toUpperCase().replace(/=X$/, "").replace(/[.#].*$/, "").replace(/[\s/\\_-]/g, "");
  // Coins are 3 to 5 letters, so the split is tried at each length. One extra
  // letter at the end is a broker's account type (XAUUSDm).
  for (let split = 3; split <= 5; split++) {
    const base = clean.slice(0, split);
    const quote = /^(USDT|USDC|[A-Z]{3})[A-Z]?$/.exec(clean.slice(split))?.[1];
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
      return { lots: tidy(units / inst.contractSize), contract_size: inst.contractSize };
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
    const typed = amount != null && (was == null || Math.abs(was - amount) > 0.011);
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

/**
 * A size read off a screenshot. MetaTrader prints lots ("buy 0.50"); a forex
 * quantity in the thousands is units already.
 */
export function lotsFromScan(ticker: string | null | undefined, quantity: number): number | null {
  const inst = lotInstrument(ticker);
  if (!inst || !(quantity > 0)) return null;
  return inst.kind === "forex" && quantity >= 1000 ? tidy(quantity / inst.contractSize) : quantity;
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
