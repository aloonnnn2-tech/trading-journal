import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { REPLAY_EVENT, startTour, takeRequestedTour } from "./start";

beforeEach(() => vi.stubGlobal("window", new EventTarget()));
afterEach(() => {
  takeRequestedTour();
  vi.unstubAllGlobals();
});

describe("asking for a tour", () => {
  it("tells a tour that is listening", () => {
    const taken: unknown[] = [];
    window.addEventListener(REPLAY_EVENT, () => taken.push(takeRequestedTour()));
    startTour("features");
    startTour();
    expect(taken).toEqual(["features", "basics"]);
  });

  it("keeps the last request for a tour that hasn't loaded yet, and hands it over once", () => {
    startTour("basics");
    startTour("paid");
    expect(takeRequestedTour()).toBe("paid");
    expect(takeRequestedTour()).toBeNull();
  });
});
