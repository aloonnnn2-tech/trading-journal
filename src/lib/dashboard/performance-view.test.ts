import { describe, expect, it } from "vitest";
import { availableRanges, dayKey, daysInRange, groupByDay, moneyAxis } from "./performance-view";

const point = (date: string, dollar_pl: number) => ({ date, dollar_pl, cumulative: 0 });
const TODAY = "2026-12-24";

describe("groupByDay", () => {
  it("adds up a day's trades and keeps a running total", () => {
    const days = groupByDay(
      [point("2026-12-01T15:00:00Z", 100), point("2026-12-01T19:00:00Z", -40), point("2026-12-03T15:00:00Z", 10)],
      "UTC",
    );
    expect(days).toEqual([
      { key: "2026-12-01", pl: 60, trades: 2, total: 60 },
      { key: "2026-12-03", pl: 10, trades: 1, total: 70 },
    ]);
  });

  it("uses the user's own day, not UTC's", () => {
    expect(dayKey(new Date("2026-12-02T01:00:00Z"), "America/New_York")).toBe("2026-12-01");
    expect(dayKey(new Date("2026-12-02T01:00:00Z"), null)).toBe("2026-12-02");
  });
});

describe("daysInRange", () => {
  const days = groupByDay([point("2026-08-01T12:00:00Z", 500), point("2026-12-20T12:00:00Z", -20)], "UTC");

  it("starts every period from zero", () => {
    expect(daysInRange(days, "30d", TODAY).map((d) => d.total)).toEqual([0, -20]);
    expect(daysInRange(days, "all", TODAY).map((d) => d.total)).toEqual([0, 500, 480]);
  });

  it("counts today as one of the 30 days", () => {
    const edge = groupByDay([point("2026-11-24T12:00:00Z", 1), point("2026-11-25T12:00:00Z", 2)], "UTC");
    expect(daysInRange(edge, "30d", TODAY).slice(1).map((d) => d.key)).toEqual(["2026-11-25"]);
  });
});

describe("moneyAxis", () => {
  it("marks round amounts, zero included, and stays close to the data", () => {
    const axis = moneyAxis([-700, 3000, 14081], 4);
    expect(axis.ticks).toEqual([0, 5000, 10000]);
    expect(axis.domain[0]).toBeGreaterThan(-1500);
    expect(axis.domain[1]).toBeLessThan(15000);
  });

  it("works for an all-losing and an all-zero period", () => {
    expect(moneyAxis([0, -90], 4).ticks).toEqual([-50, 0]);
    expect(moneyAxis([0, 0], 4).ticks).toEqual([0]);
  });
});

describe("availableRanges", () => {
  it("offers a shorter period only when it differs from everything", () => {
    const recent = groupByDay([point("2026-12-20T12:00:00Z", 1)], "UTC");
    expect(availableRanges(recent, TODAY, false)).toEqual(["all"]);
    const long = groupByDay([point("2026-01-05T12:00:00Z", 1), point("2026-12-20T12:00:00Z", 1)], "UTC");
    expect(availableRanges(long, TODAY, false)).toEqual(["30d", "90d", "all"]);
  });

  it("leaves out a period the loaded trades don't reach back to", () => {
    const days = groupByDay([point("2026-11-10T12:00:00Z", 1), point("2026-12-20T12:00:00Z", 1)], "UTC");
    expect(availableRanges(days, TODAY, true)).toEqual(["30d", "all"]);
  });
});
