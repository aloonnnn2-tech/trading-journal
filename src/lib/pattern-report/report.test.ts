import { describe, expect, it } from "vitest";
import { BROKE_RULES_LABEL, buildPatternReport, followedRules, type PatternReport, type ReportTrade } from "./report";

let n = 0;
const breakout = { id: "s1", name: "Breakout" };
const pullback = { id: "s2", name: "Pullback" };

function t(over: Partial<ReportTrade> = {}): ReportTrade {
  return {
    id: `t${n++}`,
    dollar_pl: 100,
    r_multiple: 1,
    strategies: [],
    rulesChecked: null,
    rulesAnswer: null,
    mistakes: [],
    ...over,
  };
}
const many = (count: number, over: Partial<ReportTrade> = {}) => Array.from({ length: count }, () => t(over));

function open(trades: ReportTrade[]): Extract<PatternReport, { unlocked: true }> {
  const report = buildPatternReport(trades);
  if (!report.unlocked) throw new Error("expected an unlocked report");
  return report;
}

describe("unlocking", () => {
  it("stays closed at nine trades and opens at ten", () => {
    expect(buildPatternReport(many(9))).toEqual({ unlocked: false, closedTrades: 9 });
    expect(buildPatternReport(many(10)).unlocked).toBe(true);
  });
});

describe("best setup", () => {
  it("ranks by average R, not by how often it wins or how much it made", () => {
    const report = open([
      ...many(5, { strategies: [breakout], r_multiple: 0.2, dollar_pl: 500 }),
      ...many(2, { strategies: [pullback], r_multiple: 3, dollar_pl: 60 }),
      ...many(3, { strategies: [pullback], r_multiple: -0.5, dollar_pl: -10 }),
    ]);
    expect(report.setup).toMatchObject({
      kind: "best",
      unit: "r",
      compared: 2,
      setup: { name: "Pullback", trades: 5, wins: 2, averagedOver: 5, url: "/trades?strategy=s2" },
    });
  });

  it("compares every setup in dollars when one of them has too few stops", () => {
    const report = open([
      ...many(4, { strategies: [breakout], r_multiple: 5, dollar_pl: 10 }),
      ...many(6, { strategies: [pullback], r_multiple: null, dollar_pl: 90 }),
    ]);
    expect(report.setup).toMatchObject({ kind: "best", unit: "money", setup: { name: "Pullback", average: 90 } });
  });

  it("says how many trades an average in R rests on", () => {
    const report = open([
      ...many(3, { strategies: [breakout], r_multiple: 2 }),
      ...many(4, { strategies: [breakout], r_multiple: null }),
      ...many(3),
    ]);
    expect(report.setup).toMatchObject({ unit: "r", setup: { trades: 7, averagedOver: 3, average: 2 } });
  });

  it("never calls a losing setup the best one", () => {
    const report = open(many(10, { strategies: [breakout], r_multiple: -1, dollar_pl: -100 }));
    expect(report.setup).toMatchObject({ kind: "none_ahead", setup: { name: "Breakout" } });
  });

  it("names the closest setup when none has three trades", () => {
    const report = open([...many(2, { strategies: [breakout] }), t({ strategies: [pullback] }), ...many(7)]);
    expect(report.setup).toEqual({ kind: "too_few", name: "Breakout", trades: 2 });
  });

  it("says when no trade carries a setup", () => {
    expect(open(many(10)).setup).toEqual({ kind: "untagged" });
  });
});

describe("most costly mistake", () => {
  const late = [{ label: "Chased the entry", source: "tagged" as const }];
  const early = [{ label: "Exited before target", source: "detected" as const }];

  it("is the one whose trades lost the most in total", () => {
    const report = open([
      ...many(3, { mistakes: late, dollar_pl: -200 }),
      ...many(4, { mistakes: [{ label: "Moved stop", source: "detected" }], dollar_pl: -50 }),
      ...many(3),
    ]);
    expect(report.mistake).toEqual({ kind: "costly", label: "Chased the entry", trades: 3, totalPL: -600 });
  });

  it("ignores a mistake on two trades, and one whose trades made money", () => {
    const report = open([
      ...many(2, { mistakes: late, dollar_pl: -900 }),
      ...many(4, { mistakes: early, dollar_pl: 50 }),
      ...many(4),
    ]);
    expect(report.mistake).toEqual({ kind: "none_costly" });
  });

  it("counts a No on rules as a mistake", () => {
    const report = open([...many(3, { rulesAnswer: false, dollar_pl: -40 }), ...many(7, { rulesAnswer: true })]);
    expect(report.mistake).toEqual({ kind: "costly", label: BROKE_RULES_LABEL, trades: 3, totalPL: -120 });
  });

  it("prefers what went wrong over the general No that comes with it", () => {
    const report = open([
      ...many(3, { rulesAnswer: false, mistakes: late, dollar_pl: -40 }),
      t({ rulesAnswer: false, dollar_pl: -500 }),
      ...many(6),
    ]);
    expect(report.mistake).toMatchObject({ label: "Chased the entry", trades: 3 });
  });

  it("falls back to all broken trades when no single mistake has three", () => {
    const report = open([
      ...many(2, { rulesAnswer: false, mistakes: late, dollar_pl: -40 }),
      ...many(2, { rulesAnswer: false, dollar_pl: -10 }),
      ...many(6),
    ]);
    expect(report.mistake).toEqual({ kind: "costly", label: BROKE_RULES_LABEL, trades: 4, totalPL: -100 });
  });

  it("says when nothing was recorded at all", () => {
    expect(open(many(10)).mistake).toEqual({ kind: "none_recorded" });
  });
});

describe("rules followed", () => {
  it("lets a saved rule the app checked win over the answer", () => {
    expect(followedRules({ rulesChecked: false, rulesAnswer: true })).toBe(false);
    expect(followedRules({ rulesChecked: true, rulesAnswer: false })).toBe(true);
    expect(followedRules({ rulesChecked: null, rulesAnswer: false })).toBe(false);
    expect(followedRules({ rulesChecked: null, rulesAnswer: null })).toBeNull();
  });

  it("leaves unjudged trades out rather than counting them either way", () => {
    const report = open([...many(6, { rulesAnswer: true }), ...many(2, { rulesChecked: false }), ...many(2)]);
    expect(report.rules).toEqual({ kind: "rate", followed: 6, judged: 8, rate: 0.75 });
  });

  it("has no percentage when nothing was judged", () => {
    expect(open(many(10)).rules).toEqual({ kind: "not_judged" });
  });
});
