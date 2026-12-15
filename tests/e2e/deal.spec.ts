import { expect, test, type Browser, type Page } from "@playwright/test";

const PASSWORD = process.env.SEED_PASSWORD ?? "demo-password-2026";

async function signIn(browser: Browser, email: string, width = 390) {
  const page = await browser.newPage({ viewport: { width, height: 844 } });
  page.on("dialog", (d) => d.accept());
  await page.goto("/login");
  await page.fill("input[name=email]", email);
  await page.fill("input[name=password]", PASSWORD);
  await Promise.all([page.waitForURL((u) => !u.pathname.startsWith("/login")), page.click("button[type=submit]")]);
  return page;
}

async function listingBy(page: Page, seller: string) {
  await page.goto(`/u/${seller}`);
  const links = await page.$$eval('a[href^="/listing/"]', (as) => as.map((a) => a.getAttribute("href")!));
  return links;
}

test("a full deal: chat, escrow, handover, release, payout", async ({ browser }) => {
  const buyer = await signIn(browser, "sam@handover.test");
  const [listing] = await listingBy(buyer, "northpeak_media");
  expect(listing).toBeTruthy();
  await buyer.goto(listing!);

  await buyer.click('button:has-text("Message seller")');
  await buyer.fill("textarea[name=body]", "Is the price firm? mail me at sam.buyer@gmail.com");
  await buyer.click('button:has-text("Send")');
  await expect(buyer.locator("[aria-live=polite]")).toContainText("[hidden until the deal is paid]");
  await expect(buyer.locator("[aria-live=polite]")).not.toContainText("gmail");

  await buyer.goto(listing!);
  await buyer.click('button:has-text("Buy now through escrow")');
  await buyer.waitForURL(/\/orders\//);
  const order = new URL(buyer.url()).pathname;
  await buyer.click('button:has-text("Pay with Test payment")');
  await buyer.click('button:has-text("(test)")');
  await expect(buyer.getByText("Payment received")).toBeVisible();

  const seller = await signIn(browser, "northpeak@handover.test", 1280);
  await seller.goto(order);
  await seller.fill("textarea[name=credentials]", "username: demo\npassword: correct-horse-battery");
  await seller.click('button:has-text("Start the handover")');
  await seller.click('button:has-text("handed it over")');
  await expect(seller.getByText("to check and confirm")).toBeVisible();

  await buyer.goto(order);
  await buyer.click('button:has-text("Open the sealed login details")');
  await expect(buyer.locator("pre")).toContainText("correct-horse-battery");
  await buyer.click('button:has-text("release the payment")');
  await expect(buyer.getByText("The account is yours")).toBeVisible();

  await seller.goto("/account/wallet");
  await seller.fill("input[name=amount]", "50");
  await seller.fill("input[name=destination]", "northpeak@okbank");
  await seller.fill("input[name=password]", PASSWORD);
  await seller.click('button:has-text("Request payout")');
  await expect(seller.getByText("Payout requested")).toBeVisible();

  const admin = await signIn(browser, "admin@handover.test", 1280);
  await admin.goto("/admin");
  await expect(admin.getByText("Books balance")).toBeVisible();
});

test("orders and admin pages are private", async ({ browser }) => {
  const ria = await signIn(browser, "ria@handover.test");
  expect((await ria.goto("/admin"))!.status()).toBe(404);
  expect((await ria.goto("/orders/0000000000"))!.status()).toBe(404);
  const anon = await browser.newPage();
  await anon.goto("/account/wallet");
  await expect(anon).toHaveURL(/\/login\?next=/);
});
