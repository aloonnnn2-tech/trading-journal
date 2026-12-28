import { describe, expect, it } from "vitest";
import { shouldShow, type Visit } from "./timing";

const visit = (over: Partial<Visit> = {}): Visit => ({ seconds: 0, scrolled: 0, phone: false, leaving: false, busy: false, ...over });

describe("shouldShow", () => {
  it("desktop: after 20 seconds, or on the way out", () => {
    expect(shouldShow(visit({ seconds: 19 }))).toBe(false);
    expect(shouldShow(visit({ seconds: 20 }))).toBe(true);
    expect(shouldShow(visit({ seconds: 6, leaving: true }))).toBe(true);
    expect(shouldShow(visit({ seconds: 2, leaving: true }))).toBe(false);
  });

  it("phone: only after 45 seconds and half the page", () => {
    expect(shouldShow(visit({ phone: true, seconds: 30, scrolled: 1, leaving: true }))).toBe(false);
    expect(shouldShow(visit({ phone: true, seconds: 60, scrolled: 0.2 }))).toBe(false);
    expect(shouldShow(visit({ phone: true, seconds: 45, scrolled: 0.5 }))).toBe(true);
  });

  it("never while someone is typing or another dialog is open", () => {
    expect(shouldShow(visit({ seconds: 99, leaving: true, busy: true }))).toBe(false);
  });
});
