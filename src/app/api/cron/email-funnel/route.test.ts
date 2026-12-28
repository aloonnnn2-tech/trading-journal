import { beforeEach, expect, it, vi } from "vitest";

const runFunnel = vi.hoisted(() => vi.fn(async () => ({ due: 0, sent: {}, bounced: 0, failures: [] })));
vi.mock("@/lib/email/run-funnel", () => ({ runFunnel }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));

import { POST } from "./route";

const call = (auth?: string) =>
  POST(new Request("https://x.test/api/cron/email-funnel", { method: "POST", headers: auth ? { authorization: auth } : {} }));

beforeEach(() => {
  vi.stubEnv("CRON_SECRET", "s3cret");
  runFunnel.mockClear();
});

it("runs only for the scheduler", async () => {
  expect((await call()).status).toBe(401);
  expect((await call("Bearer nope")).status).toBe(401);
  expect(runFunnel).not.toHaveBeenCalled();
  expect((await call("Bearer s3cret")).status).toBe(200);
  expect(runFunnel).toHaveBeenCalledTimes(1);
});
