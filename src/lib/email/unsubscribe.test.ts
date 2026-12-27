import { beforeEach, describe, expect, it, vi } from "vitest";
import { contactUnsubscribeUrl, unsubscribeUrl, verifyContactToken, verifyUnsubscribeToken } from "./unsubscribe-token";

const updates: { table: string; patch: Record<string, unknown>; col: string; id: string }[] = [];
const updateUserById = vi.fn(async (..._args: unknown[]) => ({ data: {}, error: null }));
let failWrites = false;

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: (table: string) => ({
      update: (patch: Record<string, unknown>) => ({
        eq: (col: string, id: string) => {
          updates.push({ table, patch, col, id });
          const error = failWrites ? { code: "500" } : null;
          return Object.assign(Promise.resolve({ error }), {
            select: () => ({ maybeSingle: async () => ({ data: { user_id: "u1" }, error }) }),
          });
        },
      }),
    }),
    auth: {
      admin: {
        getUserById: async () => ({
          data: { user: { app_metadata: { provider: "email", onboarding_emails: { welcome_sent_at: "w" } } } },
          error: null,
        }),
        updateUserById,
      },
    },
  }),
}));

import { POST } from "@/app/api/email/unsubscribe/route";

const API = "https://tradinglenz.netlify.app/api/email/unsubscribe";
const query = (link: string) => new URL(link).search;

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", "s3cret");
  updates.length = 0;
  updateUserById.mockClear();
  failWrites = false;
});

const optedOut = {
  app_metadata: { provider: "email", onboarding_emails: { welcome_sent_at: "w", opted_out: true } },
};

describe("POST /api/email/unsubscribe", () => {
  it("the mail app's button: stops the contact and the earlier emails", async () => {
    const res = await POST(
      new Request(API + query(contactUnsubscribeUrl("c1", "s3cret")), {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: "List-Unsubscribe=One-Click",
      }),
    );
    expect(res.status).toBe(200);
    expect(updates).toMatchObject([{ table: "email_contacts", col: "id", id: "c1" }]);
    expect(updates[0].patch.unsubscribed_at).toBeTruthy();
    expect(updateUserById).toHaveBeenCalledWith("u1", optedOut);
  });

  it("the page's button: same, then back to the page", async () => {
    const q = new URLSearchParams(query(contactUnsubscribeUrl("c1", "s3cret")));
    const res = await POST(new Request(API, { method: "POST", body: q }));
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toContain("/unsubscribe?done=1");
    expect(updates).toHaveLength(1);
  });

  it("links in emails already sent still work, and stop the funnel too", async () => {
    const q = new URLSearchParams(query(unsubscribeUrl("u1", "s3cret")));
    const res = await POST(new Request(API, { method: "POST", body: q }));
    expect(res.headers.get("location")).toContain("done=1");
    expect(updateUserById).toHaveBeenCalledWith("u1", optedOut);
    expect(updates).toMatchObject([{ table: "email_contacts", col: "user_id", id: "u1" }]);
  });

  it("refuses a made-up link and changes nothing", async () => {
    const res = await POST(new Request(API, { method: "POST", body: new URLSearchParams({ c: "c1", t: "nope" }) }));
    expect(res.headers.get("location")).toContain("error=1");
    expect(updates).toHaveLength(0);
  });

  it("never says it worked when it didn't", async () => {
    failWrites = true;
    const q = new URLSearchParams(query(contactUnsubscribeUrl("c1", "s3cret")));
    const res = await POST(new Request(API, { method: "POST", body: q }));
    expect(res.headers.get("location")).toContain("error=1");
  });
});

it("a contact token and an account token can't stand in for each other", () => {
  const c = new URL(contactUnsubscribeUrl("same", "s")).searchParams.get("t")!;
  const u = new URL(unsubscribeUrl("same", "s")).searchParams.get("t")!;
  expect(verifyContactToken("same", c, "s")).toBe(true);
  expect(verifyContactToken("same", u, "s")).toBe(false);
  expect(verifyUnsubscribeToken("same", c, "s")).toBe(false);
});
