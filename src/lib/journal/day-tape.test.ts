import { describe, expect, it } from "vitest";
import { buildTape, dayName, TAPE_DAYS } from "./day-tape";

const row = (id: string, exit_date: string, dollar_pl: number | null) => ({ id, ticker: "SPY", exit_date, dollar_pl });

describe("buildTape", () => {
  it("lists weekdays newest first, today included", () => {
    const days = buildTape([], "2026-12-25", null);
    expect(days).toHaveLength(TAPE_DAYS);
    expect(days.slice(0, 6).map((d) => d.key)).toEqual([
      "2026-12-25",
      "2026-12-24",
      "2026-12-23",
      "2026-12-22",
      "2026-12-21",
      "2026-12-18",
    ]);
  });

  it("adds up the trades closed on a day", () => {
    const [today] = buildTape(
      [row("a", "2026-12-25T15:00:00Z", 100), row("b", "2026-12-25T16:00:00Z", -30.5), row("c", "2026-12-25T17:00:00Z", null)],
      "2026-12-25",
      null,
    );
    expect(today.pl).toBeCloseTo(69.5);
    expect(today.trades.map((t) => t.id)).toEqual(["a", "b", "c"]);
  });

  it("uses the user's own day, not UTC's", () => {
    // 02:00 UTC on the 24th is still the 23rd in New York.
    const days = buildTape([row("a", "2026-12-24T02:00:00Z", 50)], "2026-12-25", "America/New_York");
    expect(days.find((d) => d.trades.length > 0)?.key).toBe("2026-12-23");
  });

  it("shows a weekend day only when something closed on it", () => {
    const days = buildTape([row("a", "2026-12-19T12:00:00Z", 5)], "2026-12-25", null);
    expect(days.map((d) => d.key)).toContain("2026-12-19");
    expect(days.map((d) => d.key)).not.toContain("2026-12-20");
  });
});

it("names a day without the machine's locale", () => {
  expect(dayName("2026-12-25")).toEqual({ weekday: "Fri", date: "Dec 25" });
});
