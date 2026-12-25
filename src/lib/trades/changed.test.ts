import { describe, expect, it } from "vitest";
import { tradeChanged } from "./changed";
import type { Trade } from "./types";

const trade = (over: Partial<Trade> = {}): Trade =>
  ({ id: "t1", shares: 10, custom_fields: { notes: "a", tags: ["x"] }, updated_at: "v1", ...over }) as Trade;

describe("tradeChanged", () => {
  it("is false when only updated_at moved", () => {
    expect(tradeChanged(trade(), trade({ updated_at: "v2" }))).toBe(false);
  });
  it("ignores the order of keys inside custom fields", () => {
    expect(tradeChanged(trade(), trade({ custom_fields: { tags: ["x"], notes: "a" } }))).toBe(false);
  });
  it("is true for a changed column, and for a change inside custom fields", () => {
    expect(tradeChanged(trade(), trade({ shares: 11 }))).toBe(true);
    expect(tradeChanged(trade(), trade({ custom_fields: { notes: "b", tags: ["x"] } }))).toBe(true);
  });
});
