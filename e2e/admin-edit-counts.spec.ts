import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import { createTestUser, deleteTestUser, signIn, type TestUser } from "./fixtures/test-user";

/**
 * "Trades edited" on the admin user page counts trades, not autosaves, with
 * the editing bursts under it. Needs migration 0083 on the dev project.
 */

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { autoRefreshToken: false, persistSession: false },
});

let adminUser: TestUser;
let trader: TestUser;

test.beforeAll(async () => {
  adminUser = await createTestUser();
  trader = await createTestUser();
  const { error } = await admin.from("user_settings").update({ is_admin: true }).eq("user_id", adminUser.id);
  if (error) throw new Error(`could not make the test admin: ${error.message}`);
});
test.afterAll(async () => {
  await deleteTestUser(adminUser.id);
  await deleteTestUser(trader.id);
});

test("six autosaves on two trades read as 2 trades edited, in 4 bursts", async ({ page }) => {
  const start = Date.now() - 60 * 60 * 1000;
  const edit = (tradeId: string, seconds: number) => ({
    user_id: trader.id,
    session_id: "server",
    event_name: "trade_edited",
    event_props: { tradeId },
    created_at: new Date(start + seconds * 1000).toISOString(),
  });
  const first = crypto.randomUUID();
  const second = crypto.randomUUID();
  // A pause of exactly 10 seconds is still the same burst.
  const { error } = await admin
    .from("analytics_events")
    .insert([edit(first, 0), edit(first, 2), edit(first, 12), edit(first, 30), edit(second, 1), edit(second, 60)]);
  expect(error).toBeNull();

  await signIn(page, adminUser);
  await page.goto(`/admin/users/${trader.id}`);
  const row = page.getByRole("listitem").filter({ hasText: "Trades edited" });
  await expect(row).toContainText("4 editing bursts · 2.0 per trade");
  await expect(row.locator("> span").last()).toHaveText("2");
  await row.scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath("admin-user.png") });

  await page.goto("/admin/analytics");
  await expect(page).toHaveURL(/\/admin\/analytics/);
  await expect(page.getByRole("heading").first()).toBeVisible();
});

test("a save that changes nothing is not logged as an edit", async ({ page }) => {
  await signIn(page, trader);
  const headers = { origin: new URL(page.url()).origin };
  const created = await page.request.post("/api/trades", { headers, data: { core: { ticker: "AAPL" } } });
  expect(created.status(), await created.text()).toBe(201);
  const { id } = await created.json();
  const save = async (stop_loss: number) => {
    const res = await page.request.patch(`/api/trades/${id}`, { headers, data: { core: { stop_loss } } });
    expect(res.ok(), await res.text()).toBe(true);
    expect((await res.json()).stop_loss).toBe(stop_loss);
  };
  const edits = async () => {
    const { count } = await admin
      .from("analytics_events")
      .select("id", { count: "exact", head: true })
      .eq("event_name", "trade_edited")
      .contains("event_props", { tradeId: id });
    return count;
  };

  await save(90);
  await expect.poll(edits).toBe(1);
  await save(90);
  await save(95);
  // Logged after the response, so wait for the last real edit, then settle.
  await expect.poll(edits).toBe(2);
  await page.waitForTimeout(2000);
  expect(await edits()).toBe(2);
});
