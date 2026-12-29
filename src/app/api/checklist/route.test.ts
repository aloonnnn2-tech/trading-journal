import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ insert: vi.fn(), parts: vi.fn(), limit: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ from: () => ({ insert: m.insert }) }) }));
vi.mock("@/lib/email/run-funnel", () => ({ enabledParts: m.parts }));
vi.mock("@/lib/rate-limit", () => ({ clientIpKey: () => "ip", enforceRateLimit: m.limit }));

import { GET, POST } from "./route";

const post = (body: unknown) =>
  POST(new Request("https://x.test/api/checklist", { method: "POST", body: JSON.stringify(body) }));
const good = { email: " Me@Example.com ", path: "/" };

beforeEach(() => {
  m.insert.mockReset().mockResolvedValue({ error: null });
  m.parts.mockReset().mockResolvedValue(new Set(["popup", "welcome"]));
  m.limit.mockReset().mockResolvedValue(null);
});

describe("POST /api/checklist", () => {
  it("stores the address in lower case, with the page it came from", async () => {
    const res = await post(good);
    expect(await res.json()).toEqual({ ok: true, emailed: true });
    expect(m.insert).toHaveBeenCalledWith({ email: "me@example.com", source: "checklist", source_path: "/" });
  });

  it("answers the same for an address already on the list", async () => {
    m.insert.mockResolvedValue({ error: { code: "23505" } });
    const res = await post(good);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, emailed: true });
  });

  it("doesn't promise an email while the welcome series is off", async () => {
    m.parts.mockResolvedValue(new Set(["popup"]));
    expect(await (await post(good)).json()).toEqual({ ok: true, emailed: false });
  });

  it("stores nothing for a bot, a typo, an unknown page, over the limit or when off", async () => {
    expect((await post({ ...good, website: "x" })).status).toBe(200);
    expect((await post({ ...good, email: "nope" })).status).toBe(400);
    expect((await post({ ...good, path: "/dashboard" })).status).toBe(400);
    expect((await post(null)).status).toBe(400);
    m.limit.mockResolvedValueOnce(new Response(null, { status: 429 }));
    expect((await post(good)).status).toBe(429);
    m.parts.mockResolvedValue(new Set());
    expect((await post(good)).status).toBe(503);
    expect(m.insert).not.toHaveBeenCalled();
  });
});

it("GET says off when it can't tell", async () => {
  expect(await (await GET()).json()).toEqual({ on: true });
  m.parts.mockRejectedValue(new Error("db"));
  expect(await (await GET()).json()).toEqual({ on: false });
});
