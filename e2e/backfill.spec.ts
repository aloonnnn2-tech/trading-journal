import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { createTestUser, deleteTestUser, getTrades, signIn, type TestUser } from "./fixtures/test-user";

/**
 * Several screenshots at once, in onboarding and from the normal button.
 *
 * Reading accuracy has its own harness (scripts/ocr-eval), so the reader's
 * ANSWERS are stubbed here, one per picture. What is tested is everything
 * around them: the queue, waiting out a busy reader, a picture that can't be
 * read, a repeated trade, a save that fails once, and what lands in the journal.
 */

const FIXTURE = path.join(process.cwd(), "scripts/ocr-eval/fixtures/stocks/Trading_View_Gallery-7-7.png");

const field = (value: string | number) => ({ value, confidence: 0.95, source: "beside its label" });
const reading = (core: Record<string, string | number>, extra: object = {}) => ({
  ok: true,
  core: Object.fromEntries(Object.entries(core).map(([k, v]) => [k, field(v)])),
  extra: [],
  warnings: [],
  duplicates: [],
  screenshotType: "closed_position",
  broker: null,
  log: { rawText: "" },
  ...extra,
});
const closed = (ticker: string, entry: number, exit: number) =>
  reading({ ticker, direction: "long", status: "closed", entry_price: entry, exit_price: exit, exit_date: "2026-12-01", shares: 10, stop_loss: entry - 5 });

let newUser: TestUser;
let oldUser: TestUser;
test.beforeAll(async () => {
  [newUser, oldUser] = await Promise.all([createTestUser({ firstRun: true }), createTestUser()]);
});
test.afterAll(async () => {
  await Promise.all([deleteTestUser(newUser.id), deleteTestUser(oldUser.id)]);
});

async function stubReader(page: Page, answers: (object | 429)[]) {
  let i = 0;
  await page.route("**/api/ocr/parse", async (route) => {
    const answer = answers[Math.min(i++, answers.length - 1)];
    if (answer === 429) await route.fulfill({ status: 429, headers: { "Retry-After": "1" }, json: { error: "Too many scans" } });
    else await route.fulfill({ json: answer });
  });
}

test("a new account imports several screenshots and lands on a journal that has them", async ({ page }) => {
  test.setTimeout(240_000);
  // Five pictures: three good (the reader is busy once), one repeat, one unreadable.
  await stubReader(page, [closed("ZZA", 100, 110), 429, closed("ZZB", 50, 45), closed("ZZA", 100, 110), reading({}), closed("ZZC", 20, 22)]);
  await signIn(page, newUser);
  await page.getByRole("button", { name: "No thanks, start empty" }).click({ timeout: 30_000 });
  await page.getByRole("button", { name: "YouTube", exact: true }).click();

  const drop = page.getByRole("dialog", { name: "Drop screenshots of your last 10 closed trades" });
  await expect(drop).toBeVisible({ timeout: 15_000 });
  await drop.locator('input[type="file"]').setInputFiles(Array(5).fill(FIXTURE));

  const list = page.getByRole("dialog", { name: "Check your trades" });
  await expect(list.getByText("5 screenshots read.")).toBeVisible({ timeout: 30_000 });
  // Escape and the backdrop don't throw the list away.
  await page.keyboard.press("Escape");
  await expect(list).toBeVisible();

  // The repeat is flagged, and removed by the user.
  const repeat = list.getByRole("listitem", { name: "ZZA" }).nth(1);
  await expect(repeat).toContainText("This looks the same as another one in this list.");
  await repeat.getByRole("button", { name: "Remove ZZA" }).click();

  // The unreadable one blocks saving until it is filled in by hand.
  const save = list.getByRole("button", { name: /^Save 4 trades$/ });
  await expect(save).toBeDisabled();
  await expect(list).toContainText("1 trade still needs your input");
  const blank = list.getByRole("listitem", { name: /^Screenshot \d$/ });
  await expect(blank).toContainText("Couldn't read this one.");
  await list.getByRole("button", { name: "Mark the 1 without a status as closed" }).click();
  await blank.getByLabel("Direction").selectOption("short");
  await blank.getByLabel("Ticker").fill("zzd");
  const typed = list.getByRole("listitem", { name: /^ZZD$/ });
  await expect(typed).toContainText("won't count toward your report yet");

  // One setup for all, and one trade that broke the rules.
  await list.getByLabel("Setup for all of them").fill("Breakout");
  await list.getByRole("button", { name: "Apply" }).click();
  const loser = list.getByRole("listitem", { name: "ZZB" });
  await loser.getByRole("group", { name: "Followed your rules?" }).getByRole("button", { name: "No" }).click();
  await loser.getByRole("button", { name: "Chased entry" }).click();

  await expect(list).toContainText("3 of 4 count toward your report");
  await save.click();
  await page.waitForURL(/\/trades$/, { timeout: 90_000 });
  await expect(list).toHaveCount(0);
  await expect(page.getByText("ZZC").filter({ visible: true }).first()).toBeVisible({ timeout: 30_000 });

  const trades = await getTrades(newUser.id);
  expect(trades.map((t) => t.ticker).sort()).toEqual(["ZZA", "ZZB", "ZZC", "ZZD"]);
  const zzb = trades.find((t) => t.ticker === "ZZB")!;
  expect(zzb).toMatchObject({ status: "closed", result: "loss", dollar_pl: -50, r_multiple: -1 });
  expect(zzb.custom_fields).toMatchObject({ trade_mistakes: ["Chased entry"] });
  // One "Breakout", on every trade: not one setup per row.
  const setups = trades.map((t) => t.trade_strategies.map((l) => l.strategies.name));
  expect(setups).toEqual(Array(4).fill(["Breakout"]));
  expect(new Set(trades.flatMap((t) => t.trade_strategies.map((l) => l.strategy_id))).size).toBe(1);
  // Before migration 0084 there is no column to keep the answer in.
  if ("rules_followed" in zzb) expect(zzb.rules_followed).toBe(false);
  else test.info().annotations.push({ type: "migration 0084", description: "not applied: rules answer not checked" });

  // First run is over for good.
  await page.goto("/dashboard");
  await page.waitForTimeout(1500);
  await expect(drop).toHaveCount(0);
});

test("a trade that fails to save stays to try again, and the others aren't saved twice", async ({ page }) => {
  test.setTimeout(180_000);
  await stubReader(page, [closed("ZZE", 10, 11), closed("ZZF", 10, 12)]);
  let posts = 0;
  await page.route("**/api/trades", async (route) => {
    if (route.request().method() === "POST" && ++posts === 2) await route.fulfill({ status: 500, json: { error: "Try that again." } });
    else await route.continue();
  });
  await signIn(page, oldUser);
  await page.goto("/trades");
  await page.getByRole("button", { name: "From screenshots" }).click();
  const dialog = page.getByRole("dialog", { name: "Trade from Screenshot" });
  await dialog.locator('input[type="file"]').setInputFiles([FIXTURE, FIXTURE]);

  const list = page.getByRole("dialog", { name: "Check your trades" });
  await list.getByRole("button", { name: "Save 2 trades" }).click({ timeout: 30_000 });
  await expect(list.getByRole("listitem", { name: "ZZF" })).toContainText("Try that again.", { timeout: 60_000 });
  await expect(list.getByRole("listitem", { name: "ZZE" })).toContainText("Saved");
  await list.getByRole("button", { name: "Save 1 trade", exact: true }).click();
  await expect(list).toHaveCount(0, { timeout: 60_000 });
  expect((await getTrades(oldUser.id)).map((t) => t.ticker).sort()).toEqual(["ZZE", "ZZF"]);
});
