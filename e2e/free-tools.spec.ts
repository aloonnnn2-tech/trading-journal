import { expect, test, type Page } from "@playwright/test";
import { FREE_TOOLS, FREE_TOOLS_HUB } from "../src/lib/free-tools";
import { createTestUser, deleteTestUser, signIn, type TestUser } from "./fixtures/test-user";

/**
 * The free-tool pages (src/lib/free-tools.ts plus the /free-tools hub), end
 * to end: every one opens signed out AND signed in -- unlike "/", which sends
 * a signed-in visitor to /dashboard -- with nothing overflowing a 375px
 * phone; the interactive ones answer as you type; the landing page footer
 * and the hub link to them. The math is unit-tested in src/lib.
 */

const PAGES = [FREE_TOOLS_HUB, ...FREE_TOOLS.map((t) => t.path)];

let user: TestUser;

test.beforeAll(async () => {
  user = await createTestUser();
});
test.afterAll(async () => {
  await deleteTestUser(user.id);
});

async function expectNoHorizontalScroll(page: Page) {
  const { scrollWidth, innerWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(scrollWidth).toBeLessThanOrEqual(innerWidth);
}

test("every free-tool page opens signed out, on a phone, without horizontal scroll", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  for (const path of PAGES) {
    await page.goto(path);
    await expect(page, path).toHaveURL(new RegExp(`${path}$`));
    await expect(page.getByRole("heading", { level: 1 }), path).toHaveCount(1);
    await expect(
      page.locator("footer").getByText("A trading journal and education tool. Not financial advice."),
      path,
    ).toBeVisible();
    await expectNoHorizontalScroll(page);
  }
});

test("every free-tool page opens signed in, with no redirect to the dashboard", async ({ page }) => {
  await signIn(page, user);
  for (const path of PAGES) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 }), path).toBeVisible();
    await expect(page, path).toHaveURL(new RegExp(`${path}$`));
  }
});

test("the position size calculator answers as you type", async ({ page }) => {
  await page.goto("/position-size-calculator");
  const results = page.getByRole("region", { name: "Results" });

  // The defaults: 10000, 1%, 50.40 / 48.00, target 55.20.
  await expect(results.getByText("41", { exact: true })).toBeVisible();
  await expect(results.getByText("$98.40", { exact: true })).toBeVisible();
  await expect(results.getByText("2.00 : 1")).toBeVisible();

  await page.getByLabel("Stop price").fill("51");
  await expect(results.getByRole("status")).toHaveText("For a long trade, the stop must be below the entry.");

  await page.getByText("Short", { exact: true }).click();
  await page.getByLabel("Entry price").fill("50");
  await page.getByLabel("Stop price").fill("52");
  await page.getByLabel("Target price").fill("46");
  await expect(results.getByText("50", { exact: true })).toBeVisible();
  await expect(results.getByRole("status")).toHaveText("");
});

test("the gap risk calculator answers as you type, and says why when it can't", async ({ page }) => {
  // The anonymous counter: what the page sends, answered here so the test
  // doesn't depend on the dev database having migration 0088.
  const counted: string[] = [];
  await page.route("**/api/analytics/public-view", async (route) => {
    counted.push(route.request().postData() ?? "");
    await route.fulfill({ status: 204 });
  });
  const used = () => counted.filter((body) => body.includes("#used"));

  await page.goto("/gap-risk-calculator");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("What if the stock gaps past your stop?");
  const results = page.getByRole("region", { name: "Results" });
  const status = results.getByRole("status");

  await expect(status).toContainText("you'd lose about $738, which is 2.95R and 2.95% of your account");
  await expect(results.getByText("−$737.50")).toBeVisible();
  await expect(results.getByText("$487.50", { exact: true })).toBeVisible();
  await expect(results.getByText(/hold at most 127 shares.*so 125 is your limit/)).toBeVisible();
  await expect(page.getByText("Over your limit")).toHaveCount(3);
  await expect.poll(() => counted.length).toBeGreaterThan(0);
  expect(used()).toHaveLength(0);

  // Wrong side: an error on the field, no numbers, and not counted as used.
  await page.getByLabel("Stop price").fill("51");
  await expect(page.getByText("For a long trade, your stop has to be below your entry.")).toBeVisible();
  await expect(status).toHaveText("Fix the marked fields to see your result.");
  await expect(results.getByText("−$737.50")).toHaveCount(0);
  expect(used()).toHaveLength(0);

  // A short at $50, stop $51. Price now follows the entry until it is typed.
  await page.getByLabel("Entry price").fill("50.00");
  await expect(page.getByLabel("Price now")).toHaveValue("50.00");
  await page.getByText("Short", { exact: true }).click();
  await expect(status).toContainText("gaps up 10% from $50, it opens near $55");
  await expect.poll(() => used().length).toBe(1);

  await page.getByLabel("Gap size").fill("12");
  await expect(page.getByRole("rowheader", { name: /^12%/ })).toContainText("Your gap");
  expect(used()).toHaveLength(1);

  // The two sign-up buttons are counted apart, and still go to /sign-up.
  const signUp = page.getByRole("link", { name: "Find my winning patterns free" });
  await expect(signUp).toHaveCount(2);
  await signUp.first().click();
  await expect(page).toHaveURL(/\/sign-up$/);
  expect(counted.filter((body) => body.includes("#signup-results"))).toHaveLength(1);
  // Only the key is ever sent, never what was typed.
  for (const body of counted) expect(Object.keys(JSON.parse(body))).toEqual(["path"]);
});

test("the gap risk calculator is complete in the HTML search engines read", async ({ request }) => {
  const html = await (await request.get("/gap-risk-calculator")).text();
  expect(html).toContain("<title>Gap Risk Calculator: What If a Stock Gaps Past Your Stop? | Trading Lenz</title>");
  expect(html).toContain("you&#x27;d lose about $738");
  expect(html).toMatch(/<link rel="canonical" href="[^"]*\/gap-risk-calculator"/);
  expect(html).toMatch(/property="og:image"/);
  expect(html).toMatch(/name="twitter:card" content="summary_large_image"/);
  expect(html).not.toMatch(/<meta name="robots" content="noindex/);
  for (const type of ["WebApplication", "BreadcrumbList", "FAQPage"]) expect(html).toContain(`"@type":"${type}"`);
  expect(await (await request.get("/sitemap.xml")).text()).toContain("/gap-risk-calculator</loc>");
});

test("the risk/reward calculator answers as you type", async ({ page }) => {
  await page.goto("/risk-reward-calculator");
  const results = page.getByRole("region", { name: "Results" });

  await expect(results.getByText("2.00 : 1")).toBeVisible();
  await expect(results.getByText("33.3%")).toBeVisible();

  await page.getByLabel("Shares").fill("41");
  await expect(results.getByText("$98.40")).toBeVisible();
  await expect(results.getByText("$196.80")).toBeVisible();

  await page.getByLabel("Target price").fill("57.60");
  await expect(results.getByText("3.00 : 1")).toBeVisible();
  await expect(results.getByText("25.0%")).toBeVisible();

  await page.getByLabel("Target price").fill("49");
  await expect(results.getByRole("status")).toHaveText("For a long trade, the target must be above the entry.");
});

test("the checklist counts ticks and resets", async ({ page }) => {
  await page.goto("/trading-checklist");
  const boxes = page.getByRole("checkbox");
  const total = await boxes.count();
  expect(total).toBeGreaterThan(5);

  await expect(page.getByText(`0 of ${total} checked`)).toBeVisible();
  await boxes.nth(0).check();
  await boxes.nth(1).check();
  await expect(page.getByText(`2 of ${total} checked`)).toBeVisible();

  for (let i = 2; i < total; i++) await boxes.nth(i).check();
  await expect(page.getByText("All clear. Ready to trade.")).toBeVisible();

  await page.getByRole("button", { name: "Reset" }).click();
  await expect(page.getByText(`0 of ${total} checked`)).toBeVisible();
});

test("the trading plan builder previews what you type and copies it", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/trading-plan-template");
  const preview = page.getByRole("region", { name: "Plan preview" });

  await expect(preview.getByText("Your plan appears here")).toBeVisible();
  await page.getByLabel("Your name").fill("Sam");
  await page.getByLabel("Markets").fill("US stocks over $5");
  await expect(preview.getByRole("heading", { name: "Trading plan: Sam" })).toBeVisible();
  await expect(preview.getByText("US stocks over $5")).toBeVisible();

  await preview.getByRole("button", { name: "Copy as text" }).click();
  await expect(preview.getByText("Copied")).toBeVisible();
  // The Windows clipboard stores line breaks as \r\n.
  const copied = (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, "\n");
  expect(copied).toBe("TRADING PLAN: Sam\n\nWHAT I TRADE\nMarkets: US stocks over $5");

  await page.getByRole("button", { name: "Fill in an example" }).click();
  await expect(preview.getByText("Exit rules")).toBeVisible();
});

test("the R multiple converter divides the result by the risk", async ({ page }) => {
  await page.goto("/what-is-an-r-multiple");
  const answer = page.locator("p", { hasText: "That trade made" });
  await expect(answer).toContainText("+1.75R");
  await page.getByLabel("Profit or loss").fill("-98.40");
  await expect(answer).toContainText("−1.00R");
});

test("the landing page footer and the hub link to the free tools", async ({ page }) => {
  await page.goto("/");
  const footerTools = page.getByRole("navigation", { name: "Free tools" });
  await footerTools.getByRole("link", { name: "Risk/reward calculator" }).click();
  await expect(page).toHaveURL(/\/risk-reward-calculator$/);

  await page.goto("/");
  await footerTools.getByRole("link", { name: "All free tools" }).click();
  await expect(page).toHaveURL(/\/free-tools$/);
  for (const tool of FREE_TOOLS) {
    await expect(page.getByRole("link", { name: new RegExp(tool.name.replace(/[?/]/g, ".")) }).first()).toHaveAttribute(
      "href",
      tool.path,
    );
  }
});

test("the journal template downloads", async ({ request }) => {
  const res = await request.get("/Swing-Trading-Journal-Template.xlsx");
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toContain("spreadsheetml.sheet");
});
