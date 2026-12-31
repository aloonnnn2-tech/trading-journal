import { expect, test } from "@playwright/test";
import { createTestUser, deleteTestUser, signIn, type TestUser } from "./fixtures/test-user";

/**
 * Every page starts dark, signed out and signed in, even on a device set to
 * light -- until the visitor picks light, and then that choice stays.
 */

const DARK = /(^|\s)dark(\s|$)/;
const LIGHT = /(^|\s)light(\s|$)/;

let user: TestUser;

test.use({ colorScheme: "light" });
test.beforeAll(async () => {
  user = await createTestUser();
});
test.afterAll(async () => {
  await deleteTestUser(user.id);
});

test("signed out, pages start dark and a switch to light is kept", async ({ page }) => {
  const html = page.locator("html");
  for (const path of ["/", "/sign-in", "/sign-up", "/paid-plan", "/free-tools", "/gap-risk-calculator", "/privacy"]) {
    await page.goto(path);
    await expect(html, path).toHaveClass(DARK);
  }

  await page.goto("/");
  await page.getByTitle("Toggle theme").first().click();
  await expect(html).toHaveClass(LIGHT);
  await page.reload();
  await expect(html).toHaveClass(LIGHT);
  await page.goto("/gap-risk-calculator");
  await expect(html).toHaveClass(LIGHT);
});

test("a new account starts dark, and light saved to it follows to another browser", async ({ page, browser }) => {
  const html = page.locator("html");
  await signIn(page, user);
  for (const path of ["/dashboard", "/trades", "/settings"]) {
    await page.goto(path);
    await expect(html, path).toHaveClass(DARK);
  }

  const saved = page.waitForResponse((r) => r.url().includes("/api/settings/preferences") && r.ok());
  await page.getByRole("radio", { name: "light" }).click();
  await saved;
  await expect(html).toHaveClass(LIGHT);

  const other = await browser.newContext({ colorScheme: "light" });
  const second = await other.newPage();
  await signIn(second, user);
  await second.goto("/dashboard");
  await expect(second.locator("html")).toHaveClass(LIGHT);
  await other.close();
});

test("colors: Midnight first, a preview isn't kept, a pick in Settings follows the account", async ({ page, browser }) => {
  const html = page.locator("html");
  await page.goto("/");
  await expect(html).toHaveAttribute("data-palette", "midnight");
  await page.goto("/?colors=forest");
  await expect(html).toHaveAttribute("data-palette", "forest");
  await page.goto("/gap-risk-calculator");
  await expect(html).toHaveAttribute("data-palette", "midnight");

  await signIn(page, user);
  await page.goto("/settings");
  const saved = page.waitForResponse((r) => r.url().includes("/api/settings/preferences") && r.ok());
  await page.getByRole("radio", { name: "Petrol" }).click();
  await saved;
  await expect(html).toHaveAttribute("data-palette", "petrol");
  await page.reload();
  await expect(html).toHaveAttribute("data-palette", "petrol");
  await expect(page.getByRole("radio", { name: "Petrol" })).toBeChecked();

  const other = await browser.newContext();
  const second = await other.newPage();
  await signIn(second, user);
  await second.goto("/dashboard");
  await expect(second.locator("html")).toHaveAttribute("data-palette", "petrol");
  await other.close();
});
