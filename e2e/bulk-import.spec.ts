import ExcelJS from "exceljs";
import { expect, test, type Page } from "@playwright/test";
import { createTestUser, deleteTestUser, getTrades, signIn, type TestUser } from "./fixtures/test-user";

/** Many past trades at once, pasted or from a file (src/app/trades/import). */

const SHOTS = process.env.SHOTS;

let paster: TestUser;
let uploader: TestUser;
let newUser: TestUser;
test.beforeAll(async () => {
  [paster, uploader, newUser] = await Promise.all([createTestUser(), createTestUser(), createTestUser({ firstRun: true })]);
});
test.afterAll(async () => {
  await Promise.all([paster, uploader, newUser].map((u) => deleteTestUser(u.id)));
});

const TICKERS = Array.from({ length: 15 }, (_, i) => `ZZ${String.fromCharCode(65 + i)}`);
const day = (n: number) => `2026-11-${String(n).padStart(2, "0")}`;
const list = (page: Page) => page.getByRole("region", { name: "Check your trades" });
const done = (page: Page) => page.getByRole("region", { name: "Import finished" });

test("pasted rows: one is fixed, all 15 are saved once, and pasting them again adds nothing", async ({ page }) => {
  test.setTimeout(180_000);
  // As copied from a spreadsheet: tabs, dollar signs, Buy and Sell.
  const header = ["Symbol", "Side", "Entry Date", "Buy Price", "Exit Date", "Sell Price", "Qty", "Stop", "Setup", "Notes"].join("\t");
  const rows = TICKERS.map((t, i) =>
    [t, i % 5 === 4 ? "Sell" : "Buy", day(i + 1), "$1,100.00", day(i + 3), i % 3 === 0 ? "$1,080.00" : "$1,150.00", 10, "", i < 8 ? "Breakout" : "Pullback", "from my sheet"].join("\t"),
  );
  const broken = rows.map((r, i) => (i === 6 ? r.replace("$1,100.00", "eleven") : r));
  const paste = async (lines: string[]) => {
    await page.goto("/trades/import");
    await page.getByLabel("Paste your trades").fill([header, ...lines].join("\n"));
    await page.getByRole("button", { name: "Read these rows" }).click();
  };

  await signIn(page, paster);
  await paste(broken);
  await expect(list(page)).toContainText("15 trades read. 1 needs fixing first.", { timeout: 30_000 });
  // The bad row is first, open, says what is wrong, and stops the save.
  const bad = list(page).getByRole("listitem").filter({ hasText: "ZZG" }).first();
  await expect(bad).toContainText('Couldn\'t read the entry price: "eleven".');
  await expect(list(page).getByRole("button", { name: "Save 15 trades" })).toBeDisabled();
  if (SHOTS) {
    await page.screenshot({ path: `${SHOTS}/import-review.png`, fullPage: true });
    await page.evaluate(() => document.documentElement.classList.add("dark"));
    await page.screenshot({ path: `${SHOTS}/import-review-dark.png` });
    await page.evaluate(() => document.documentElement.classList.remove("dark"));
  }
  expect(await getTrades(paster.id)).toHaveLength(0);
  await bad.getByLabel("Entry Price").fill("1100");
  await expect(list(page)).toContainText("15 of 15 count toward your report");
  await list(page).getByRole("button", { name: "Save 15 trades" }).click();

  await expect(done(page)).toContainText("Added 15 trades.", { timeout: 30_000 });
  await expect(done(page)).toContainText("Your pattern report is ready.", { timeout: 15_000 });
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/import-done.png` });
  const saved = await getTrades(paster.id);
  expect(saved).toHaveLength(15);
  expect(saved.find((t) => t.ticker === "ZZG")).toMatchObject({ status: "closed", entry_price: 1100, shares: 10 });
  expect(saved.find((t) => t.ticker === "ZZE")).toMatchObject({ direction: "short" });
  expect(saved.filter((t) => t.trade_strategies[0]?.strategies.name === "Breakout")).toHaveLength(8);
  expect(saved.filter((t) => t.trade_strategies[0]?.strategies.name === "Pullback")).toHaveLength(7);
  expect(Object.values(saved[0].custom_fields)).toContain("from my sheet");

  // The report reads them, setups included.
  await page.goto("/insights");
  await expect(page.getByRole("heading", { name: "Your pattern report" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/^(Breakout|Pullback)$/).first()).toBeVisible();

  await paste(rows);
  await expect(list(page)).toContainText("All of them are already in your journal", { timeout: 30_000 });
  await expect(list(page).getByRole("button", { name: "Nothing to add" })).toBeDisabled();
  // The server holds the same line when the page isn't asked.
  const direct = await page.request.post("/api/trades/import", {
    data: {
      rows: [{ t: "ZZA", d: "long", ed: day(1), e: "1100", xd: day(3), x: "1080", q: "10" }],
      mapping: { t: "ticker", d: "direction", ed: "entry_date", e: "entry_price", xd: "exit_date", x: "exit_price", q: "shares" },
    },
  });
  expect(await direct.json()).toMatchObject({ imported: 0, skipped: 1 });
  expect(await getTrades(paster.id)).toHaveLength(15);
});

test("a file with other column names: the odd ones are matched by hand, and the date order is asked", async ({ page }) => {
  test.setTimeout(180_000);
  // 03/04/2026 all the way down: nothing in the file settles day or month.
  const csv = (from: number) =>
    ["Account,U1", "Ticker,Long/Short,Opened on,Entry,Close Date,Exit,Shares,Colour",
      ...TICKERS.slice(from).map((t, i) => `${t},long,0${(i % 9) + 1}/10/2026,50,0${(i % 9) + 1}/11/2026,55,${i === 0 ? "" : 20},red`)].join("\n");
  const upload = async (text: string) => {
    await page.goto("/trades/import");
    await page.getByLabel("Or upload a file").setInputFiles({ name: "broker.csv", mimeType: "text/csv", buffer: Buffer.from(text) });
  };
  await signIn(page, uploader);
  await upload(csv(2));
  const columns = page.getByRole("region", { name: "Match columns" });
  await expect(columns).toContainText("Not found yet: Entry date.", { timeout: 30_000 });
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/import-columns.png`, fullPage: true });
  await columns.getByLabel(/^Opened on/).selectOption("entry_date");
  await expect(columns.getByRole("button", { name: "Check the trades" })).toBeDisabled();
  await columns.getByRole("button", { name: "March 4" }).click();
  await columns.getByRole("button", { name: "Check the trades" }).click();

  await expect(list(page)).toContainText("Not used: Colour");
  await expect(list(page)).toContainText("12 of 13 count toward your report");
  await list(page).getByLabel("Shares for the 1 without a size").fill("20");
  await list(page).getByRole("button", { name: "Fill in" }).click();
  await expect(list(page)).toContainText("13 of 13 count toward your report");
  await list(page).getByRole("button", { name: "Save 13 trades" }).click();
  await expect(done(page)).toContainText("Added 13 trades.", { timeout: 30_000 });
  const saved = await getTrades(uploader.id);
  expect(String(saved.find((t) => t.ticker === "ZZC")?.entry_date)).toContain("2026-01-10");

  // The example file opens straight into the list.
  const example = await (await page.request.get("/example-trades.csv")).text();
  await upload(example);
  await expect(list(page)).toContainText("3 trades read. Check them, then save.", { timeout: 30_000 });
  await expect(list(page)).toContainText("3 of 3 count toward your report");
  if (SHOTS) {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: `${SHOTS}/import-phone.png` });
  }
});

test("a new account can go from its first screen to a pasted import, which ends first run", async ({ page }) => {
  test.setTimeout(180_000);
  await signIn(page, newUser);
  await page.getByRole("button", { name: "Log my own trades" }).click({ timeout: 30_000 });
  await page.getByRole("button", { name: "YouTube", exact: true }).click();
  const first = page.getByRole("dialog", { name: "Drop screenshots of your last 10 closed trades" });
  await first.getByRole("button", { name: "Paste rows or upload a CSV instead" }).click();
  await page.waitForURL(/\/trades\/import/, { timeout: 60_000 });

  // Leaving without importing goes back to the first screen.
  await page.goBack();
  await expect(first).toBeVisible({ timeout: 30_000 });
  await first.getByRole("button", { name: "Paste rows or upload a CSV instead" }).click();
  await page.getByLabel("Paste your trades").fill("Symbol,Side,Entry Date,Entry,Exit Date,Exit,Qty\nZZQ,long,2026-11-02,10,2026-11-05,11,100");
  await page.getByRole("button", { name: "Read these rows" }).click();
  await list(page).getByRole("button", { name: "Save 1 trade" }).click();
  await expect(done(page)).toContainText("1 of 10 closed trades logged. 9 to go", { timeout: 30_000 });
  await page.getByRole("link", { name: "See your trades" }).click();
  await expect(page.locator(":visible", { hasText: /^ZZQ$/ }).first()).toBeVisible({ timeout: 30_000 });
  await page.reload();
  await page.waitForTimeout(2000);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("an Excel file with a title and a blank column name, a paste with an empty first cell, and one row the database refuses", async ({ page }) => {
  test.setTimeout(180_000);
  const user = await createTestUser();
  try {
    await signIn(page, user);
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Trades");
    sheet.addRow(["My broker"]);
    sheet.addRow([null, "Symbol", "Side", "Entry Date", "Entry", "Exit Date", "Exit", "Qty", "Result"]);
    sheet.addRow([1, "ZXA", "Buy", new Date("2026-11-02T00:00:00Z"), 100, new Date("2026-11-05T00:00:00Z"), 110, 5, "$50.00"]);
    await page.goto("/trades/import");
    await page.getByLabel("Or upload a file").setInputFiles({
      name: "broker.xlsx",
      mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      buffer: Buffer.from(await workbook.xlsx.writeBuffer()),
    });
    await expect(list(page)).toContainText("1 trade read. Check them, then save.", { timeout: 30_000 });
    await list(page).getByRole("button", { name: "Save 1 trade" }).click();
    await expect(done(page)).toContainText("Added 1 trade.", { timeout: 30_000 });
    await expect(done(page).getByText("imported with issues")).toHaveCount(0);

    await page.goto("/trades/import");
    await page.getByLabel("Paste your trades").fill(
      ["\tSymbol\tCompany\tSide\tEntry Date\tEntry\tExit Date\tExit\tQty", "1\tZXB\tFine\tBuy\t2026-11-02\t10\t2026-11-05\t11\t5", `2\tZXC\t${"x".repeat(500)}\tBuy\t2026-11-02\t10\t2026-11-05\t11\t5`].join("\n"),
    );
    await page.getByRole("button", { name: "Read these rows" }).click();
    // Fixes aren't thrown away without asking.
    await list(page).getByRole("button", { name: "Edit ZXB" }).click();
    await list(page).getByRole("listitem", { name: "ZXB" }).getByLabel("Shares").fill("7");
    page.once("dialog", (d) => void d.dismiss());
    await list(page).getByRole("button", { name: "Start over" }).click();
    await list(page).getByRole("button", { name: "Save 2 trades" }).click();
    await expect(done(page)).toContainText("Added 1 trade.", { timeout: 30_000 });
    await expect(done(page)).toContainText("ZXC: not saved: one of its values is too long or out of range");
    const saved = await getTrades(user.id);
    expect(saved.map((t) => t.ticker).sort()).toEqual(["ZXA", "ZXB"]);
    expect(saved.find((t) => t.ticker === "ZXB")).toMatchObject({ shares: 7, entry_price: 10 });
  } finally {
    await deleteTestUser(user.id);
  }
});

test("a file picked before the page has started up is still read", async ({ page }) => {
  await signIn(page, uploader);
  // Hold the page's scripts back until the file is in.
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/_next\/static\/.*\.js/, async (route) => {
    await held;
    await route.continue();
  });
  await page.goto("/trades/import", { waitUntil: "commit" });
  const csv = "Symbol,Side,Entry Date,Entry,Exit Date,Exit,Qty\nZZEARLY,long,2026-11-02,50,2026-11-05,55,10";
  await page.locator('input[type="file"]').setInputFiles({ name: "early.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
  release();
  await expect(list(page)).toContainText("1 trade read.", { timeout: 30_000 });
});
