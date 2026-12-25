import { describe, expect, it } from "vitest";
import { progressNote, progressSentence, progressStage } from "./progress";

describe("progressStage", () => {
  it("counts up to nine and is ready at ten", () => {
    expect(progressStage(0, null)).toBe("counting");
    expect(progressStage(9, null)).toBe("counting");
    expect(progressStage(10, null)).toBe("ready");
  });

  it("is gone for good once the report was opened, even if trades are deleted", () => {
    expect(progressStage(12, "2026-12-25T00:00:00Z")).toBeNull();
    expect(progressStage(4, "2026-12-25T00:00:00Z")).toBeNull();
  });

  it("without the column, still counts but never shows a link it can't retire", () => {
    expect(progressStage(4, undefined)).toBe("counting");
    expect(progressStage(10, undefined)).toBeNull();
  });
});

it("says how many are logged and how many to go", () => {
  expect(progressSentence(4)).toBe("4 of 10 closed trades logged. 6 to go for your first pattern report.");
});

it("explains what isn't counted, and says nothing when there's nothing to explain", () => {
  expect(progressNote({ open: 0, leftOut: 0, hasDemo: false })).toBeNull();
  expect(progressNote({ open: 1, leftOut: 0, hasDemo: false })).toBe("1 open trade will count once it closes.");
  expect(progressNote({ open: 2, leftOut: 0, hasDemo: true })).toBe("2 open trades will count once they close. Demo trades don't count.");
  expect(progressNote({ open: 0, leftOut: 3, hasDemo: false })).toMatch(/^3 closed trades don't count yet/);
});
