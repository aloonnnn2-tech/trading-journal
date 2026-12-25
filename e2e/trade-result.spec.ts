import { expect, test, type Page } from "@playwright/test";
import { createTestUser, deleteTestUser, signIn, type TestUser } from "./fixtures/test-user";

/**
 * The Result of a closed trade. With no share count there is no P/L, and
 * every autosave of any other field used to put the user's Win/Loss back to
 * Break Even. With a P/L, Result is worked out from it and can't be picked.
 */

let user: TestUser;
test.beforeAll(async () => {
  user = await createTestUser();
});
test.afterAll(async () => {
  await deleteTestUser(user.id);
});

/** Runs `edit` and waits for the autosave it causes to be accepted. */
async function saving(page: Page, edit: () => Promise<unknown>) {
  const saved = page.waitForResponse(
    (res) => res.request().method() === "PATCH" && /\/api\/trades\/[0-9a-f-]{36}$/.test(res.url()),
    { timeout: 30_000 },
  );
  await edit();
  const res = await saved;
  expect(res.ok()).toBe(true);
  return res.json();
}

test("a picked result survives later edits, then follows the P/L", async ({ page }) => {
  await signIn(page, user);

  // Money in the account used to become the new trade's position size.
  const deposit = await page.request.post("/api/account/transactions", {
    headers: { origin: new URL(page.url()).origin },
    data: { amount: 500 },
  });
  expect(deposit.ok(), await deposit.text()).toBe(true);

  const created = await page.request.post("/api/trades", {
    headers: { origin: new URL(page.url()).origin },
    data: { core: { ticker: "XAUUSD", direction: "short", status: "closed", entry_price: 3638, exit_price: 3642 } },
  });
  expect(created.status(), await created.text()).toBe(201);
  const trade = await created.json();
  expect(trade.position_size).toBeNull();

  await page.goto(`/trades/${trade.id}`);
  await expect(page.getByText(/autosave on/i).first()).toBeVisible({ timeout: 30_000 });
  const select = page.locator("select").filter({ has: page.locator('option[value="break_even"]') });
  await expect(select).toHaveValue("break_even");
  await expect(select.locator('option[value="open"]')).toHaveCount(0);
  await expect(page.locator('[data-trade-field="position_size"] input')).toHaveValue("");

  await saving(page, () => select.selectOption("win"));
  // An edit that has nothing to do with the result.
  const after = await saving(page, () => page.locator('[data-trade-field="stop_loss"] input').fill("3650"));
  expect(after.result).toBe("win");
  await expect(select).toHaveValue("win");
  await page.reload();
  await expect(select).toHaveValue("win", { timeout: 30_000 });

  // 0.02 lots of gold is 2 oz. Short, up 4: a loss of 8, whatever was picked.
  const priced = await saving(page, () => page.locator('[data-trade-field="shares"] input').fill("0.02"));
  expect(priced).toMatchObject({ dollar_pl: -8, result: "loss" });
  await expect(page.getByTestId("calculated-result")).toHaveText("Loss");
  await expect(select).toHaveCount(0);
});
