import { describe, expect, it } from "vitest";
import { closedSentence, isMarketDay, MARKET_HOLIDAYS, reviewQuestion, reviewSession } from "./session";

const at = (iso: string) => reviewSession(new Date(iso))?.date ?? null;

describe("reviewSession", () => {
  it("opens at 16:00 New York in winter (21:00 UTC) and in summer (20:00 UTC)", () => {
    expect(at("2026-12-28T20:59:59Z")).toBeNull();
    expect(at("2026-12-28T21:00:00Z")).toBe("2026-12-28");
    expect(at("2026-07-28T19:59:59Z")).toBeNull();
    expect(at("2026-07-28T20:00:00Z")).toBe("2026-07-28");
  });

  it("is right on the trading days either side of a clock change", () => {
    // US clocks: forward on Sunday 2027-03-14, back on Sunday 2027-11-07.
    expect(reviewSession(new Date("2027-03-12T22:00:00Z"))?.closedAt).toBe("2027-03-12T21:00:00.000Z");
    expect(reviewSession(new Date("2027-03-15T22:00:00Z"))?.closedAt).toBe("2027-03-15T20:00:00.000Z");
    expect(reviewSession(new Date("2027-11-05T22:00:00Z"))?.closedAt).toBe("2027-11-05T20:00:00.000Z");
    expect(reviewSession(new Date("2027-11-08T22:00:00Z"))?.closedAt).toBe("2027-11-08T21:00:00.000Z");
  });

  it("stays until the next open, then goes", () => {
    expect(at("2026-12-29T05:30:00Z")).toBe("2026-12-28");
    expect(at("2026-12-29T14:29:59Z")).toBe("2026-12-28");
    expect(at("2026-12-29T14:30:00Z")).toBeNull();
  });

  it("is hidden all weekend and on holidays, and Monday morning still has Friday", () => {
    expect(at("2027-01-09T18:00:00Z")).toBeNull();
    expect(at("2027-01-10T23:00:00Z")).toBeNull();
    expect(at("2027-01-11T13:00:00Z")).toBe("2027-01-08");
    expect(at("2026-12-25T22:00:00Z")).toBeNull();
    // The Monday after Christmas: the last session was Thursday the 24th.
    expect(at("2026-12-28T13:00:00Z")).toBe("2026-12-24");
  });
});

describe("the holiday list", () => {
  it("holds only weekdays, nine or ten a year", () => {
    const perYear = new Map<string, number>();
    for (const day of MARKET_HOLIDAYS) {
      expect([0, 6], day).not.toContain(new Date(`${day}T00:00:00Z`).getUTCDay());
      perYear.set(day.slice(0, 4), (perYear.get(day.slice(0, 4)) ?? 0) + 1);
    }
    expect(Object.fromEntries(perYear)).toEqual({ 2026: 10, 2027: 10, 2028: 9, 2029: 10 });
  });

  it("knows a plain weekday from a weekend", () => {
    expect(isMarketDay("2026-12-28")).toBe(true);
    expect(isMarketDay("2026-12-27")).toBe(false);
  });
});

describe("wording", () => {
  const session = reviewSession(new Date("2026-12-28T21:30:00Z"))!;
  it("asks about today until the user's own day is over, then names the day", () => {
    expect(reviewQuestion(session, new Date("2026-12-28T21:30:00Z"), "Asia/Jerusalem")).toBe("Traded today?");
    expect(reviewQuestion(session, new Date("2026-12-28T22:30:00Z"), "Asia/Jerusalem")).toBe("Traded on Monday?");
    expect(reviewQuestion(session, new Date("2026-12-28T22:30:00Z"), "America/New_York")).toBe("Traded today?");
  });
  it("gives the close on the user's clock", () => {
    expect(closedSentence(session, "Asia/Jerusalem")).toMatch(/11:00.PM your time/);
    expect(closedSentence(session, null)).toMatch(/4:00.PM in New York/);
  });
});
