import { describe, expect, it } from "vitest";
import { sampleHighlights } from "./highlights";

describe("the homepage's sample findings", () => {
  it("are what the app's own report says about the sample trades", () => {
    const { trades, findings } = sampleHighlights();
    expect(trades).toBe(15);
    expect(findings.map((f) => f.answer)).toEqual(["Breakout", "Chased entry", "80%"]);
    expect(findings[0].money).toMatch(/^\+\$2,957\.50$/);
    expect(findings[1].money).toMatch(/784\.50$/);
  });
});
