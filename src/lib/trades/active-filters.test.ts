import { describe, expect, it } from "vitest";
import { activeFilterChips, tradesHref, type TradesSearchParams } from "./active-filters";

const lookup = {
  folders: [{ id: "f1", name: "Swing" }],
  strategies: [{ id: "s1", name: "Breakout" }],
  fields: [{ key: "grade", label: "Grade" }],
};

const EVERYTHING: TradesSearchParams = {
  folder: "f1", status: "closed", q: "NV", strategy: "s1", market: "NASDAQ", emotion: "calm", direction: "long",
  orderType: "limit", plMin: "10", plMax: "500", riskMin: "1", riskMax: "2", fieldKey: "grade", fieldValue: "A",
  sort: "dollar_pl", dir: "desc", page: "3",
};

describe("tradesHref", () => {
  it("carries every parameter, and page only past the first", () => {
    const url = new URL(tradesHref(EVERYTHING, {}), "http://x");
    expect(Object.fromEntries(url.searchParams)).toEqual(EVERYTHING);
    expect(tradesHref(EVERYTHING, { page: "1" })).not.toContain("page=");
  });
  it("is the bare page with nothing set", () => {
    expect(tradesHref({}, {})).toBe("/trades");
  });
});

describe("activeFilterChips", () => {
  it("shows every filter in force, so none is invisible", () => {
    expect(activeFilterChips(EVERYTHING, lookup).map((c) => c.label)).toEqual([
      "Search: NV", "Folder: Swing", "Strategy: Breakout", "Market: NASDAQ", "Emotion: calm", "Direction: long",
      "Order type: Limit", "P/L from $10.00", "P/L up to $500.00", "Risk from 1%", "Risk under 2%", "Grade: A",
      "Sort: P/L: high to low",
    ]);
  });
  it("removing one chip clears only its own parameters", () => {
    for (const chip of activeFilterChips(EVERYTHING, lookup)) {
      const cleared = Object.fromEntries(chip.clears.map((k) => [k, undefined]));
      const url = new URL(tradesHref(EVERYTHING, { ...cleared, page: "1" }), "http://x");
      const left = Object.keys(EVERYTHING).filter((k) => k !== "page" && !chip.clears.includes(k as never));
      expect([...url.searchParams.keys()].sort()).toEqual(left.sort());
    }
  });
  it("shows none for an unfiltered list in its default order", () => {
    expect(activeFilterChips({ status: "open", sort: "created_at", dir: "desc" }, lookup)).toEqual([]);
  });
});
