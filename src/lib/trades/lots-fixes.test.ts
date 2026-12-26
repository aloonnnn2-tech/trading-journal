import { afterEach, describe, expect, it, vi } from "vitest";
import { formatFeedPrice, formatTypedPrice, formatWorkedOutPrice } from "@/lib/format/price";
import { withoutPLMessage } from "@/lib/insights/queries";
import { chartYahooSymbol, guessYahooSymbol, isFuturesStandIn } from "@/lib/market-data/yahoo";
import { costOfHolding } from "@/lib/overall-rules/market-checks";
import { progressNote } from "@/lib/pattern-report/progress";
import { summariseSegment } from "@/lib/segments/engine";
import { buildRowFromMapping, withDerivedFields } from "./import";
import { deriveLotMoney, findInstrument, oldSizeProblem, retypeTicker, type SizeBeforeTicker } from "./lots";
import { settleClosedResult } from "./result";
import { buildCore, sizedInLots } from "./screenshot-form";

// The bugs found scanning the four merges together, December 2026.

function remember(sizes: Record<string, number>) {
  vi.stubGlobal("window", { localStorage: { getItem: (k: string) => sizes[k.replace("lot-size:", "")] ?? null } });
}
afterEach(() => vi.unstubAllGlobals());

describe("a size read off a screenshot", () => {
  const read = (ticker: string, shares: string) => buildCore({ ticker, direction: "long", status: "open", shares }, null);

  it("5,000 ounces of silver is one lot, and labelled as units", () => {
    expect(read("XAGUSD", "5000")).toMatchObject({ lots: 1, shares: 5000 });
    expect(sizedInLots({ ticker: "XAGUSD", shares: "5000" })).toBe(false);
  });
  it("keeps the units with the user's own contract size", () => {
    remember({ EURUSD: 10_000 });
    expect(read("EURUSD", "10000")).toMatchObject({ lots: 1, contract_size: 10_000, shares: 10_000 });
    expect(read("EURUSD", "0.5")).toMatchObject({ lots: 0.5, contract_size: 10_000, shares: 5000 });
  });
});

describe("retyping a ticker", () => {
  type Size = { ticker: string; shares: number | null; lots: number | null; contract_size: number | null };
  function type(start: Size, tickers: string[]) {
    let trade = start;
    let memory: SizeBeforeTicker | null = null;
    for (const ticker of tickers) {
      const step = retypeTicker(trade, ticker, memory);
      memory = step.memory;
      trade = { ...trade, ...(step.edits as Partial<Size>), ticker };
    }
    return trade;
  }
  const gold = { ticker: "XAUUSD", shares: 10, lots: 0.1, contract_size: 100 };

  it("keeps the lots through a half-typed one", () => {
    expect(type(gold, ["XAUUS", "XAU", "XA", "XAG", "XAGUS", "XAGUSD"])).toMatchObject({ lots: 0.1, contract_size: 5000, shares: 500 });
  });
  it("keeps the user's contract size when it is the same symbol again", () => {
    const own = { ticker: "EURUSD", shares: 1000, lots: 0.1, contract_size: 10_000 };
    expect(type(own, ["EURUS", "EURU", "EURUS", "EURUSD"])).toEqual(own);
  });
  it("takes a size typed before the ticker as lots", () => {
    expect(type({ ticker: "", shares: 0.5, lots: null, contract_size: null }, ["E", "EURUS", "EURUSD"])).toMatchObject({ lots: 0.5, shares: 50_000 });
  });
  it("forgets the old size once a new one is typed", () => {
    const half = retypeTicker(gold, "XAUUS", null);
    const resized = { ticker: "XAUUS", shares: 7000, lots: null, contract_size: null };
    expect(retypeTicker(resized, "EURUSD", half.memory).edits).toMatchObject({ lots: 0.07 });
  });
  it("leaves shares alone", () => {
    expect(retypeTicker({ ticker: "AAP", shares: 10 }, "AAPL", null).edits).toBeNull();
    expect(retypeTicker({ ticker: "EURUS" }, "EURUSD", null).edits).toBeNull();
  });
});

describe("pairs saved without lots", () => {
  it("says what is wrong and offers the fix", () => {
    expect(oldSizeProblem({ ticker: "EURUSD", shares: 0.5 })).toMatchObject({ kind: "tiny", lots: 0.5 });
    expect(oldSizeProblem({ ticker: "USDJPY", shares: 10_000 })).toMatchObject({ kind: "currency", quote: "JPY", lots: 0.1 });
    expect(oldSizeProblem({ ticker: "EURGBP", shares: 10_000 })).toEqual({ kind: "no-rate", quote: "GBP" });
    for (const fine of [{ ticker: "EURUSD", shares: 10_000 }, { ticker: "XAUUSD", shares: 10 }, { ticker: "AAPL", shares: 0.5 }, { ticker: "USDJPY", shares: 10_000, lots: 0.1 }])
      expect(oldSizeProblem(fine)).toBeNull();
  });
  it("converting turns the risk worked out in yen into dollars, and leaves a typed one", () => {
    const yen = { ticker: "USDJPY", entry_price: 150, stop_loss: 149, shares: 10_000, dollar_amount: null, risk_amount: 10_000, risk_percent: null };
    expect(deriveLotMoney(yen, { lots: 0.1, contract_size: 100_000 }, null).risk_amount).toBeCloseTo(67.11, 2);
    expect(deriveLotMoney({ ...yen, risk_amount: 50 }, { lots: 0.1, contract_size: 100_000 }, null).risk_amount).toBeUndefined();
  });
  it("a CSV's yen trade gets its P/L in dollars, with the size it had", () => {
    const row = (q: string) =>
      withDerivedFields(
        buildRowFromMapping({ S: "USDJPY", Q: q, E: "150", X: "151" }, { S: "ticker", Q: "shares", E: "entry_price", X: "exit_price" }, new Map()).core,
      );
    expect(row("10000")).toMatchObject({ shares: 10_000, lots: 0.1 });
    expect(row("10000").dollar_pl).toBeCloseTo(66.23, 2);
    expect(row("500").lots).toBeUndefined();
  });
});

it("knows brokers' spellings, and leaves GOLD to the stock", () => {
  for (const t of ["EURUSDpro", "EURUSD+", "#EURUSD", "OANDA:EURUSD", "FX:EURUSD", "EUR_USD"]) expect(findInstrument(t)).toMatchObject({ base: "EUR", quote: "USD" });
  expect(findInstrument("SILVER")).toMatchObject({ base: "XAG" });
  expect(findInstrument("GOLD")).toBeNull();
  expect(findInstrument("NASDAQ:AAPL")).toBeNull();
});

it("a pair with no dollar in it wins or loses by its prices", () => {
  const t = { ticker: "EURGBP", lots: 1, entry_price: 0.85, exit_price: 0.86, direction: "long" };
  expect(settleClosedResult(null, null, t)).toBe("win");
  expect(settleClosedResult(null, "break_even", { ...t, direction: "short" })).toBe("loss");
  expect(settleClosedResult(null, "win", { ...t, ticker: "EURUSD" })).toBe("win");
  expect(settleClosedResult(null, null, { ...t, exit_price: null })).toBe("break_even");
});

describe("chart symbols", () => {
  it("finds a pair with no asset type", () => {
    expect(guessYahooSymbol("EUR/USD", null)).toBe("EURUSD=X");
    expect(guessYahooSymbol("USDJPYm", null)).toBe("USDJPY=X");
  });
  it("draws gold from futures, but never decides anything by them", () => {
    expect(chartYahooSymbol("XAUUSD", null)).toBe("GC=F");
    expect(guessYahooSymbol("XAUUSD", null)).toBe("XAUUSD");
    expect(isFuturesStandIn("XAUUSD", "GC=F")).toBe(true);
    expect(isFuturesStandIn("GC=F", "GC=F")).toBe(false);
    expect(chartYahooSymbol("AAPL", null)).toBe("AAPL");
  });
});

it("prices keep the decimals they need", () => {
  expect(formatTypedPrice(1.08455, "EURUSD")).toBe("$1.08455");
  expect(formatTypedPrice(150.25, "USDJPY")).toBe("150.25");
  expect(formatFeedPrice(1.0845500230789, "EURUSD")).toBe("$1.08455");
  expect(formatWorkedOutPrice(1.085123456, "EURUSD")).toBe("1.08512");
  expect(formatWorkedOutPrice(82.5, "AAPL")).toBe("82.50");
  expect(formatWorkedOutPrice(82.50333, "AAPL")).toBe("82.50");
  expect(formatWorkedOutPrice(null, "AAPL")).toBe("—");
});

it("a trade with no P/L is not a loss in the win rate", () => {
  const t = (dollar_pl: number | null) => ({ id: "x", dollar_pl, r_multiple: null }) as never;
  expect(summariseSegment([t(10), t(-5), t(null)])).toMatchObject({ trades: 3, winRate: 0.5 });
  expect(summariseSegment([t(null)]).winRate).toBeNull();
});

it("never asks for a P/L that can't exist", () => {
  expect(progressNote({ open: 0, leftOut: 0, noDollar: 1, hasDemo: false })).toMatch(/can't count: its pair has no dollar/);
  expect(withoutPLMessage({ incomplete: 0, noDollar: 0 })).toBeNull();
  expect(withoutPLMessage({ incomplete: 1, noDollar: 0 })).toMatch(/Add the prices and size/);
  expect(withoutPLMessage({ incomplete: 0, noDollar: 2 })).not.toMatch(/Add the prices/);
});

it("what breaking an exit rule cost is in dollars", () => {
  const t = { ticker: "USDJPY", direction: "long", status: "closed", entry_price: 150, exit_price: 150, shares: 10_000, entry_date: null, exit_date: null } as const;
  expect(costOfHolding(t, { day: "2026-12-01", close: 151 }, 150)).toBeCloseTo(66.23, 2);
  expect(costOfHolding({ ...t, ticker: "EURGBP" }, { day: "2026-12-01", close: 151 }, 150)).toBeNull();
  expect(costOfHolding({ ...t, ticker: "AAPL", direction: "short" }, { day: "2026-12-01", close: 151 }, 152)).toBeCloseTo(10_000, 6);
});
