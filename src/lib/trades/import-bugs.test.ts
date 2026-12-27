import { describe, expect, it } from "vitest";
import { buildRowFromMapping, withDerivedFields, type ImportTarget } from "./import";
import { guessMapping, toTable } from "./import-columns";
import { comparable, readRow, rowNotes, toImportRow } from "./import-rows";
import { readNumber } from "./import-values";

// Files that used to be read wrongly without a word.

const fields = { notesFieldId: null, mistakesFieldId: null };
const read = (row: Record<string, string>) => readRow(row, guessMapping(Object.keys(row)), null);
const base = { Symbol: "AAPL", Side: "long", "Entry Date": "2026-11-02", Entry: "100", "Exit Date": "2026-11-05", Exit: "110" };
const server = (row: Record<string, string>) => {
  const sent = toImportRow(read(row), null, fields);
  return buildRowFromMapping(sent, Object.fromEntries(Object.keys(sent).map((k) => [k, k])) as Record<string, ImportTarget>, new Map());
};

it("reads a decimal comma after a zero as a decimal", () => {
  expect(readNumber("0,123")).toBe(0.123);
  expect(readNumber("-0,125")).toBe(-0.125);
});

it("takes the date column over the time column, whichever comes first", () => {
  expect(guessMapping(["Entry Time", "Entry Date"])).toEqual({ "Entry Time": "ignore", "Entry Date": "entry_date" });
  expect(guessMapping(["Open Time"])).toEqual({ "Open Time": "entry_date" });
});

it("treats a stop or target of 0 as none, as MetaTrader writes it", () => {
  const r = read({ ...base, Qty: "10", "S/L": "0.00", "T/P": "0" });
  expect(r.values.stop_loss).toBeUndefined();
  expect(r.values.take_profit).toBeUndefined();
});

describe("a Result or Mode column the journal has no word for", () => {
  it.each([["W", "win"], ["Loser", "loss"], ["Break Even", "break_even"], ["$120.50", undefined]])("%s", (raw, stored) => {
    const built = server({ ...base, Qty: "10", Result: raw });
    expect(built.error).toBeNull();
    expect(built.core.result).toBe(stored);
  });
  it("mode", () => expect(server({ ...base, Qty: "10", Mode: "Paper" }).error).toBeNull());
});

describe("lots", () => {
  const gold = { ...base, Symbol: "XAUUSD", Entry: "2000", Exit: "2010", Stop: "1990" };
  it("sizes a journal export's gold by its lots, not its ounces", () => {
    const { core } = server({ ...gold, shares: "50", lots: "0.5", contract_size: "100" });
    expect(core).toMatchObject({ lots: 0.5, shares: 50, risk_amount: 500, dollar_amount: 100_000 });
  });
  it("uses the file's own contract size for the money too", () => {
    const { core } = server({ ...gold, shares: "5", lots: "0.5", contract_size: "10" });
    expect(core).toMatchObject({ lots: 0.5, shares: 5, risk_amount: 50, dollar_amount: 10_000 });
    expect(comparable(read({ ...gold, shares: "5", lots: "0.5", contract_size: "10" })).shares).toBe(5);
  });
  it("doesn't let a Lots column replace a stock's share count", () => {
    expect(server({ ...base, Shares: "100", Lots: "1" }).core.shares).toBe(100);
    expect(server({ ...base, Lots: "3" }).core.shares).toBe(3);
  });
  it("saves what is typed over the size", () => {
    const r = read({ ...base, Symbol: "XAUUSD", shares: "50", lots: "0.5", contract_size: "100" });
    r.values = { ...r.values, shares: "0.2" };
    expect(toImportRow(r, null, fields).lots).toBe("0.2");
  });
  it("keeps the ounces of a trade exported from before lots", () => {
    expect(server({ ...gold, shares: "10", lots: "", contract_size: "" }).core).toMatchObject({ lots: 0.1, shares: 10 });
    expect(server({ ...gold, Symbol: "XAGUSD", shares: "5000", lots: "" }).core).toMatchObject({ lots: 1, shares: 5000 });
    expect(server({ ...gold, Symbol: "EURUSD", shares: "0.5", lots: "" }).core).toMatchObject({ lots: 0.5, shares: 50_000 });
  });
  it("a yen trade in units has its P/L in dollars", () => {
    const { core } = server({ ...gold, Symbol: "USDJPY", Entry: "150", Exit: "151", Stop: "149", Qty: "10000" });
    expect(core).toMatchObject({ lots: 0.1, shares: 10_000 });
    expect(withDerivedFields(core).dollar_pl).toBeCloseTo(66.23, 2);
  });
  it("reads a sold size", () => expect(server({ ...gold, Lots: "-0.5" }).core.lots).toBe(0.5));
});

it("doesn't say there is no exit when the file says open and gives one", () => {
  expect(rowNotes(read({ ...base, Qty: "1", Status: "open" })).join()).not.toContain("No exit");
});

it("reads a table whose header row has blanks", () => {
  expect(toTable([["", "Symbol", "Side", "Qty"], ["1", "AAPL", "long", "5"]]).rows[0]).toEqual({ "Column 1": "1", Symbol: "AAPL", Side: "long", Qty: "5" });
});
