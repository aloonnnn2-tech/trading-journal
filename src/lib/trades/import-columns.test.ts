import { describe, expect, it } from "vitest";
import { guessColumn, guessMapping, missingColumns, toTable, unusedColumns } from "./import-columns";

describe("guessColumn", () => {
  it.each([
    ["Symbol", "ticker"], ["TICKER", "ticker"], ["Side", "direction"], ["Long/Short", "direction"],
    ["Buy Price", "entry_price"], ["Entry", "entry_price"], ["Avg. Entry Price", "entry_price"], ["entry_price", "entry_price"],
    ["Sell Price", "exit_price"], ["Open Date", "entry_date"], ["Exit Date", "exit_date"], ["Qty", "shares"],
    ["Stop", "stop_loss"], ["Stop Loss", "stop_loss"], ["Risk %", "risk_percent"], ["Setup Tag", "setup"],
    ["Notes", "notes"], ["Total Fees", "commission"], ["IBCommission", "commission"],
  ])("%s is %s", (header, target) => expect(guessColumn(header)).toBe(target));

  it.each(["Price", "Date", "Amount", "Position", "constructor", ""])("leaves %s to the user", (header) =>
    expect(guessColumn(header)).toBe("ignore"),
  );
});

describe("guessMapping", () => {
  it("fills a field from one column only", () => {
    expect(guessMapping(["Fees", "Commission"])).toEqual({ Fees: "commission", Commission: "ignore" });
  });
  it("finds the user's own fields by label", () => {
    expect(guessMapping(["Market mood"], [{ id: "f1", key: "mood", label: "Market Mood" }])).toEqual({ "Market mood": "custom:f1" });
  });
  it("names what is missing and what goes unused", () => {
    const table = toTable([["Symbol", "Entry", "Colour", "P&L", "Blank"], ["AAPL", "1", "red", "5", ""]]);
    const mapping = guessMapping(table.headers);
    expect(missingColumns(mapping)).toEqual(["Side", "Entry date", "Exit date", "Exit price"]);
    expect(unusedColumns(table, mapping)).toEqual(["Colour"]);
  });
});

describe("toTable", () => {
  it("skips the lines a broker puts above the header", () => {
    const t = toTable([["Account", "U123"], [""], ["Symbol", "Side", "Qty"], ["AAPL", "Buy", "10"]]);
    expect(t.headers).toEqual(["Symbol", "Side", "Qty"]);
    expect(t.rows).toEqual([{ Symbol: "AAPL", Side: "Buy", Qty: "10" }]);
  });
  it("numbers the columns when there is no header, and keeps the first row", () => {
    const t = toTable([["AAPL", "long", "2026-12-01", "100"], ["MSFT", "long", "2026-12-02", "50"]]);
    expect(t.headers[0]).toBe("Column 1");
    expect(t.rows).toHaveLength(2);
  });
  it("keeps two columns of the same name apart", () => {
    expect(toTable([["Symbol", "Price", "Price"], ["A", "1", "2"]]).rows[0]).toEqual({ Symbol: "A", Price: "1", "Price (2)": "2" });
  });
  it("is empty for nothing", () => expect(toTable([[""]])).toEqual({ headers: [], rows: [] }));
});
