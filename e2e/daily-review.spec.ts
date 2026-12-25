import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { reviewNow, reviewSession } from "../src/lib/daily-review/session";
import { createTestUser, dailyReviewsTableExists, deleteTestUser, getDailyReviews, signIn, type TestUser } from "./fixtures/test-user";

/**
 * The after-close review, both ways through, each well under two minutes.
 *
 * It only shows from the close to the next open. To run it at any time, start
 * the server AND this spec with DAILY_REVIEW_NOW, e.g. 2026-12-28T21:30:00Z.
 */
const session = reviewSession(reviewNow());
const FIXTURE = path.join(process.cwd(), "scripts/ocr-eval/fixtures/stocks/Trading_View_Gallery-7-7.png");

let users: TestUser[];
test.beforeAll(async () => {
  test.skip(!session, "the US market is open or shut for the day: set DAILY_REVIEW_NOW");
  test.skip(!(await dailyReviewsTableExists()), "migration 0084 is not applied");
  users = await Promise.all([createTestUser(), createTestUser()]);
});
test.afterAll(async () => {
  await Promise.all((users ?? []).map((u) => deleteTestUser(u.id)));
});

const card = (page: Page) => page.getByRole("region", { name: "After-close review" });

/** An older trade: an empty journal shows the import banner instead. */
async function withOldTrade(page: Page) {
  const core = { ticker: "ZZO", direction: "long", status: "open", entry_price: 10, shares: 1, entry_date: "2026-11-02" };
  expect((await page.request.post("/api/trades", { data: { core } })).status()).toBe(201);
  await page.goto("/dashboard");
}

test("no trade: one line, done, and it stays done", async ({ page }) => {
  await signIn(page, users[0]);
  await withOldTrade(page);
  const started = Date.now();
  await card(page).getByRole("button", { name: "No trade" }).click();
  await card(page).getByLabel(/What did you watch/).fill("NVDA held its 50-day");
  await card(page).getByRole("button", { name: "Done" }).click();
  await expect(page.getByText("Review done.")).toBeVisible();
  expect(Date.now() - started).toBeLessThan(120_000);
  expect(await getDailyReviews(users[0].id)).toEqual([{ review_date: session!.date, traded: false, note: "NVDA held its 50-day" }]);

  await page.reload();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await expect(card(page)).toBeHidden();
});

test("yes: a screenshot becomes a trade and finishes the review", async ({ page }) => {
  const field = (value: string | number) => ({ value, confidence: 0.95, source: "beside its label" });
  await page.route("**/api/ocr/parse", (route) =>
    route.fulfill({
      json: {
        ok: true,
        core: { ticker: field("ZZD"), direction: field("long"), status: field("open"), entry_price: field(50), shares: field(10), entry_date: field(session!.date) },
        extra: [], warnings: [], duplicates: [], screenshotType: "open_position", broker: null, log: { rawText: "" },
      },
    }),
  );
  await signIn(page, users[1]);
  await withOldTrade(page);
  await card(page).getByRole("button", { name: "Yes, add a screenshot" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.locator('input[type="file"]').setInputFiles(FIXTURE);
  await dialog.getByRole("button", { name: "Create trade" }).click({ timeout: 30_000 });
  await expect(page.getByText("Review done.")).toBeVisible({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/dashboard/);
  expect(await getDailyReviews(users[1].id)).toEqual([{ review_date: session!.date, traded: true, note: null }]);
});
