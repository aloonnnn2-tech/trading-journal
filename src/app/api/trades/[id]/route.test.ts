import { beforeEach, describe, expect, it, vi } from "vitest";

// "Trades edited" counts trade_edited events, so a save that changed nothing
// must not log one.

const ID = "3f2b8c1e-9a4d-4e6f-8b2a-1c3d5e7f9a0b";
const getTrade = vi.fn();
const updateTrade = vi.fn();
const logEvent = vi.fn();

vi.mock("@/lib/supabase/auth", () => ({ getUserIdFromHeader: async () => "user-1" }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({}) }));
vi.mock("@/lib/rate-limit", () => ({ enforceRateLimit: async () => null }));
vi.mock("@/lib/tracking/log", () => ({ logEvent: (...a: unknown[]) => logEvent(...a), SERVER_SESSION_ID: "server" }));
vi.mock("@/lib/trades/queries", () => ({
  getTrade: (...a: unknown[]) => getTrade(...a),
  updateTrade: (...a: unknown[]) => updateTrade(...a),
  deleteTrade: vi.fn(),
  PartialExitsError: class extends Error {},
  TradeConflictError: class extends Error {},
}));

const { PATCH } = await import("./route");
const saved = { id: ID, mode: "trade", ticker: "AAPL", shares: 10, custom_fields: {}, updated_at: "v1" };
const patch = () =>
  PATCH(new Request(`https://x/api/trades/${ID}`, { method: "PATCH", body: JSON.stringify({ core: { shares: 10 } }) }), {
    params: Promise.resolve({ id: ID }),
  });

beforeEach(() => {
  vi.clearAllMocks();
  getTrade.mockResolvedValue(saved);
});

describe("PATCH /api/trades/[id] edit counting", () => {
  it("logs an edit when the save changed something", async () => {
    updateTrade.mockResolvedValue({ ...saved, shares: 11, updated_at: "v2" });
    expect((await patch()).status).toBe(200);
    expect(logEvent).toHaveBeenCalledWith("user-1", "server", "trade_edited", { tradeId: ID });
  });

  it("logs nothing when the save changed nothing", async () => {
    updateTrade.mockResolvedValue({ ...saved, updated_at: "v2" });
    expect((await patch()).status).toBe(200);
    expect(logEvent).not.toHaveBeenCalled();
  });
});
