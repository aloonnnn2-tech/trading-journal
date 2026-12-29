import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { SITE_URL } from "@/lib/site";
import type { SendMark } from "./segment";
import { pickTip, TIP_KEYS, tipEmail } from "./tips";

const TUESDAY = new Date("2026-12-29T15:00:00Z");
const day = (n: number, base = TUESDAY) => new Date(base.getTime() + n * 24 * 3600_000);
const sent = (email_key: string, at: Date): SendMark => ({ email_key, created_at: at.toISOString(), opened_at: null, clicked_at: null });
const person = { segment: "engaged" as const, startedAt: day(-30).toISOString(), sends: [] as SendMark[] };

describe("pickTip", () => {
  it("engaged people only, a week after they joined", () => {
    expect(pickTip(person, TUESDAY)).toBe("tip-01");
    expect(pickTip({ ...person, segment: "cold" }, TUESDAY)).toBeNull();
    expect(pickTip({ ...person, startedAt: day(-6).toISOString() }, TUESDAY)).toBeNull();
    expect(pickTip({ ...person, startedAt: "?" }, TUESDAY)).toBeNull();
  });

  it("one a week, in order, each once, then stops", () => {
    const sends: SendMark[] = [];
    // Every hour for 20 weeks, sending whenever it says so.
    for (let h = 0; h < 20 * 7 * 24; h++) {
      const now = new Date(TUESDAY.getTime() + h * 3600_000);
      const key = pickTip({ ...person, sends }, now);
      if (key) sends.push(sent(key, now));
    }
    expect(sends.map((s) => s.email_key)).toEqual(TIP_KEYS);
    const weeks = sends.map((s) => Math.floor((Date.parse(s.created_at) - Date.parse("2026-12-28")) / (7 * 24 * 3600_000)));
    expect(weeks).toEqual(TIP_KEYS.map((_, i) => i));
  });

  it("late one week, on time the next, and never two in one week", () => {
    const thursday = new Date("2026-12-31T20:59:00Z");
    expect(pickTip({ ...person, sends: [sent("tip-01", thursday)] }, new Date("2027-01-05T13:00:00Z"))).toBe("tip-02");
    expect(pickTip({ ...person, sends: [sent("tip-01", TUESDAY)] }, thursday)).toBeNull();
    for (const n of [-1, 3, 4, 5]) expect(pickTip(person, day(n))).toBeNull();
  });
});

describe("the tips", () => {
  const all = TIP_KEYS.map(tipEmail);

  it("are short, different, and never about money or hurry", () => {
    expect(new Set(all.map((t) => t.subject)).size).toBe(all.length);
    for (const t of all) {
      const text = [t.subject, ...t.before].join(" ");
      expect(text.split(/\s+/).length).toBeLessThan(90);
      expect(t.subject.length).toBeLessThanOrEqual(60);
      expect(text).not.toMatch(/discount|price plan|upgrade|subscri|hurry|last chance/i);
    }
  });

  it("each button leads to a page that exists", () => {
    for (const t of all) expect(fs.existsSync(`src/app${t.button.url.slice(SITE_URL.length)}/page.tsx`), t.button.url).toBe(true);
  });
});
