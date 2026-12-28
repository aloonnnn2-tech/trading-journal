import { describe, expect, it } from "vitest";
import type { JournalState } from "./abandonment";
import { comebackEmail, pickComeback } from "./comeback";

const journal = (over: Partial<JournalState>): JournalState => ({
  signedUpAt: "2026-10-01T00:00:00Z", lastActiveAt: "2026-10-01T00:00:00Z", ownTrades: 0, lastTradeAt: null,
  closed: 0, open: 0, leftOut: 0, noDollar: 0, pending: 0, reportSeen: false, nudgedBefore: false, ...over,
});

it("only for cold people who never got the win-back sent by hand", () => {
  expect(pickComeback("cold", null)).toBe("comeback");
  expect(pickComeback("cold", undefined)).toBe("comeback");
  expect(pickComeback("cold", "2026-11-15T19:15:00Z")).toBeNull();
  expect(pickComeback("engaged", null)).toBeNull();
});

describe("comebackEmail", () => {
  const all = [null, journal({}), journal({ ownTrades: 1 }), journal({ ownTrades: 4, closed: 4 }), journal({ ownTrades: 12, closed: 11 })];

  it("fits what they left behind", () => {
    expect(comebackEmail(null).button.url).toMatch(/\/stop-loss-checklist$/);
    expect(comebackEmail(journal({})).button.url).toMatch(/\/sample-report$/);
    expect(comebackEmail(journal({ ownTrades: 1 })).before.join(" ")).toContain("The trade you logged is still there, just as you left it.");
    expect(comebackEmail(journal({ ownTrades: 4, closed: 4 })).before.join(" ")).toContain("The 4 trades you logged are still there");
    expect(comebackEmail(journal({ ownTrades: 12, closed: 11 })).button.url).toMatch(/\/insights$/);
    expect(comebackEmail(journal({ ownTrades: 12, closed: 11, reportSeen: true })).button.url).toMatch(/\/dashboard$/);
  });

  it("always says it is the only one, and never mentions money", () => {
    for (const j of all) {
      const e = comebackEmail(j);
      const text = [e.subject, ...e.before, ...(e.after ?? [])].join(" ");
      expect(text).toContain("won't email you again unless you come back");
      expect(text).not.toMatch(/price|discount|pay|\$|upgrade|hurry|miss/i);
    }
  });
});
