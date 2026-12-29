import { describe, expect, it } from "vitest";
import { renderEmail } from "./message";
import { pickWelcome, welcomeEmail, type WelcomeKey } from "./welcome";

const NOW = new Date("2026-12-28T15:00:00Z");
const pick = (days: number, sent: string[] = [], closed = 0) =>
  pickWelcome({ startedAt: new Date(NOW.getTime() - days * 24 * 3600_000).toISOString(), sent: new Set(sent), closed }, NOW);

describe("pickWelcome", () => {
  it("goes out on days 0, 2 and 4, each once", () => {
    expect(pick(0)).toBe("welcome-0");
    expect(pick(1, ["welcome-0"])).toBeNull();
    expect(pick(2, ["welcome-0"])).toBe("welcome-2");
    expect(pick(3, ["welcome-0", "welcome-2"])).toBeNull();
    expect(pick(4, ["welcome-0", "welcome-2"])).toBe("welcome-4");
    expect(pick(5, ["welcome-0", "welcome-2", "welcome-4"])).toBeNull();
  });

  it("never welcomes anyone who joined before it was switched on", () => {
    for (const days of [1.1, 2, 4, 30]) expect(pick(days)).toBeNull();
    expect(pickWelcome({ startedAt: "?", sent: new Set(), closed: 0 }, NOW)).toBeNull();
  });

  it("catches up on a missed run, but not for ever", () => {
    expect(pick(6, ["welcome-0"])).toBe("welcome-2");
    expect(pick(8, ["welcome-0"])).toBe("welcome-4");
    expect(pick(11, ["welcome-0"])).toBeNull();
  });

  it("doesn't ask someone who already has ten trades to log one", () => {
    expect(pick(0, [], 10)).toBeNull();
    expect(welcomeEmail("welcome-0", 3).button.label).toBe("Add past trades");
    expect(welcomeEmail("welcome-0", 0).button.label).toBe("Log your first trade");
  });

  it("skips day 4 when its point was already made", () => {
    expect(pick(4, ["welcome-0", "welcome-2"], 10)).toBeNull();
    expect(pick(4, ["welcome-0", "welcome-2", "trades-away"], 4)).toBeNull();
  });
});

describe("the emails", () => {
  const all = (["welcome-0", "welcome-2", "welcome-4"] as WelcomeKey[]).flatMap((k) => [[k, 0] as const, [k, 3] as const, [k, null] as const]);

  it.each(all)("%s (trades: %s): one button, signed Trading Lenz, no price, no pressure", (key, trades) => {
    const { text, subject } = renderEmail(welcomeEmail(key, trades), {
      unsubscribeUrl: "https://x.test/u",
      source: trades !== null ? "signup" : "checklist",
    });
    expect(text.match(/https:\/\/tradinglenz/g)).toHaveLength(1);
    expect(text).toContain("\n\nTrading Lenz\n\n--\n");
    expect(`${subject} ${text}`).not.toMatch(/alon\b|founder|\$|free|\bprice\b|paid|discount|upgrade|hurry|last chance|don't miss/i);
  });

  it("never sends someone without an account to a page that needs one", () => {
    const paths = all.filter(([, trades]) => trades === null).map(([k]) => new URL(welcomeEmail(k, null).button.url).pathname);
    expect(paths).toEqual(["/stop-loss-checklist", "/sign-up", "/sign-up"]);
  });
});
