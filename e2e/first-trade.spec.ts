import { expect, test, type Page } from "@playwright/test";
import { createTestUser, deleteTestUser, getUserTickers, signIn, type TestUser } from "./fixtures/test-user";

/**
 * First run (Alon, 2026-11-19), in this order:
 *   1. "Welcome to Trading Lenz", with a sample report to look at first;
 *   2. "How did you hear about us?";
 *   3. "Drop screenshots of your last 10 closed trades" (Dec 2026; it asked
 *      for one trade before) -- the screenshot import, with a sample to try,
 *      Quick trade for typing one, and a skip -- in place of the tour, which
 *      stays in the menu. The import itself: backfill.spec.ts.
 * The sample report (/sample-report) never puts a trade in the account.
 *
 * Goal it is held to: a new account's first trade in under two minutes.
 */

let sampleUser: TestUser;
let typingUser: TestUser;
let demoUser: TestUser;
let lookingUser: TestUser;
test.beforeAll(async () => {
  sampleUser = await createTestUser({ firstRun: true });
  typingUser = await createTestUser({ firstRun: true });
  demoUser = await createTestUser();
  lookingUser = await createTestUser({ firstRun: true });
});
test.afterAll(async () => {
  await deleteTestUser(sampleUser.id);
  await deleteTestUser(typingUser.id);
  await deleteTestUser(demoUser.id);
  await deleteTestUser(lookingUser.id);
});

const welcome = (page: Page) => page.getByRole("dialog", { name: "Welcome to Trading Lenz" });
const heardFrom = (page: Page) => page.getByRole("dialog", { name: "How did you hear about us?" });
const firstTrade = (page: Page) => page.getByRole("dialog", { name: "Drop screenshots of your last 10 closed trades" });

/** Welcome (own trades) and the question, the way a new user meets them. */
async function throughWelcome(page: Page, heard: string) {
  await expect(welcome(page)).toBeVisible({ timeout: 30_000 });
  await welcome(page).getByRole("button", { name: "Log my own trades" }).click();
  await expect(heardFrom(page)).toBeVisible({ timeout: 15_000 });
  await heardFrom(page).getByRole("button", { name: heard, exact: true }).click();
}

test("welcome, then the question, then the sample trade: logged in under two minutes", async ({ page }) => {
  test.setTimeout(180_000);
  const started = Date.now();
  await signIn(page, sampleUser);

  // The welcome comes first, with the tour pointed to rather than started.
  await expect(welcome(page)).toBeVisible({ timeout: 30_000 });
  await expect(welcome(page).getByRole("button", { name: "See a sample report" })).toBeVisible();
  await expect(welcome(page)).toContainText("Guided tours");
  await expect(heardFrom(page)).toHaveCount(0);
  await expect(firstTrade(page)).toHaveCount(0);
  await throughWelcome(page, "YouTube");

  // Then the first trade, not the tour -- explained in three steps first.
  await expect(firstTrade(page)).toBeVisible({ timeout: 15_000 });
  await expect(firstTrade(page)).toContainText("Take a screenshot of each trade");
  await expect(firstTrade(page)).toContainText("Drop them all in the box below.");
  await expect(firstTrade(page)).toContainText("Check the list and save.");
  await expect(firstTrade(page).getByText("Click, paste, or drag your screenshots here")).toBeVisible();
  await expect(page.getByRole("region", { name: "Guided tour" })).toHaveCount(0);

  await firstTrade(page).getByRole("button", { name: /try a sample trade/i }).click();
  const sample = page.getByRole("dialog", { name: "Your sample trade" });
  const create = sample.getByRole("button", { name: "Create trade" });
  await expect(create).toBeEnabled({ timeout: 90_000 });
  await expect(sample.getByLabel("Ticker")).toHaveValue("AAPL");
  await create.click();

  await page.waitForURL(/\/trades\/[0-9a-f-]{36}/, { timeout: 60_000 });
  await expect(page.locator('[data-trade-field="ticker"] input')).toHaveValue("AAPL", { timeout: 30_000 });
  const seconds = (Date.now() - started) / 1000;
  console.log(`first trade logged ${seconds.toFixed(1)}s after signing in`);
  expect(seconds).toBeLessThan(120);

  // First run is over for good.
  await page.goto("/dashboard");
  await expect(page.getByRole("button", { name: "Quick trade" }).first()).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(1500);
  await expect(welcome(page)).toHaveCount(0);
  await expect(firstTrade(page)).toHaveCount(0);
});

test("'Type it in instead' opens Quick trade; closing it comes back; creating a trade ends first run", async ({ page }) => {
  test.setTimeout(180_000);
  await signIn(page, typingUser);
  await throughWelcome(page, "TikTok");
  await expect(firstTrade(page)).toBeVisible({ timeout: 15_000 });

  // Only "Skip for now" skips: a stray Escape or backdrop tap leaves it open.
  await page.keyboard.press("Escape");
  await page.mouse.click(5, 5);
  await page.waitForTimeout(500);
  await expect(firstTrade(page)).toBeVisible();

  const quick = page.getByRole("dialog", { name: "Quick Trade" });
  await firstTrade(page).getByRole("button", { name: "Type it in instead" }).click();
  await expect(quick).toBeVisible({ timeout: 15_000 });
  await expect(firstTrade(page)).toHaveCount(0);

  // Closed without a trade: back to the first-trade screen.
  await page.keyboard.press("Escape");
  await expect(firstTrade(page)).toBeVisible({ timeout: 10_000 });

  await firstTrade(page).getByRole("button", { name: "Type it in instead" }).click();
  await expect(quick).toBeVisible({ timeout: 15_000 });
  await quick.getByLabel("Ticker").fill("ZZQA");
  await quick.getByRole("button", { name: "Create trade" }).click();
  await page.waitForURL(/\/trades\/[0-9a-f-]{36}/, { timeout: 60_000 });
  await page.waitForTimeout(1000);
  await expect(firstTrade(page)).toHaveCount(0);
  await expect(heardFrom(page)).toHaveCount(0);
});

const SHOTS = process.env.SHOTS;

test("the sample report: opened from the welcome, cleared in one click, and nothing lands in the account", async ({ page }) => {
  test.setTimeout(180_000);
  const started = Date.now();
  await signIn(page, lookingUser);
  await expect(welcome(page)).toBeVisible({ timeout: 30_000 });
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/welcome.png` });
  await welcome(page).getByRole("button", { name: "See a sample report" }).click();
  await page.waitForURL(/\/sample-report/, { timeout: 60_000 });
  const heading = page.getByRole("heading", { name: "Sample pattern report" });
  await expect(heading).toBeVisible({ timeout: 30_000 });
  expect((Date.now() - started) / 1000).toBeLessThan(60);

  // The whole report, marked as a sample, with nothing on top of it.
  await expect(page.getByText("You're looking at sample trades.")).toBeVisible();
  await expect(page.getByText("Chased entry").first()).toBeVisible();
  await expect(page.getByText("80%")).toBeVisible();
  await expect(page.getByRole("table").getByText("Sample", { exact: true })).toHaveCount(15);
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // A refresh neither covers it nor ends first run.
  await page.reload();
  await expect(heading).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(2500);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  if (SHOTS) {
    await page.screenshot({ path: `${SHOTS}/sample.png`, fullPage: true });
    await page.evaluate(() => document.documentElement.classList.add("dark"));
    await page.screenshot({ path: `${SHOTS}/sample-dark.png` });
    await page.evaluate(() => document.documentElement.classList.remove("dark"));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: `${SHOTS}/sample-phone.png` });
    await page.setViewportSize({ width: 1280, height: 720 });
  }

  await page.getByRole("button", { name: "Clear sample and log my own trades" }).click();
  await expect(heardFrom(page)).toBeVisible({ timeout: 30_000 });
  await heardFrom(page).getByRole("button", { name: "YouTube", exact: true }).click();
  await expect(firstTrade(page)).toBeVisible({ timeout: 15_000 });

  // From the import screen too, without asking the question again.
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/first-trade.png` });
  await firstTrade(page).getByRole("button", { name: "See a sample report first" }).click();
  await expect(heading).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Clear sample and log my own trades" }).click();
  await expect(firstTrade(page)).toBeVisible({ timeout: 30_000 });
  await expect(heardFrom(page)).toHaveCount(0);
  await firstTrade(page).getByRole("button", { name: "Skip for now" }).click();

  // Nothing of it is in the account.
  expect(await getUserTickers(lookingUser.id)).toEqual([]);
  await page.goto("/insights");
  await expect(page.locator("#main-content").getByText("0 of 10 closed trades logged.")).toBeVisible({ timeout: 30_000 });

  // First run over: from the empty journal, clearing opens the import.
  await page.goto("/trades");
  await page.getByRole("link", { name: "See a sample report" }).click();
  await expect(heading).toBeVisible({ timeout: 30_000 });
  await page.getByRole("button", { name: "Clear sample and log my own trades" }).click();
  await expect(page.getByRole("dialog", { name: "Trade from Screenshot" })).toBeVisible({ timeout: 30_000 });
});

// The demo journal is no longer offered, but accounts that took it still have it.
test("an account with the demo journal keeps its own trade when it switches", async ({ page }) => {
  test.setTimeout(180_000);
  await signIn(page, demoUser);
  const started = await page.request.post("/api/demo", { data: { action: "start" } });
  expect(started.ok(), await started.text()).toBe(true);
  const own = await page.request.post("/api/trades", { data: { core: { ticker: "ZZQD", direction: "long", status: "open" } } });
  expect(own.ok(), await own.text()).toBe(true);

  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Switch to my own journal" }).click();
  const confirm = page.getByRole("dialog", { name: "Switch to your own journal?" });
  await expect(confirm).toContainText("Trades you logged yourself stay");
  await confirm.getByRole("button", { name: "Remove the demo and switch" }).click();
  await expect(page.getByRole("button", { name: "Switch to my own journal" })).toHaveCount(0, { timeout: 60_000 });
  await expect.poll(() => getUserTickers(demoUser.id), { timeout: 15_000 }).toEqual(["ZZQD"]);
});
