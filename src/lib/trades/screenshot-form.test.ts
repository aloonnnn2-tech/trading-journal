import { describe, expect, it } from "vitest";
import { buildCore, detectedValues, missingRequired, sizedInLots } from "./screenshot-form";

describe("the screenshot form", () => {
  it("fills only confident readings, and never a default", () => {
    const values = detectedValues({
      core: {
        ticker: { value: "NVDA", confidence: 0.9, source: "label" },
        direction: { value: "long", confidence: 0.9, source: "word", heuristic: true },
        entry_price: { value: 12.5, confidence: 0.3, source: "label" },
        exit_date: { value: "2026-12-01T00:00:00Z", confidence: 0.9, source: "label" },
      },
    });
    expect(values).toEqual({ ticker: "NVDA", exit_date: "2026-12-01" });
    expect(missingRequired(values)).toEqual(["direction", "status"]);
  });

  it("sends numbers as numbers, leaves blanks out, and works out the risk", () => {
    const core = buildCore(
      { ticker: "NVDA", direction: "long", status: "closed", entry_price: "100", stop_loss: "95", shares: "10", exit_price: "", exit_date: "2026-12-01" },
      null,
    );
    expect(core).toMatchObject({ ticker: "NVDA", entry_price: 100, stop_loss: 95, shares: 10, exit_date: "2026-12-01", risk_amount: 50 });
    expect(core).not.toHaveProperty("exit_price");
  });

  it("reads the size of a currency pair as lots, and of a stock as shares", () => {
    const pair = { ticker: "EURUSD", direction: "long", status: "closed", entry_price: "1.1", stop_loss: "1.09", shares: "0.5" };
    expect(buildCore(pair, null)).toMatchObject({ lots: 0.5, contract_size: 100_000, shares: 50_000, dollar_amount: 55_000, risk_amount: 500 });
    expect(sizedInLots(pair)).toBe(true);
    // Plainly units already.
    expect(buildCore({ ...pair, shares: "50000" }, null)).toMatchObject({ lots: 0.5, shares: 50_000 });
    expect(sizedInLots({ ...pair, shares: "50000" })).toBe(false);
    expect(buildCore({ ...pair, ticker: "NVDA" }, null)).not.toHaveProperty("lots");
  });

  it("keeps a risk amount typed by hand, and the words of an unusual order type", () => {
    const core = buildCore(
      { ticker: "NVDA", direction: "long", status: "open", entry_price: "100", stop_loss: "95", shares: "10", risk_amount: "70", order_type: "other" },
      null,
      "Market on open",
    );
    expect(core.risk_amount).toBe(70);
    expect(core.order_type_other).toBe("Market on open");
  });
});
