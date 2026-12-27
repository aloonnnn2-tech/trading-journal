import { describe, expect, it } from "vitest";
import { detectDateOrder, isBlankCell, readDate, readNumber, readSide } from "./import-values";

describe("readNumber", () => {
  it.each([
    ["$1,234.50", 1234.5], ["1.234,56", 1234.56], ["1,234", 1234], ["12,5", 12.5], ["(45.20)", -45.2], ["-$3.10", -3.1],
    ["−7", -7], ["0.00001", 0.00001], ["100 USD", 100], ["1.234.567", 1234567], ["2.5%", 2.5], ["1e3", 1000], ["'-5", -5],
  ])("%s", (raw, n) => expect(readNumber(raw)).toBe(n));
  it.each(["abc", "", "12abc", "1/2", "Infinity", "999999999999999999999"])("refuses %s", (raw) => expect(readNumber(raw)).toBeNull());
});

it("reads the side however it is written, and nothing else", () => {
  for (const s of ["Long", "BUY", "B", "bot", "Buy to Open"]) expect(readSide(s)).toBe("long");
  for (const s of ["short", "Sell", "SLD", "Sell-Short"]) expect(readSide(s)).toBe("short");
  expect(readSide("100")).toBeNull();
});

it("knows an empty cell", () => {
  for (const s of ["", " ", "-", "N/A", "--"]) expect(isBlankCell(s)).toBe(true);
  expect(isBlankCell("0")).toBe(false);
});

describe("dates", () => {
  it("works out day and month from the whole file, and asks when it can't", () => {
    expect(detectDateOrder(["03/04/2026", "12/25/2026"])).toBe("mdy");
    expect(detectDateOrder(["03/04/2026", "25/12/2026"])).toBe("dmy");
    expect(detectDateOrder(["03.04.2026"])).toBe("dmy");
    expect(detectDateOrder(["03/04/2026"])).toBe("ask");
    expect(detectDateOrder(["25/12/2026", "12/25/2026"])).toBe("ask");
    expect(detectDateOrder(["2026-03-04", "Dec 1, 2026", "05/05/2026"])).toBeNull();
  });
  it.each([
    ["2026-12-01", "2026-12-01"], ["2026-12-01 10:30:00", "2026-12-01"], ["2026/2/3", "2026-02-03"], ["20261201;103000", "2026-12-01"],
    ["Dec 1, 2026", "2026-12-01"], ["1 December 2026", "2026-12-01"], ["01-Dec-26", "2026-12-01"], ["Tue, Dec 1 2026", "2026-12-01"],
    ["05/05/2026", "2026-05-05"], ["03.04.2026", "2026-04-03"],
  ])("%s", (raw, day) => expect(readDate(raw, null)?.day).toBe(day));
  it("follows the order it is given", () => {
    expect(readDate("3/4/26", "mdy")?.day).toBe("2026-03-04");
    expect(readDate("3/4/26 09:31", "dmy")?.day).toBe("2026-04-03");
    expect(readDate("3/4/2026", null)).toBeNull();
  });
  it("refuses days that don't exist", () => {
    expect(readDate("2026-02-30", null)).toBeNull();
    expect(readDate("13/13/2026", "mdy")).toBeNull();
    expect(readDate("soon", null)).toBeNull();
  });
  it("keeps the time only when the zone is known", () => {
    expect(readDate("2026-12-01T15:30:00Z", null)).toEqual({ day: "2026-12-01", exact: "2026-12-01T15:30:00.000Z" });
    expect(readDate("2026-12-01T15:30:00", null)?.exact).toBeNull();
  });
});
