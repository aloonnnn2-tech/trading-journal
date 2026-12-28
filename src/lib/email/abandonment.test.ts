import { describe, expect, it } from "vitest";
import { abandonmentEmail, pickAbandonment, type AbandonmentKey, type JournalState } from "./abandonment";
import { renderEmail } from "./message";

const NOW = new Date("2026-12-28T15:00:00Z");
const daysAgo = (d: number) => new Date(NOW.getTime() - d * 24 * 3600_000).toISOString();

const state = (over: Partial<JournalState> = {}): JournalState => ({
  signedUpAt: daysAgo(10),
  lastActiveAt: daysAgo(5),
  ownTrades: 0,
  lastTradeAt: null,
  closed: 0,
  open: 0,
  leftOut: 0,
  noDollar: 0,
  pending: 0,
  reportSeen: false,
  nudgedBefore: false,
  ...over,
});
const logged = (closed: number, over: Partial<JournalState> = {}) =>
  state({ ownTrades: closed, closed, lastTradeAt: daysAgo(4), ...over });
const pick = (s: JournalState) => pickAbandonment(s, NOW);

describe("pickAbandonment", () => {
  it("no trades: from day 3, unless the earlier nudge already asked", () => {
    expect(pick(state({ signedUpAt: daysAgo(2.9), lastActiveAt: daysAgo(2.9) }))).toBeNull();
    expect(pick(state({ signedUpAt: daysAgo(3), lastActiveAt: daysAgo(3) }))).toBe("log-one-trade");
    expect(pick(state({ nudgedBefore: true }))).toBeNull();
  });

  it("some trades: once nothing was added for 3 days", () => {
    expect(pick(logged(4))).toBe("trades-away");
    expect(pick(logged(4, { lastTradeAt: daysAgo(2) }))).toBeNull();
    expect(pick(state({ ownTrades: 2, open: 2, lastTradeAt: daysAgo(4) }))).toBe("trades-away");
  });

  it("counts someone who has only logged pending orders as started", () => {
    const s = state({ ownTrades: 2, pending: 2, lastTradeAt: daysAgo(4) });
    expect(pick(s)).toBe("trades-away");
    expect(abandonmentEmail("trades-away", s).before.join(" ")).toContain("2 pending trades will count once they fill and close.");
  });

  it("ten closed: the report, straight away, until it is opened", () => {
    expect(pick(logged(10, { lastTradeAt: daysAgo(0) }))).toBe("report-ready");
    expect(pick(logged(9, { lastTradeAt: daysAgo(0) }))).toBeNull();
    expect(pick(logged(10, { reportSeen: true }))).toBeNull();
    expect(pick(logged(4, { reportSeen: true }))).toBeNull();
  });

  it("nothing to anyone away for a month, or with an unreadable date", () => {
    for (const s of [state(), logged(4), logged(10)]) {
      expect(pick({ ...s, lastActiveAt: daysAgo(31) })).toBeNull();
      expect(pick({ ...s, lastActiveAt: "?" })).toBeNull();
    }
  });

  it("leaves people who only log investments alone", () => {
    expect(pick(state({ ownTrades: 3, lastTradeAt: daysAgo(4) }))).toBeNull();
  });
});

describe("the three emails", () => {
  const all: [AbandonmentKey, JournalState][] = [
    ["log-one-trade", state()],
    ["trades-away", logged(4, { open: 1 })],
    ["report-ready", logged(11)],
  ];

  it.each(all)("%s: one button, signed Trading Lenz, no price, no pressure", (key, s) => {
    const { text, subject } = renderEmail(abandonmentEmail(key, s), { unsubscribeUrl: "https://x.test/u", source: "signup" });
    expect(text.match(/https:\/\/tradinglenz/g)).toHaveLength(1);
    expect(text).toContain("\n\nTrading Lenz\n\n--\n");
    expect(`${subject} ${text}`).not.toMatch(/alon\b|founder|\$|free|price[^s]|paid|discount|upgrade|hurry|last chance|don't miss/i);
  });

  it("counts what is left, in words that fit one and many", () => {
    expect(abandonmentEmail("trades-away", logged(4)).subject).toBe("You're 6 trades away from your winning patterns report");
    expect(abandonmentEmail("trades-away", logged(9)).subject).toBe("You're 1 trade away from your winning patterns report");
  });

  it("explains trades that don't count yet", () => {
    const body = abandonmentEmail("trades-away", state({ ownTrades: 3, open: 2, leftOut: 1 })).before.join(" ");
    expect(body).toContain("You have 0 so far.");
    expect(body).toContain("2 open trades will count once they close.");
    expect(body).toContain("it needs an exit date and a profit or loss");
  });
});
