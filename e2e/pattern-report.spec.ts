import { expect, test, type Page } from "@playwright/test";
import { createTestUser, deleteTestUser, signIn, type TestUser } from "./fixtures/test-user";

/** The free pattern report: closed at 9 closed trades, open at 10, for a free account. */

let user: TestUser;
test.beforeAll(async () => {
  user = await createTestUser();
});
test.afterAll(async () => {
  await deleteTestUser(user.id);
});

async function addTrade(page: Page, over: Record<string, unknown>, customFields?: Record<string, unknown>): Promise<string> {
  const core = {
    ticker: "ZZP", direction: "long", status: "closed", entry_price: 100, exit_price: 110, stop_loss: 95, shares: 10, risk_amount: 50,
    entry_date: "2026-12-01T15:00:00.000Z", exit_date: "2026-12-03T15:00:00.000Z", ...over,
  };
  const res = await page.request.post("/api/trades", { data: { core, customFields } });
  expect(res.status(), await res.text()).toBe(201);
  return ((await res.json()) as { id: string }).id;
}

test("opens at ten closed trades and names the setup, the mistake and the rules", async ({ page }) => {
  test.setTimeout(180_000);
  await signIn(page, user);
  const made = await page.request.post("/api/strategies", { data: { name: "Breakout" } });
  expect(made.ok(), await made.text()).toBe(true);
  const strategy = (await made.json()) as { id?: string; strategy?: { id: string } };
  const strategyId = strategy.strategy?.id ?? strategy.id;

  // 4 winners on one setup, 3 tagged losers, 2 more: nine. Plus one open,
  // which must not count.
  const winners = await Promise.all([1, 2, 3, 4].map(() => addTrade(page, {})));
  await Promise.all([
    ...[1, 2, 3].map(() => addTrade(page, { exit_price: 90 }, { trade_mistakes: ["Chased entry"] })),
    ...[1, 2].map(() => addTrade(page, {})),
    addTrade(page, { status: "open", exit_price: null, exit_date: null }),
    ...winners.map(async (id) => {
      const res = await page.request.put(`/api/trades/${id}/strategies`, { data: { strategyIds: [strategyId] } });
      expect(res.ok(), await res.text()).toBe(true);
    }),
  ]);

  await page.goto("/insights");
  await expect(page.getByText(/opens at 10 closed trades. You have 9/)).toBeVisible({ timeout: 30_000 });

  await addTrade(page, {});
  await page.reload();
  const report = page.locator('[data-shot="patterns"]');
  await expect(report).toContainText("Best setup", { timeout: 30_000 });
  await expect(report).toContainText("Breakout");
  await expect(report).toContainText("+2.00R per trade");
  await expect(report).toContainText("4 trades, 4 winners");
  await expect(report).toContainText("Early read");
  await expect(report).toContainText("Chased entry");
  await expect(report).toContainText("Not answered yet");
  // The full ranking stays a paid feature.
  await expect(page.getByText("Available on the paid plan").first()).toBeVisible();

  if (process.env.SHOTS) {
    await page.screenshot({ path: `${process.env.SHOTS}/report-desktop.png` });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => localStorage.setItem("theme", "dark"));
    await page.reload();
    await expect(report).toContainText("Best setup", { timeout: 30_000 });
    await page.screenshot({ path: `${process.env.SHOTS}/report-phone.png` });
  }
});
