import { describe, expect, it } from "vitest";
import { buildRowFromMapping, type ImportTarget } from "./import";
import { indexTrades, isInJournal, tradeKey } from "./import-duplicates";
import { comparable, readRow, rowNotes, rowProblems, toImportRow } from "./import-rows";

const mapping: Record<string, ImportTarget> = {
  Symbol: "ticker", Side: "direction", In: "entry_date", Entry: "entry_price", Out: "exit_date", Exit: "exit_price",
  Qty: "shares", Stop: "stop_loss", Setup: "setup", Notes: "notes",
};
const row = (over: Record<string, string> = {}) => ({
  Symbol: "aapl", Side: "Buy", In: "2026-11-02", Entry: "$190.00", Out: "2026-11-09", Exit: "201.5", Qty: "50", Stop: "185", Setup: "Breakout", Notes: "clean", ...over,
});
const fields = { notesFieldId: "n1", mistakesFieldId: "m1" };

describe("readRow", () => {
  it("reads a finished trade that can be saved as it is", () => {
    const r = readRow(row(), mapping, null);
    expect(r.values).toMatchObject({ ticker: "AAPL", direction: "long", status: "closed", entry_price: "190", exit_price: "201.5", shares: "50" });
    expect(rowProblems(r)).toEqual([]);
    expect(rowNotes(r)).toEqual([]);
  });
  it("says what is wrong, until it is fixed", () => {
    const r = readRow(row({ Entry: "abc", Side: "" }), mapping, null);
    expect(rowProblems(r)).toEqual(['Couldn\'t read the entry price: "abc".', "Choose long or short."]);
    r.values = { ...r.values, entry_price: "190", direction: "long" };
    expect(rowProblems(r)).toEqual([]);
  });
  it("blocks an exit before its entry, and an unreadable date", () => {
    expect(rowProblems(readRow(row({ Out: "2026-10-01" }), mapping, null))).toEqual(["The exit date is before the entry date."]);
    expect(rowProblems(readRow(row({ In: "3/4/2026" }), mapping, null))[0]).toContain("entry date");
  });
  it("keeps a row with no exit as open, and a bad stop as blank, both said out loud", () => {
    const r = readRow(row({ Out: "", Exit: "", Stop: "tight" }), mapping, null);
    expect(r.values.status).toBe("open");
    expect(rowProblems(r)).toEqual([]);
    expect(rowNotes(r).join(" ")).toMatch(/open trade.*Couldn't read the stop/);
  });
  it("says a trade without a size won't count", () => {
    expect(rowNotes(readRow(row({ Qty: "" }), mapping, null))[0]).toContain("number of shares");
  });
});

describe("toImportRow", () => {
  it("is what the server reads back, with the risk worked out from the stop", () => {
    const sent = toImportRow({ ...readRow(row(), mapping, null), rulesFollowed: false, mistakes: ["Chased entry", "FOMO"] }, null, fields);
    expect(sent).toMatchObject({ ticker: "AAPL", risk_amount: "250", setup: "Breakout", "custom:n1": "clean", "custom:m1": "Chased entry;FOMO" });
    const built = buildRowFromMapping(sent, Object.fromEntries(Object.keys(sent).map((k) => [k, k])) as Record<string, ImportTarget>, new Map());
    expect(built.error).toBeNull();
    expect(built.setup).toBe("Breakout");
    expect(built.core).toMatchObject({ entry_price: 190, shares: 50, risk_amount: 250, rules_followed: false, entry_date: "2026-11-02T00:00:00.000Z" });
  });
  it("keeps a file's exact time until the day is changed", () => {
    const r = readRow(row({ In: "2026-11-02T14:35:00Z" }), mapping, null);
    expect(toImportRow(r, null, fields).entry_date).toBe("2026-11-02T14:35:00.000Z");
    r.values = { ...r.values, entry_date: "2026-11-03" };
    expect(toImportRow(r, null, fields).entry_date).toBe("2026-11-03");
  });
});

describe("already in the journal", () => {
  // As the database returns it.
  const stored = { ticker: "AAPL", direction: "long", entry_date: "2026-11-02T00:00:00+00:00", exit_date: "2026-11-09T00:00:00+00:00", entry_price: 190, exit_price: 201.5, shares: 50 };
  const index = indexTrades([stored]);
  const from = (over: Record<string, string>) => comparable(readRow(row(over), mapping, null));

  it("matches the same trade, with or without its size", () => {
    expect(isInJournal(from({}), index)).toBe(true);
    expect(isInJournal(from({ Qty: "" }), index)).toBe(true);
  });
  it.each<Record<string, string>>([{ Symbol: "MSFT" }, { Side: "Sell" }, { Entry: "190.01" }, { Exit: "201" }, { In: "2026-11-03" }, { Out: "2026-11-10" }, { Qty: "51" }])(
    "is another trade with %o",
    (over) => expect(isInJournal(from(over), index)).toBe(false),
  );
  it("never matches on too little", () => {
    expect(tradeKey({ ticker: "AAPL" })).toBeNull();
    expect(isInJournal({ ticker: "constructor", entry_price: 1, entry_date: "2026-01-01" }, {})).toBe(false);
  });
  it("compares lots as the units they are stored in", () => {
    const fx = from({ Symbol: "EURUSD", Qty: "0.5", Entry: "1.1", Exit: "1.2" });
    expect(fx.shares).toBe(50_000);
  });
});
