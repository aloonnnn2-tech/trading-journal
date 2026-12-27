import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { sendOnce, sentLastDay } from "./contact-send";
import { SendRefused, type OutgoingMail } from "./send";

const NOW = new Date("2026-12-28T12:00:00Z");
const contact = { id: "c1", email: "a@b.com", source: "signup" as const };
const content = { subject: "Hi", before: ["Hey,"], button: { label: "Go", url: "https://x.test" } };

/** The two tables, with the unique (contact_id, email_key) rule. */
function fakeAdmin(row: Record<string, unknown> | null = { unsubscribed_at: null, bounced_at: null }) {
  const sends: Record<string, unknown>[] = [];
  const admin = {
    from: (table: string) =>
      table === "email_contacts"
        ? { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: row, error: null }) }) }) }
        : {
            insert: (r: Record<string, unknown>) => ({
              select: () => ({
                single: async () => {
                  if (sends.some((s) => s.contact_id === r.contact_id && s.email_key === r.email_key)) {
                    return { data: null, error: { code: "23505" } };
                  }
                  const saved = { id: `s${sends.length + 1}`, status: "sending", ...r };
                  sends.push(saved);
                  return { data: saved, error: null };
                },
              }),
            }),
            update: (patch: Record<string, unknown>) => ({
              eq: async (_: string, id: string) => {
                Object.assign(sends.find((s) => s.id === id)!, patch);
                return { error: null };
              },
            }),
            delete: () => ({
              eq: async (_: string, id: string) => {
                sends.splice(sends.findIndex((s) => s.id === id), 1);
                return { error: null };
              },
            }),
          },
  } as unknown as SupabaseClient;
  return { admin, sends };
}

const run = (admin: SupabaseClient, send: (m: OutgoingMail) => Promise<void>) =>
  sendOnce({ admin, send, secret: "s", now: NOW }, contact, "welcome-0", content);

describe("sendOnce", () => {
  it("sends, records it, and never sends the same email again", async () => {
    const { admin, sends } = fakeAdmin();
    const send = vi.fn(async () => {});
    expect(await run(admin, send)).toBe("sent");
    expect(await run(admin, send)).toBe("already");
    expect(send).toHaveBeenCalledTimes(1);
    expect(sends).toMatchObject([{ email_key: "welcome-0", status: "sent" }]);
  });

  it("carries this contact's own unsubscribe link, in the email and its headers", async () => {
    const send = vi.fn<(m: OutgoingMail) => Promise<void>>(async () => {});
    await run(fakeAdmin().admin, send);
    const mail = send.mock.calls[0][0];
    expect(mail.text).toContain("/unsubscribe?c=c1&t=");
    expect(mail.html).toContain("/unsubscribe?c=c1&amp;t=");
    expect(mail.headers?.["List-Unsubscribe"]).toMatch(/^<https:.*\/api\/email\/unsubscribe\?c=c1&t=.+>$/);
  });

  it("skips anyone who has unsubscribed, bounced or been deleted", async () => {
    const send = vi.fn(async () => {});
    for (const row of [{ unsubscribed_at: "x", bounced_at: null }, { unsubscribed_at: null, bounced_at: "x" }, null]) {
      expect(await run(fakeAdmin(row).admin, send)).toBe("stopped");
    }
    expect(send).not.toHaveBeenCalled();
  });

  it("tries again after a clear refusal", async () => {
    const { admin, sends } = fakeAdmin();
    expect(await run(admin, async () => { throw new SendRefused("daily limit"); })).toBe("refused");
    expect(sends).toHaveLength(0);
    expect(await run(admin, async () => {})).toBe("sent");
  });

  it("never tries again when it can't tell, such as after a timeout", async () => {
    const { admin, sends } = fakeAdmin();
    expect(await run(admin, async () => { throw new Error("timed out"); })).toBe("unknown");
    expect(sends).toMatchObject([{ status: "unknown" }]);
    expect(await run(admin, async () => {})).toBe("already");
  });
});

it("sentLastDay throws rather than reading a failed count as zero", async () => {
  const admin = {
    from: () => ({ select: () => ({ gte: async () => ({ count: null, error: null }) }) }),
  } as unknown as SupabaseClient;
  await expect(sentLastDay(admin, NOW)).rejects.toThrow();
});
