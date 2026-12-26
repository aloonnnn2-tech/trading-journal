import { describe, expect, it } from "vitest";
import { buildPatternReport } from "@/lib/pattern-report/report";
import { SAMPLE_TRADES, sampleReportTrades, sampleResult } from "./trades";

describe("the sample report", () => {
  it("is fifteen finished trades: a mix of setups, sides, results and hold times", () => {
    expect(SAMPLE_TRADES).toHaveLength(15);
    expect(new Set(SAMPLE_TRADES.map((t) => t.setup)).size).toBe(3);
    expect(new Set(SAMPLE_TRADES.map((t) => t.direction)).size).toBe(2);
    const results = SAMPLE_TRADES.map((t) => sampleResult(t).dollar_pl!);
    expect(results.filter((pl) => pl > 0).length).toBeGreaterThanOrEqual(5);
    expect(results.filter((pl) => pl < 0).length).toBeGreaterThanOrEqual(5);
    const holds = SAMPLE_TRADES.map((t) => (Date.parse(t.exitDate) - Date.parse(t.entryDate)) / 86_400_000);
    expect(Math.min(...holds)).toBeGreaterThanOrEqual(1);
    expect(Math.max(...holds)).toBeGreaterThanOrEqual(20);
  });

  it("puts every stop on the losing side of the entry", () => {
    for (const t of SAMPLE_TRADES) {
      expect(t.direction === "long" ? t.stop < t.entry : t.stop > t.entry, t.ticker).toBe(true);
    }
  });

  it("fills all three findings", () => {
    const report = buildPatternReport(sampleReportTrades());
    expect(report).toMatchObject({
      unlocked: true,
      closedTrades: 15,
      setup: { kind: "best", unit: "r", compared: 3, setup: { name: "Breakout", trades: 7 } },
      mistake: { kind: "costly", label: "Chased entry", trades: 3 },
      rules: { kind: "rate", followed: 12, judged: 15 },
    });
  });
});
