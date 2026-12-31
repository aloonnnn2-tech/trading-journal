import { describe, expect, it } from "vitest";
import { calculateGapRisk, ERRORS, type GapRiskInput } from "./calculate";
import { formatAbout, gapHeadline, safeSizeSentence } from "./words";

// The page's example: $25,000 account, long 125 shares at $50, stop $48, now $49.
const BASE: GapRiskInput = {
  direction: "long",
  entry: 50,
  stop: 48,
  priceNow: 49,
  shares: 125,
  account: 25000,
  plannedRiskPct: 1,
  maxGapLossPct: 3,
  gapPct: 10,
  commission: 0,
};
const SHORT: Partial<GapRiskInput> = { direction: "short", entry: 50, stop: 52, priceNow: 51 };

const run = (o: Partial<GapRiskInput> = {}) => calculateGapRisk({ ...BASE, ...o });
function ok(o: Partial<GapRiskInput> = {}) {
  const r = run(o);
  if (!r.ok) throw new Error(`expected a result, got ${JSON.stringify(r.errors)}`);
  return r;
}
function errors(o: Partial<GapRiskInput>) {
  const r = run(o);
  if (r.ok) throw new Error("expected errors");
  return r.errors;
}
function headline(o: Partial<GapRiskInput> = {}) {
  const i = { ...BASE, ...o };
  return gapHeadline(ok(o), { direction: i.direction, stop: i.stop!, priceNow: i.priceNow ?? i.entry! });
}

describe("calculateGapRisk", () => {
  it("long: a gap through the stop fills at the open, not at the stop", () => {
    const r = ok();
    expect(r.plannedLoss).toBeCloseTo(250, 9);
    expect(r.plannedLossPct).toBeCloseTo(1, 9);
    expect(r.gap.gapOpen).toBeCloseTo(44.1, 9);
    expect(r.gap.reachesStop).toBe(true);
    expect(r.gap.fillPrice).toBeCloseTo(44.1, 9);
    expect(r.gap.loss).toBeCloseTo(737.5, 9);
    expect(r.gap.lossInR).toBeCloseTo(2.95, 9);
    expect(r.gap.lossPct).toBeCloseTo(2.95, 9);
    expect(r.extraVsPlan).toBeCloseTo(487.5, 9);
  });

  it("short: mirrors every sign, hurt by a gap up", () => {
    const r = ok(SHORT);
    expect(r.plannedLoss).toBeCloseTo(250, 9);
    expect(r.gap.gapOpen).toBeCloseTo(56.1, 9);
    expect(r.gap.reachesStop).toBe(true);
    expect(r.gap.loss).toBeCloseTo(762.5, 9);
    expect(r.sharesByPlan).toBe(125);
    expect(r.sharesByGap).toBe(122); // 750 / 6.1
  });

  it("a gap that stops short of the stop has no fill price", () => {
    const long = ok({ priceNow: 55 });
    expect(long.gap.gapOpen).toBeCloseTo(49.5, 9);
    expect(long.gap).toMatchObject({ reachesStop: false, fillPrice: null });
    expect(long.gap.loss).toBeCloseTo(62.5, 9);
    expect(ok({ ...SHORT, priceNow: 45 }).gap).toMatchObject({ reachesStop: false, fillPrice: null });
  });

  it("a gap landing exactly on the stop reaches it, whatever floating point says", () => {
    expect(ok({ entry: 100, stop: 93, priceNow: 100, gapPct: 7 }).gap.reachesStop).toBe(true);
    expect(ok({ entry: 1.1, stop: 0.99, priceNow: 1.1, gapPct: 10 }).gap.reachesStop).toBe(true);
  });

  it("price now far past entry: the loss goes negative, still in profit", () => {
    expect(ok({ priceNow: 60 }).gap.loss).toBeCloseTo(-500, 9);
    expect(ok({ ...SHORT, priceNow: 40 }).gap.loss).toBeCloseTo(-750, 9);
  });

  it("blank price now means the entry price", () => {
    expect(ok({ priceNow: null })).toEqual(ok({ priceNow: 50 }));
  });

  it("adds commission on both sides to the losses, not to the share counts", () => {
    const r = ok({ commission: 5 });
    expect(r.plannedLoss).toBeCloseTo(260, 9);
    expect(r.gap.loss).toBeCloseTo(747.5, 9);
    expect(r.gap.lossInR).toBeCloseTo(747.5 / 260, 9);
    expect([r.sharesByPlan, r.sharesByGap]).toEqual([125, 127]);
    expect(ok({ commission: null })).toEqual(ok({ commission: 0 }));
  });

  it("safe shares limited by the plan, or by the gap", () => {
    expect(ok()).toMatchObject({ sharesByPlan: 125, sharesByGap: 127, safeShares: 125, limitedBy: "plan" });
    // 20% gap: opens 39.20, 10.80 a share, 750 / 10.80 = 69.4
    expect(ok({ gapPct: 20 })).toMatchObject({ sharesByPlan: 125, sharesByGap: 69, safeShares: 69, limitedBy: "gap" });
  });

  it("a small gap never allows more than the stop distance does", () => {
    expect(ok({ priceNow: 60 }).sharesByGap).toBe(375); // 750 / 2, not 750 / a profit
  });

  it("does not lose a share to floating point", () => {
    expect(ok({ account: 10000, entry: 10.3, stop: 10.2, priceNow: null }).sharesByPlan).toBe(1000);
  });

  it("the table: 5, 10, 15, 20, 25%, with rows over the limit flagged", () => {
    const { table } = ok();
    expect(table.map((t) => t.gapPct)).toEqual([5, 10, 15, 20, 25]);
    [431.25, 737.5, 1043.75, 1350, 1656.25].forEach((loss, i) => expect(table[i].loss).toBeCloseTo(loss, 9));
    expect(table.map((t) => t.overLimit)).toEqual([false, false, true, true, true]);
  });

  it("the table adds the user's own gap in order", () => {
    expect(ok({ gapPct: 12 }).table.map((t) => t.gapPct)).toEqual([5, 10, 12, 15, 20, 25]);
    expect(ok({ gapPct: 80 }).table.at(-1)?.gapPct).toBe(80);
  });

  it("a loss exactly at the limit is not over it", () => {
    // Opens at 45: 125 x 5 = 625 = 2.5% of 25,000.
    expect(ok({ priceNow: 50, maxGapLossPct: 2.5 }).gap.overLimit).toBe(false);
  });
});

describe("invalid inputs", () => {
  it("stop on the wrong side", () => {
    expect(errors({ stop: 51 })).toEqual({ stop: ERRORS.longStop });
    expect(errors({ stop: 50 }).stop).toBe(ERRORS.longStop);
    expect(errors({ ...SHORT, stop: 49 }).stop).toBe(ERRORS.shortStop);
  });

  it("price now already at or past the stop", () => {
    expect(errors({ priceNow: 47 })).toEqual({ priceNow: ERRORS.longPriceNow });
    expect(errors({ priceNow: 48 }).priceNow).toBe(ERRORS.longPriceNow);
    expect(errors({ ...SHORT, priceNow: 53 }).priceNow).toBe(ERRORS.shortPriceNow);
    expect(errors({ priceNow: 0 }).priceNow).toBe(ERRORS.priceNow);
  });

  it("gap outside 0.5% to 80%", () => {
    for (const gapPct of [0, 0.4, 80.1, -5, null]) expect(errors({ gapPct })).toEqual({ gapPct: ERRORS.gap });
    expect(run({ gapPct: 0.5 }).ok).toBe(true);
    expect(run({ gapPct: 80 }).ok).toBe(true);
  });

  it("risk limits", () => {
    for (const plannedRiskPct of [0, 0.05, 10.1, null]) {
      expect(errors({ plannedRiskPct, maxGapLossPct: 20 })).toEqual({ plannedRiskPct: ERRORS.plannedRisk });
    }
    expect(errors({ maxGapLossPct: 0.5 })).toEqual({ maxGapLossPct: ERRORS.maxGapLoss });
    expect(run({ maxGapLossPct: 1 }).ok).toBe(true);
  });

  it("missing or impossible numbers, each on its own field", () => {
    for (const bad of [null, 0, -1]) {
      expect(errors({ entry: bad }).entry).toBe(ERRORS.entry);
      expect(errors({ stop: bad })).toEqual({ stop: ERRORS.stop });
      expect(errors({ shares: bad })).toEqual({ shares: ERRORS.shares });
      expect(errors({ account: bad })).toEqual({ account: ERRORS.account });
    }
    expect(errors({ shares: 1.5 })).toEqual({ shares: ERRORS.shares });
    expect(errors({ commission: -1 })).toEqual({ commission: ERRORS.commission });
  });
});

describe("the sentences", () => {
  it("stop jumped", () => {
    expect(headline()).toBe(
      "If the stock gaps down 10% from $49, it opens near $44.10. Your stop at $48 won't save you: you'd lose about $738, which is 2.95R and 2.95% of your account, instead of the $250 you planned.",
    );
    expect(headline(SHORT)).toContain("gaps up 10% from $51, it opens near $56.10");
  });

  it("stop not reached", () => {
    expect(headline({ priceNow: 55 })).toBe(
      "A 10% gap from $55 opens near $49.50, above your $48 stop, so the stop isn't hit by the gap alone. At that price you'd be down about $62.50.",
    );
    expect(headline({ ...SHORT, priceNow: 40 })).toContain("below your $52 stop");
  });

  it("still in profit, even, or landing right on the stop", () => {
    expect(headline({ priceNow: 60, shares: 30 })).toContain("Even after the gap you'd still be up about $120.");
    expect(headline({ entry: 45, stop: 40, priceNow: 50 })).toContain("about even");
    expect(headline({ entry: 100, stop: 93, priceNow: 100, gapPct: 7 })).toContain("lose about the $875 you planned");
  });

  it("safe size", () => {
    const limits = { plannedRiskPct: 1, maxGapLossPct: 3 };
    expect(safeSizeSentence(ok(), limits)).toBe(
      "To keep a 10% gap under 3% of your account, hold at most 127 shares. Your normal 1% risk allows 125, so 125 is your limit.",
    );
    expect(safeSizeSentence(ok({ gapPct: 20 }), limits)).toContain("so 69 is your limit");
    expect(safeSizeSentence(ok({ account: 100 }), limits)).toMatch(/^Not even 1 share fits/);
  });

  it("rounds from cents, and keeps cents on small amounts", () => {
    expect(formatAbout(737.4999999999998)).toBe("$738");
    expect(formatAbout(7.4)).toBe("$7.40");
    expect(formatAbout(1234.2)).toBe("$1,234");
  });
});
