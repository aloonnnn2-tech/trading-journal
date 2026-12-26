import { expect, test, type Page } from "@playwright/test";
import { createTestUser, deleteTestUser, signIn, type TestUser } from "./fixtures/test-user";

/** Forex and gold sized in lots, end to end. Needs migration 0084 on the dev project. */

let user: TestUser;
test.beforeAll(async () => {
  user = await createTestUser();
});
test.afterAll(async () => {
  await deleteTestUser(user.id);
});

async function saving(page: Page, edit: () => Promise<unknown>) {
  const saved = page.waitForResponse(
    (res) => res.request().method() === "PATCH" && /\/api\/trades\/[0-9a-f-]{36}$/.test(res.url()),
    { timeout: 30_000 },
  );
  await edit();
  const res = await saved;
  expect(res.ok(), await res.text()).toBe(true);
  return res.json();
}

test("a gold trade in lots: units, risk, P/L and result follow, and nothing writes back", async ({ page }) => {
  await signIn(page, user);
  const headers = { origin: new URL(page.url()).origin };
  await page.request.post("/api/account/transactions", { headers, data: { amount: 500 } });
  const created = await page.request.post("/api/trades", {
    headers,
    data: { core: { ticker: "XAUUSD", direction: "short", status: "open", entry_price: 3638, stop_loss: 3648 } },
  });
  expect(created.status(), await created.text()).toBe(201);
  const { id } = await created.json();

  await page.goto(`/trades/${id}`);
  await expect(page.getByText(/autosave on/i).first()).toBeVisible({ timeout: 30_000 });
  const lots = page.getByTestId("lots-field").locator("input");
  const sized = await saving(page, () => lots.fill("0.02"));
  expect(sized).toMatchObject({ lots: 0.02, contract_size: 100, shares: 2, dollar_amount: 7276, risk_amount: 20, risk_percent: 4 });
  await expect(page.getByTestId("lots-units")).toHaveText("= 2 oz");

  // On margin: the full $7,276 is not cash tied up.
  await page.goto("/dashboard");
  await expect(page.locator("body")).not.toContainText("-$6,776");
  await page.goto(`/trades/${id}`);

  const entry = page.locator('[data-trade-field="entry_price"] input');
  const moved = await saving(page, () => entry.fill("3640"));
  expect(moved).toMatchObject({ lots: 0.02, shares: 2, dollar_amount: 7280, risk_amount: 16 });

  await saving(page, () => page.locator('[data-trade-field="exit_price"] input').fill("3642"));
  const status = page.locator("select").filter({ has: page.locator('option[value="expired"]') });
  const closed = await saving(page, () => status.selectOption("closed"));
  expect(closed).toMatchObject({ dollar_pl: -4, result: "loss" });
  await expect(page.getByTestId("calculated-result")).toHaveText("Loss");

  await page.reload();
  await expect(lots).toHaveValue("0.02", { timeout: 30_000 });
  await lots.scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath("card.png") });
});

test("Quick trade takes lots for a currency pair", async ({ page }) => {
  await signIn(page, user);
  await page.getByRole("button", { name: "Quick trade" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Ticker").fill("EURUSD");
  await dialog.getByLabel("Entry Price").fill("1.1");
  await dialog.getByLabel("Lots").fill("0.05");
  await expect(dialog.getByTestId("quick-lot-units")).toHaveText("= 5,000 EUR, worth $5,500");
  await expect(dialog.getByLabel("Dollar Amount")).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath("quick.png") });
  const posted = page.waitForResponse((r) => r.request().method() === "POST" && /\/api\/trades$/.test(r.url()));
  await dialog.getByRole("button", { name: "Create trade" }).click();
  expect(await (await posted).json()).toMatchObject({ lots: 0.05, contract_size: 100_000, shares: 5000, dollar_amount: 5500 });
});

test("yen P/L is in dollars, a pair with no dollar has none, and Insights says it was left out", async ({ page }) => {
  await signIn(page, user);
  const headers = { origin: new URL(page.url()).origin };
  const log = async (core: Record<string, unknown>) => {
    const res = await page.request.post("/api/trades", {
      headers,
      data: { core: { direction: "long", status: "closed", exit_date: "2026-12-02", entry_date: "2026-12-01", ...core } },
    });
    expect(res.status(), await res.text()).toBe(201);
    return res.json();
  };
  const yen = await log({ ticker: "USDJPY", lots: 1, entry_price: 150, exit_price: 151 });
  expect(yen).toMatchObject({ shares: 100_000, contract_size: 100_000, result: "win" });
  expect(yen.dollar_pl).toBeCloseTo(662.25, 2);
  const cross = await log({ ticker: "EURGBP", lots: 1, entry_price: 0.85, exit_price: 0.86 });
  // No P/L in dollars, but the prices still say it won.
  expect(cross).toMatchObject({ dollar_pl: null, result: "win" });

  await page.goto("/insights");
  await expect(page.getByTestId("without-pl")).toContainText("1 closed trade left out because the pair has no dollar in it");
});

test("retyping the ticker keeps the lots, and an old yen trade can be turned into dollars", async ({ page }) => {
  await signIn(page, user);
  const headers = { origin: new URL(page.url()).origin };
  const log = async (core: Record<string, unknown>) => {
    const data: Record<string, unknown> = { core: { direction: "long", ...core } };
    const res = await page.request.post("/api/trades", { headers, data });
    expect(res.status(), await res.text()).toBe(201);
    return res.json();
  };
  const settled = (id: string, want: Record<string, unknown>) =>
    expect
      .poll(async () => (await page.request.get(`/api/trades/${id}`)).json(), { timeout: 20_000 })
      .toMatchObject(want);

  const gold = await log({ ticker: "XAUUSD", status: "open", entry_price: 50, lots: 0.1, contract_size: 100 });
  await page.goto(`/trades/${gold.id}`);
  await expect(page.getByText(/autosave on/i).first()).toBeVisible({ timeout: 30_000 });
  const ticker = page.getByPlaceholder("AAPL").first();
  await ticker.click();
  await page.keyboard.press("End");
  // Slower than the autosave, so the half-typed ticker is saved on the way.
  for (let i = 0; i < 4; i++) await page.keyboard.press("Backspace", { delay: 50 });
  await page.waitForTimeout(1500);
  await page.keyboard.type("GUSD", { delay: 100 });
  await page.keyboard.press("Tab");
  await expect(page.getByTestId("lots-field").locator("input")).toHaveValue("0.1");
  await settled(gold.id, { ticker: "XAGUSD", lots: 0.1, contract_size: 5000, shares: 500 });

  const yen = await log({
    ticker: "USDJPY", status: "closed", entry_price: 150, exit_price: 151, stop_loss: 149, shares: 10_000, risk_amount: 10_000,
    entry_date: "2026-12-01", exit_date: "2026-12-02",
  });
  // As it was saved before lots existed: units only, yen counted as dollars.
  const old = await page.request.patch(`/api/trades/${yen.id}`, {
    headers,
    data: { core: { lots: null, contract_size: null, shares: 10_000 } },
  });
  expect(await old.json()).toMatchObject({ lots: null, dollar_pl: 10_000 });
  await page.goto(`/trades/${yen.id}`);
  const notice = page.getByTestId("old-size");
  await notice.scrollIntoViewIfNeeded();
  await page.screenshot({ path: test.info().outputPath("old-size.png") });
  await notice.getByRole("button", { name: "Convert to dollars" }).click();
  await expect(page.getByTestId("old-size")).toHaveCount(0);
  await settled(yen.id, { lots: 0.1, shares: 10_000, risk_amount: 67.11, result: "win" });
  const after = await (await page.request.get(`/api/trades/${yen.id}`)).json();
  expect(after.dollar_pl).toBeCloseTo(66.23, 2);
});
