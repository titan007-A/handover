import { expect, test } from "@playwright/test";

const PASSWORD = process.env.SEED_PASSWORD ?? "demo-password-2026";

test("the start page leads to both halves", async ({ page }) => {
  await page.context().addCookies([{ name: "intro", value: "1", url: process.env.E2E_BASE_URL ?? "http://localhost:3000" }]);
  await page.goto("/");
  await page.click('main >> text="Marketplace"');
  await expect(page).toHaveURL(/\/market$/);
  await page.click('header >> text="Create"');
  await expect(page).toHaveURL(/\/create$/);
  await expect(page.getByLabel("What is your video about?")).toBeVisible();
});

test("an idea survives signing in", async ({ page }) => {
  await page.goto("/create");
  await page.fill("#idea", "Why cats always land on their feet");
  await page.locator("label", { hasText: "Paper" }).click();
  await page.click('button:has-text("Make my video")');
  await expect(page).toHaveURL(/\/signup/);
  await page.click('main >> text="Sign in"');
  await expect(page).toHaveURL(/\/login/);
  await page.fill("input[name=email]", "sam@handover.test");
  await page.fill("input[name=password]", PASSWORD);
  await page.click("form button[type=submit]");
  await expect(page).toHaveURL(/\/create\?/, { timeout: 15_000 });
  await expect(page.locator("#idea")).toHaveValue("Why cats always land on their feet");
  await expect(page.locator("input[name=look][value=paper]")).toBeChecked();
});
