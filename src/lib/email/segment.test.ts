import { describe, expect, it } from "vitest";
import { lastEngagedAt, segmentOf, type SendMark } from "./segment";

const NOW = new Date("2026-12-28T15:00:00Z");
const ago = (days: number) => new Date(NOW.getTime() - days * 24 * 3600_000).toISOString();
const mark = (over: Partial<SendMark>): SendMark => ({ email_key: "tip-01", created_at: ago(50), opened_at: null, clicked_at: null, ...over });
const segment = (since: string, sends: SendMark[]) => segmentOf(lastEngagedAt(since, sends), NOW);

describe("segments", () => {
  it("cold after 30 days without the app, an open or a click", () => {
    expect(segment(ago(30), [])).toBe("engaged");
    expect(segment(ago(31), [])).toBe("cold");
    expect(segment(ago(60), [mark({})])).toBe("cold");
    expect(segment(ago(60), [mark({ opened_at: ago(5) })])).toBe("engaged");
    expect(segment(ago(60), [mark({ opened_at: ago(40) })])).toBe("cold");
    expect(segment(ago(60), [mark({ clicked_at: ago(5) })])).toBe("engaged");
  });

  it("opening the comeback email isn't coming back; clicking it or using the app is", () => {
    const comeback = { email_key: "comeback", created_at: ago(3) };
    expect(segment(ago(60), [mark({ ...comeback, opened_at: ago(1) })])).toBe("cold");
    expect(segment(ago(60), [mark({ ...comeback }), mark({ opened_at: ago(1) })])).toBe("cold");
    expect(segment(ago(60), [mark({ ...comeback, clicked_at: ago(1) })])).toBe("engaged");
    expect(segment(ago(1), [mark({ ...comeback, opened_at: ago(2) })])).toBe("engaged");
    // Back since then, so a newer email counts again.
    expect(segment(ago(60), [mark({ ...comeback, created_at: ago(50) }), mark({ created_at: ago(9), opened_at: ago(8) })])).toBe("engaged");
  });
});
