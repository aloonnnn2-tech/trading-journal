import { describe, expect, it } from "vitest";
import { formatR, formatSigned, moneyTone, splitDecimals, toneOf } from "./figure";

describe("formatSigned", () => {
  it("signs by what is rendered", () => {
    expect(formatR(0.98)).toBe("+0.98R");
    expect(formatR(-0.721)).toBe("−0.72R");
    expect(formatR(-0.001)).toBe("0.00R");
    expect(formatSigned(-2.4, { digits: 1, suffix: "%" })).toBe("−2.4%");
    expect(formatSigned(2.4, { digits: 1, sign: "negative" })).toBe("2.4");
  });
  it("shows a dash for nothing", () => {
    for (const v of [null, undefined, NaN, Infinity]) expect(formatR(v)).toBe("—");
  });
});

describe("tone", () => {
  it("follows the figure's own sign", () => {
    expect(toneOf("+0.98R")).toBe("positive");
    expect(toneOf("−$12.00")).toBe("negative");
    expect(toneOf("-1.2%")).toBe("negative");
  });
  it("is neutral at zero and for no value", () => {
    expect(toneOf("$0.00")).toBe("neutral");
    expect(toneOf("—")).toBe("neutral");
    expect(moneyTone(-0.004)).toBe("neutral");
    expect(moneyTone(null)).toBe("neutral");
  });
});

describe("splitDecimals", () => {
  it("marks only the decimals and loses nothing", () => {
    expect(splitDecimals("$1,234.56")).toEqual([
      { text: "$1,234", decimal: false },
      { text: ".56", decimal: true },
    ]);
    for (const t of ["54%", "—", "+0.98R", "±1.20%", "2.5 days", "Not recorded."]) {
      expect(splitDecimals(t).map((p) => p.text).join("")).toBe(t);
    }
    expect(splitDecimals("Not recorded.")).toHaveLength(1);
  });
});
