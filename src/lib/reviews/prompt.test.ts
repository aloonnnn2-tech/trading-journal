import { describe, expect, it } from "vitest";
import { activeDays, isPromptPage, mayAsk, reviewTrigger, snoozeUntil, type PromptFacts } from "./prompt";

const NOW = Date.parse("2026-12-15T18:00:00Z");
const DAY = 86_400_000;
const daysAgo = (n: number) => new Date(NOW - n * DAY).toISOString();
/** Signed up yesterday, back for a second day, hasn't opened a report. */
const secondDay: PromptFacts = {
  hasReview: false,
  dismissed: false,
  snoozedUntil: null,
  timesAsked: 0,
  accountCreatedAt: daysAgo(1),
  reportSeenAt: null,
  sessionStarts: [daysAgo(1)],
  timezone: "America/New_York",
};

describe("reviewTrigger", () => {
  it("never asks on the day they signed up, report or not", () => {
    const today = { ...secondDay, accountCreatedAt: new Date(NOW - 60_000).toISOString() };
    expect(reviewTrigger(today, NOW)).toBeNull();
    expect(reviewTrigger({ ...today, reportSeenAt: new Date(NOW).toISOString() }, NOW)).toBeNull();
  });

  it("goes by the user's own calendar, not UTC", () => {
    // 21:00 in New York; it is already the next day in UTC an hour later.
    const signup = "2026-12-15T02:00:00Z";
    const facts = { ...secondDay, accountCreatedAt: signup, reportSeenAt: signup };
    expect(reviewTrigger(facts, Date.parse("2026-12-15T04:30:00Z"))).toBeNull();
    expect(reviewTrigger(facts, Date.parse("2026-12-15T05:30:00Z"))).toBe("pattern_report");
    expect(reviewTrigger({ ...facts, timezone: "Asia/Tokyo" }, Date.parse("2026-12-15T14:30:00Z"))).toBeNull();
  });

  it("asks from the second day once the report was opened", () => {
    expect(reviewTrigger(secondDay, NOW)).toBeNull();
    expect(reviewTrigger({ ...secondDay, reportSeenAt: daysAgo(1) }, NOW)).toBe("pattern_report");
  });

  it("asks on the third active day without a report, not on the second", () => {
    const facts = { ...secondDay, accountCreatedAt: daysAgo(20) };
    expect(reviewTrigger({ ...facts, sessionStarts: [daysAgo(20)] }, NOW)).toBeNull();
    expect(reviewTrigger({ ...facts, sessionStarts: [daysAgo(20), daysAgo(9)] }, NOW)).toBe("third_day");
  });

  it("an old account that was only here once is not on its third day", () => {
    expect(reviewTrigger({ ...secondDay, accountCreatedAt: daysAgo(90), sessionStarts: Array(12).fill(daysAgo(90)) }, NOW)).toBeNull();
  });

  it("asks nobody while the migration is missing or the sign-up date is unknown", () => {
    const ready = { ...secondDay, sessionStarts: [daysAgo(5), daysAgo(3), daysAgo(1)] };
    expect(reviewTrigger(ready, NOW)).toBe("third_day");
    expect(reviewTrigger({ ...ready, reportSeenAt: undefined }, NOW)).toBeNull();
    expect(reviewTrigger({ ...ready, accountCreatedAt: null }, NOW)).toBeNull();
  });

  it("never asks someone who reviewed, said never, or was asked three times", () => {
    const ready = { ...secondDay, reportSeenAt: daysAgo(1) };
    expect(reviewTrigger({ ...ready, hasReview: true }, NOW)).toBeNull();
    expect(reviewTrigger({ ...ready, dismissed: true }, NOW)).toBeNull();
    expect(reviewTrigger({ ...ready, timesAsked: 3 }, NOW)).toBeNull();
    expect(reviewTrigger({ ...ready, timesAsked: 2 }, NOW)).toBe("pattern_report");
  });

  it("'Not now' holds for 30 days; an unreadable date leaves people alone", () => {
    const ready = { ...secondDay, reportSeenAt: daysAgo(1) };
    const until = snoozeUntil(NOW);
    expect(Date.parse(until) - NOW).toBe(30 * DAY);
    expect(reviewTrigger({ ...ready, snoozedUntil: until }, NOW + 29 * DAY)).toBeNull();
    expect(reviewTrigger({ ...ready, snoozedUntil: until }, NOW + 31 * DAY)).toBe("pattern_report");
    expect(mayAsk({ ...ready, snoozedUntil: "soon" }, NOW)).toBe(false);
  });
});

describe("activeDays", () => {
  it("counts today and each different day once", () => {
    expect(activeDays([], "UTC", NOW)).toBe(1);
    expect(activeDays([daysAgo(0), daysAgo(1), daysAgo(1), "nonsense"], "UTC", NOW)).toBe(2);
  });
});

describe("isPromptPage", () => {
  it("overviews and trade pages, never forms or settings", () => {
    expect(isPromptPage("/dashboard")).toBe(true);
    expect(isPromptPage("/trades")).toBe(true);
    expect(isPromptPage("/trades/3f2b8c1e-9a4d-4e6f-8b2a-1c3d5e7f9a0b")).toBe(true);
    expect(isPromptPage("/trades/import")).toBe(false);
    expect(isPromptPage("/settings")).toBe(false);
    expect(isPromptPage("/review")).toBe(false);
  });
});
