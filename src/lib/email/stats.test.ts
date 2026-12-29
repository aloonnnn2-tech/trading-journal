import { describe, expect, it } from "vitest";
import type { SendMark } from "./segment";
import { buildStats, newThisWeek, pickStats, statsEmail, weekOf } from "./stats";

const NOW = new Date("2026-12-29T15:00:00Z"); // a Tuesday
const ago = (d: number) => new Date(NOW.getTime() - d * 24 * 3600_000).toISOString();
const sent = (email_key: string, days: number): SendMark => ({ email_key, created_at: ago(days), opened_at: null, clicked_at: null });
const state = { segment: "engaged" as const, startedAt: ago(60), sends: [] as SendMark[], closed: 12, fresh: 1 };

describe("pickStats", () => {
  it("needs ten closed trades, a new one, and an engaged reader", () => {
    expect(pickStats(state, NOW)).toBe("stats-2026-W53");
    expect(pickStats({ ...state, closed: 9 }, NOW)).toBeNull();
    expect(pickStats({ ...state, fresh: 0 }, NOW)).toBeNull();
    expect(pickStats({ ...state, segment: "cold" }, NOW)).toBeNull();
  });

  it("never in the same week as a tip, or right after the report-ready email", () => {
    for (const key of ["tip-04", "report-ready", "stats-2026-W53"]) {
      expect(pickStats({ ...state, sends: [sent(key, 1)] }, NOW)).toBeNull();
      expect(pickStats({ ...state, sends: [sent(key, 6)] }, NOW)).toBe("stats-2026-W53");
    }
  });
});

it("weekOf follows ISO weeks over New Year", () => {
  expect(weekOf(new Date("2026-12-31T20:00:00Z"))).toBe("2026-W53");
  expect(weekOf(new Date("2027-01-03T20:00:00Z"))).toBe("2026-W53");
  expect(weekOf(new Date("2027-01-05T13:00:00Z"))).toBe("2027-W01");
  expect(weekOf(new Date("2026-01-01T13:00:00Z"))).toBe("2026-W01");
});

it("a trade is new when it closed or was added this week", () => {
  const t = (exit: number, added: number) => ({ exit_date: ago(exit), created_at: ago(added) });
  expect(newThisWeek([t(2, 20), t(90, 3), t(20, 20), { exit_date: null, created_at: ago(30) }], NOW)).toBe(2);
});

describe("the email", () => {
  const rows = (n: number, setup: (i: number) => string | null, r: number | null = 1) =>
    Array.from({ length: n }, (_, i) => {
      const win = i % 2 === 0;
      const name = setup(i);
      return {
        id: `t${i}`, dollar_pl: win ? 100 : -50, r_multiple: r === null ? null : win ? 2 * r : -1 * r,
        exit_date: ago(i), created_at: ago(40), strategies: name ? [{ id: name, name }] : [],
      };
    });
  const text = (r: ReturnType<typeof rows>) => statsEmail(buildStats(r, NOW)!).before.join("\n");

  it("shows the win rate and the best setup", () => {
    const body = text(rows(12, () => "Breakout"));
    expect(body).toContain("Win rate: 50%. That's 6 winners in 12 closed trades.");
    expect(body).toContain("Best setup: Breakout. 6 winners in 12 trades, and +0.50R per trade on average. It's still an early read.");
  });

  it("never shows a dollar amount", () => {
    expect(text(rows(12, () => "Breakout", null))).toContain("Best setup: Breakout. 6 winners in 12 trades. It's still");
    for (const r of [rows(12, () => "A", null), rows(12, () => null), rows(12, (i) => `S${i}`)]) expect(text(r)).not.toContain("$");
  });

  it("says so when no setup can be named", () => {
    expect(text(rows(12, () => null))).toContain("Best setup: none yet.");
    expect(text(rows(12, (i) => `S${i}`))).toContain("Best setup: too early to say.");
    expect(text(rows(12, () => "Fade", -1))).toContain("Best setup: none is ahead yet. Fade is closest");
  });

  it("is dropped if there are no longer ten trades, or nothing new", () => {
    expect(buildStats(rows(9, () => "A"), NOW)).toBeNull();
    expect(buildStats(rows(12, () => "A").map((r) => ({ ...r, exit_date: ago(30) })), NOW)).toBeNull();
  });
});
