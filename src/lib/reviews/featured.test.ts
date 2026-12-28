import { beforeEach, describe, expect, it, vi } from "vitest";

// The cached homepage reviews. The cache itself is Next's; what is ours is
// that a failed read throws inside it (so it is never cached), that the
// homepage still gets a list, and that a refresh expires the old one at once.

const { rpc, revalidateTag, cached } = vi.hoisted(() => ({
  rpc: vi.fn(),
  revalidateTag: vi.fn(),
  cached: { fn: null as null | (() => Promise<unknown>), options: null as unknown },
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidateTag: (...a: unknown[]) => revalidateTag(...a),
  unstable_cache: (fn: () => Promise<unknown>, _keys: string[], options: unknown) => {
    cached.fn = fn;
    cached.options = options;
    return fn;
  },
}));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ rpc: (...a: unknown[]) => rpc(...a) }) }));

const { listFeaturedReviews, refreshFeaturedReviews } = await import("./featured");

beforeEach(() => {
  rpc.mockReset();
  revalidateTag.mockReset();
});

describe("featured reviews", () => {
  it("returns only what a homepage card shows", async () => {
    rpc.mockResolvedValue({
      data: [{ rating: 5, comment: "Good", display_name: null, reviewed_at: "2026-12-01T00:00:00Z", email: "x@y.z" }],
      error: null,
    });
    expect(await listFeaturedReviews()).toEqual([
      { rating: 5, comment: "Good", displayName: null, reviewedAt: "2026-12-01T00:00:00Z" },
    ]);
  });

  it.each([
    ["an error", { data: null, error: { message: "down" } }],
    ["no list", { data: null, error: null }],
  ])("on %s: throws inside the cache so it isn't kept, and the homepage gets an empty list", async (_name, answer) => {
    rpc.mockResolvedValue(answer);
    await expect(cached.fn!()).rejects.toBeTruthy();
    expect(await listFeaturedReviews()).toEqual([]);
  });

  it("a refresh expires the cached list at once, by the tag it is stored under", () => {
    refreshFeaturedReviews();
    const [tag, profile] = revalidateTag.mock.calls[0];
    expect((cached.options as { tags: string[] }).tags).toContain(tag);
    expect(profile).toEqual({ expire: 0 });
  });

  it("a refresh that fails never undoes the change it follows", () => {
    revalidateTag.mockImplementation(() => {
      throw new Error("no cache here");
    });
    expect(() => refreshFeaturedReviews()).not.toThrow();
  });
});
