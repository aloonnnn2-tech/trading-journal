import { describe, expect, it } from "vitest";
import { computeCommission, computeBreakevenPrice } from "@/lib/commissions/calculate";
import type { CommissionRule } from "@/lib/commissions/types";
import { computeDerivedFields } from "./compute";
import { buildRowFromMapping, withDerivedFields } from "./import";
import {
  deriveLotMoney,
  findInstrument,
  lotInstrument,
  lotsFromScan,
  positionValue,
  quoteToUsd,
  settleLots,
  type LotMoneyFields,
} from "./lots";
import { partialExitsProblem } from "./partial-exits";
import { coreFieldsSchema } from "./schema";

describe("what a ticker is", () => {
  it.each([
    ["EURUSD", "forex", 100_000],
    ["eur/usd", "forex", 100_000],
    ["EURUSD=X", "forex", 100_000],
    ["USDJPY", "forex", 100_000],
    ["XAUUSD", "metal", 100],
    ["XAUUSD.m", "metal", 100],
    ["XAUUSDm", "metal", 100],
    ["XAGUSD", "metal", 5000],
    ["BTCUSD", "crypto", 1],
    ["BTC-USDT", "crypto", 1],
    ["DOGEUSD", "crypto", 1],
  ])("%s", (ticker, kind, size) => {
    expect(findInstrument(ticker)).toMatchObject({ kind, contractSize: size });
  });

  it.each(["AAPL", "GOOGL", "GOLD", "BRK B", "ES1!", "BTC", "", "USDUSD", "XAUUS"])("%s is not one", (ticker) => {
    expect(findInstrument(ticker)).toBeNull();
  });

  it("crypto keeps the ordinary size box: one lot is one coin", () => {
    expect(lotInstrument("BTCUSD")).toBeNull();
  });
});

const trade = (over: object) => ({
  ticker: "EURUSD", entry_price: 1.1, exit_price: 1.11, stop_loss: null, take_profit: null, shares: 5000, lots: 0.05,
  risk_amount: null, direction: "long" as const, commission: null, ...over,
});

describe("P/L in dollars", () => {
  it("EURUSD: 0.05 lots, up 100 pips, is $50", () => {
    expect(computeDerivedFields(trade({})).dollar_pl).toBeCloseTo(50, 6);
  });
  it("gold: 0.02 lots short, up 4, is -$8", () => {
    const pl = computeDerivedFields(trade({ ticker: "XAUUSD", direction: "short", entry_price: 3638, exit_price: 3642, shares: 2, lots: 0.02 }));
    expect(pl.dollar_pl).toBeCloseTo(-8, 6);
  });
  it("USDJPY: yen profit is turned into dollars at the exit price", () => {
    const d = computeDerivedFields(trade({ ticker: "USDJPY", entry_price: 150, exit_price: 151, shares: 100_000, lots: 1 }));
    expect(d.dollar_pl).toBeCloseTo(100_000 / 151, 4);
    expect(d.percent_return).toBeCloseTo(100 / 151, 4);
  });
  it("EURGBP: no dollar rate, so no P/L rather than pounds shown as dollars", () => {
    expect(computeDerivedFields(trade({ ticker: "EURGBP" }))).toMatchObject({ dollar_pl: null, percent_return: null });
  });
  it("a trade from before lots is worked out exactly as before", () => {
    expect(computeDerivedFields(trade({ ticker: "EURGBP", lots: null })).dollar_pl).toBeCloseTo(50, 6);
    expect(computeDerivedFields(trade({ ticker: "USDJPY", lots: undefined, entry_price: 150, exit_price: 151, shares: 2 })).dollar_pl).toBe(2);
  });
  it("rates", () => {
    expect(quoteToUsd("AAPL", 5)).toBe(1);
    expect(quoteToUsd("USDCAD", 1.25)).toBe(0.8);
    expect(quoteToUsd("EURGBP", 0.85)).toBeNull();
    expect(positionValue("USDJPY", 150, 100_000)).toBe(100_000);
  });
});

describe("keeping the size fields in step", () => {
  it("lots give units, without floating-point dust", () => {
    expect(settleLots({ ticker: "EURUSD" }, { lots: 0.07 })).toEqual({ lots: 0.07, contract_size: 100_000, shares: 7000 });
  });
  it("a contract size of the user's own", () => {
    expect(settleLots({ ticker: "XAGUSD", lots: 0.1, contract_size: 5000, shares: 500 }, { contract_size: 1000 })).toMatchObject({ shares: 100 });
  });
  it("clearing the lots clears the units", () => {
    expect(settleLots({ ticker: "EURUSD", lots: 1, contract_size: 100_000, shares: 100_000 }, { lots: null })).toEqual({ shares: null });
  });
  it("units changed elsewhere (Ask) move the lots", () => {
    expect(settleLots({ ticker: "EURUSD", lots: 1, contract_size: 100_000, shares: 100_000 }, { shares: 50_000 })).toEqual({ lots: 0.5 });
  });
  it("retyping the ticker keeps the units through a half-typed symbol", () => {
    const gold = { ticker: "XAUUSD", lots: 0.02, contract_size: 100, shares: 2 };
    expect(settleLots(gold, { ticker: "XAUUS" })).toEqual({ lots: null, contract_size: null });
    // Typed before the ticker, a small size meant lots; thousands are units.
    expect(settleLots({ ticker: "", lots: null, shares: 0.5 }, { ticker: "EURUSD" })).toEqual({ lots: 0.5, contract_size: 100_000, shares: 50_000 });
    expect(settleLots({ ticker: "", lots: null, shares: 50_000 }, { ticker: "EURUSD" })).toEqual({ lots: 0.5, contract_size: 100_000, shares: 50_000 });
    // Already on a pair: units, whatever they come to.
    expect(settleLots({ ticker: "EURUSD", lots: null, shares: 500 }, { ticker: "GBPUSD" })).toMatchObject({ lots: 0.005, shares: 500 });
    expect(settleLots(gold, { ticker: "EURUSD" })).toEqual({ contract_size: 100_000, shares: 2000 });
  });
  it("leaves stocks, and edits that aren't about size, alone", () => {
    expect(settleLots({ ticker: "AAPL", shares: 10 }, { shares: 20 })).toEqual({});
    expect(settleLots({ ticker: "EURUSD", shares: 10 }, { stop_loss: 1 })).toEqual({});
  });
});

describe("value and risk", () => {
  const eur: LotMoneyFields = {
    ticker: "EURUSD", lots: 0.05, contract_size: 100_000, shares: 5000, entry_price: 1.1, stop_loss: 1.09,
    dollar_amount: 5500, risk_amount: 50, risk_percent: 10,
  };
  it("follow from the lots", () => {
    expect(deriveLotMoney(eur, { lots: 0.1 }, 500)).toMatchObject({ shares: 10_000, dollar_amount: 11_000, risk_amount: 100, risk_percent: 20 });
  });
  it("the entry price never changes the lots", () => {
    const d = deriveLotMoney(eur, { entry_price: 1.2 }, null);
    expect(d).toMatchObject({ dollar_amount: 6000, risk_amount: 550 });
    expect(d).not.toHaveProperty("lots");
    expect(d).not.toHaveProperty("shares");
  });
  it("a risk amount the user typed stays", () => {
    const d = deriveLotMoney({ ...eur, risk_amount: 75 }, { stop_loss: 1.08 }, 500);
    expect(d).not.toHaveProperty("risk_amount");
    expect(d.risk_percent).toBe(15);
  });
  it("clearing the lots clears what came from them", () => {
    expect(deriveLotMoney(eur, { lots: null }, 500)).toMatchObject({ shares: null, dollar_amount: null, risk_amount: null, risk_percent: null });
  });
  it("USDJPY risk is in dollars", () => {
    expect(deriveLotMoney({ ...eur, ticker: "USDJPY", entry_price: 151, stop_loss: 150, risk_amount: null }, { lots: 1 }, null).risk_amount).toBeCloseTo(666.67, 2);
  });
});

describe("fees", () => {
  const rule = (over: object) => ({ id: "r", name: "r", enabled: true, applies_to: "both", asset_type: null, market: null, sort_order: 0, created_at: "", ...over }) as unknown as CommissionRule;
  const closed = { ...trade({}), asset_type: null, market: null, status: "closed" };
  it("per unit means per lot, not per unit of currency", () => {
    expect(computeCommission(rule({ rule_type: "per_unit", amount: 3.5 }), closed).total).toBeCloseTo(0.35, 6);
  });
  it("a percentage is of the dollar value", () => {
    expect(computeCommission(rule({ rule_type: "percent", amount: 0.1 }), closed).total).toBeCloseTo(5.5 + 5.55, 6);
  });
  it("break-even comes back as a market price", () => {
    expect(computeBreakevenPrice(rule({ rule_type: "flat", amount: 2.5 }), closed)).toBeCloseTo(1.101, 6);
    expect(computeBreakevenPrice(rule({ rule_type: "flat", amount: 2.5 }), { ...closed, ticker: "USDJPY" })).toBeNull();
  });
});

describe("the edges", () => {
  it("screenshots: lots, unless the forex quantity is clearly units", () => {
    expect(lotsFromScan("EURUSD", 0.5)).toBe(0.5);
    expect(lotsFromScan("EURUSD", 50_000)).toBe(0.5);
    expect(lotsFromScan("XAUUSD", 0.02)).toBe(0.02);
    expect(lotsFromScan("XAGUSD", 5000)).toBe(1);
    expect(lotsFromScan("EURUSD", 10_000, 10_000)).toBe(1);
    expect(lotsFromScan("AAPL", 100)).toBeNull();
    expect(lotsFromScan("BTCUSD", 0.01)).toBeNull();
  });
  it("a CSV with a lots column gets units and P/L", () => {
    const row = buildRowFromMapping(
      { S: "XAUUSD", L: "0.02", E: "3600", X: "3610" },
      { S: "ticker", L: "lots", E: "entry_price", X: "exit_price" },
      new Map(),
    );
    expect(withDerivedFields(row.core)).toMatchObject({ shares: 2, contract_size: 100, dollar_pl: 20 });
  });
  it("partial sells are refused where they'd need an exchange rate", () => {
    const sale = [{ id: "1", date: "2026-01-02", shares: 1, price: 151, reason: "other" as const }];
    const open = { status: "open" as const, mode: "trade" as const, entry_price: 150, shares: 1000, entry_date: null, exit_date: null };
    expect(partialExitsProblem({ ...open, ticker: "USDJPY", lots: 0.01 }, sale)).toMatch(/priced in dollars/);
    expect(partialExitsProblem({ ...open, ticker: "EURUSD", lots: 0.01 }, sale)).toBeNull();
  });
  it("refuses a negative size and a zero contract", () => {
    expect(coreFieldsSchema.safeParse({ lots: -1 }).success).toBe(false);
    expect(coreFieldsSchema.safeParse({ contract_size: 0 }).success).toBe(false);
    expect(coreFieldsSchema.safeParse({ lots: 0.01, contract_size: 100_000 }).success).toBe(true);
  });
});
