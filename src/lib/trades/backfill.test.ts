import { describe, expect, it } from "vitest";
import { blockedReason, countsTowardReport, looksLikeAList, missingForReport, repeatedRows, retryAfterMs } from "./backfill";

const closed = { ticker: "AAPL", status: "closed", entry_price: "10", exit_price: "12", exit_date: "2026-12-01", shares: "5" };

describe("rows in a screenshot batch", () => {
  it("counts the closed trades the statistics count", () => {
    expect(countsTowardReport(closed)).toBe(true);
    expect(countsTowardReport({ ...closed, exit_date: "" })).toBe(false);
    expect(countsTowardReport({ ...closed, status: "open" })).toBe(false);
    expect(countsTowardReport({ ...closed, exit_price: "" })).toBe(false);
  });

  it("says a pair with no dollar in it can't count, and asks for lots by name", () => {
    expect(countsTowardReport({ ...closed, ticker: "USDJPY" })).toBe(true);
    expect(countsTowardReport({ ...closed, ticker: "EURUSD" })).toBe(true);
    expect(missingForReport({ ...closed, ticker: "EURGBP" })).toMatch(/isn't priced in dollars/);
    expect(missingForReport({ ...closed, ticker: "EURUSD", shares: "" })).toMatch(/Add the lots/);
  });

  it("names what a closed trade is missing, and nothing for an open one", () => {
    expect(missingForReport(closed)).toBeNull();
    expect(missingForReport({ ticker: "AAPL", status: "open" })).toBeNull();
    expect(missingForReport({ ...closed, exit_date: "", exit_price: "" })).toMatch(/exit price and exit date.*won't count/);
    expect(missingForReport({ ...closed, shares: "" })).toMatch(/number of shares.*won't count/);
  });

  it("refuses an exit before the entry", () => {
    expect(blockedReason({ ...closed, entry_date: "2026-12-05" })).toMatch(/before the entry/);
    expect(blockedReason({ ...closed, entry_date: "2026-12-01" })).toBeNull();
  });

  it("flags the second of two identical trades, not the same ticker traded twice", () => {
    expect([...repeatedRows([{ key: "a", values: closed }, { key: "b", values: { ...closed, ticker: "aapl" } }])]).toEqual(["b"]);
    expect(repeatedRows([{ key: "a", values: closed }, { key: "b", values: { ...closed, entry_price: "11" } }]).size).toBe(0);
    expect(repeatedRows([{ key: "a", values: { ticker: "AAPL" } }, { key: "b", values: { ticker: "AAPL" } }]).size).toBe(0);
  });

  it("spots pictures that hold more than one trade", () => {
    expect(looksLikeAList({ screenshotType: "history" })).toBe(true);
    expect(looksLikeAList({ screenshotType: "order_ticket" })).toBe(false);
    expect(looksLikeAList(null)).toBe(false);
  });

  it("reads Retry-After, and ignores nonsense", () => {
    expect(retryAfterMs("12")).toBe(12_000);
    expect(retryAfterMs(null)).toBeNull();
    expect(retryAfterMs("soon")).toBeNull();
  });
});
