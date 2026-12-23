import { expect, test } from "@playwright/test";

/**
 * The homepage after the unslop redesign (2026-12): nothing floats over the
 * page, the review link lives in the footer, and every section is on screen
 * without JavaScript or scrolling.
 */

test("the review link is in the footer and nothing floats over the hero", async ({ page }) => {
  for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
    await page.setViewportSize(viewport);
    await page.goto("/");
    await expect(page.getByRole("link", { name: "See how it works" })).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('[data-track="review-cta-floating"]')).toHaveCount(0);
    await expect(page.getByRole("contentinfo").getByRole("link", { name: "Leave a review" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Leave a review" })).toHaveCount(1);
  }
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("every section heading is visible", async ({ page }) => {
    await page.goto("/");
    const headings = page.locator("main h2, [data-v2-home] h2");
    expect(await headings.count()).toBeGreaterThan(6);
    for (const heading of await headings.all()) {
      await expect(heading).toBeVisible();
      expect(await heading.evaluate((el) => {
        let opacity = 1;
        for (let n: Element | null = el; n; n = n.parentElement) opacity *= Number(getComputedStyle(n).opacity);
        return opacity;
      })).toBe(1);
    }
  });
});
