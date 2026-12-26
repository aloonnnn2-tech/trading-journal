import { describe, expect, it } from "vitest";
import { parseDemoState } from "./state";

describe("parseDemoState", () => {
  it("keeps the three known states and reads anything else as not asked", () => {
    expect(parseDemoState("active")).toBe("active");
    expect(parseDemoState("declined")).toBe("declined");
    expect(parseDemoState("done")).toBe("done");
    expect(parseDemoState(null)).toBeNull();
    expect(parseDemoState("weird")).toBeNull();
  });
});
