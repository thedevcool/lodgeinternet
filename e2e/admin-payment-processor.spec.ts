/**
 * Admin › Payment processor (/admin/payment-processor and its Gateways,
 * Change history and Reconciliation pages). Superadmin only, read-only for
 * now. ifeoma is the superadmin; segun is an ordinary admin and must be
 * refused. Fixture: e2e/fixtures/payments.json.
 */
import { checkPage } from "./support/checks";
import { expect, test } from "./support/test";

test("an ordinary admin is refused the Payment processor", async ({ page, api }) => {
  await api.signInAdminConsole("segun");
  await page.goto("/admin/payment-processor");
  await expect(page.getByRole("heading", { name: "Access Denied" })).toBeVisible();
  await expect(page.getByText("Plans, TV and wallet top-ups")).toHaveCount(0);
});

test("the superadmin sees every feature, who handles it, and today's figures", async ({ page, api }) => {
  await api.signInAdminConsole("ifeoma");
  await page.goto("/admin/payment-processor");
  await expect(page.getByRole("heading", { level: 1, name: "Payment processor" })).toBeVisible();

  await expect(page.locator(".kpi-card").filter({ hasText: "Paid today" })).toContainText("214");
  await expect(page.locator(".kpi-card").filter({ hasText: "Paid today" })).toContainText("Paystack 214");
  await expect(page.locator(".kpi-card").filter({ hasText: "To check" })).toContainText("1");

  const checkout = page.getByRole("region", { name: "Checkout" });
  await expect(checkout).toContainText("Plans, TV and wallet top-ups, paid on the spot");
  await expect(checkout).toContainText("Main");
  await expect(checkout).toContainText("Paystack · Card, Bank transfer");
  await expect(page.getByRole("region", { name: "Payouts" })).toContainText("Off");
  // Nothing offers cash deposit yet, so it has no card, only the line saying why.
  await expect(page.getByRole("region", { name: "Cash deposit" })).toHaveCount(0);
  await expect(page.getByText("Not listed: Cash deposit.")).toBeVisible();
  await expect(page.getByRole("link", { name: /Reconciliation/ })).toContainText("1 to check");
  // Read-only in this step: nothing on the page changes the setup.
  await expect(page.getByRole("button", { name: /Save|Switch|Change/ })).toHaveCount(0);
  await checkPage(page);

  const paymentCalls = (await api.state()).log.filter((r) => r.path.startsWith("/api/admin/payments"));
  expect(paymentCalls.length).toBeGreaterThan(0);
  expect(paymentCalls.every((r) => r.method === "GET")).toBe(true);
});

test("gateways show which keys are set, the balances and what each handles", async ({ page, api }) => {
  await api.signInAdminConsole("ifeoma");
  await page.goto("/admin/payment-processor");
  await page.getByRole("link", { name: /Gateways/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Gateways" })).toBeVisible();

  const paystack = page.getByRole("region", { name: "Paystack" });
  await expect(paystack).toContainText("Website account and Bot account");
  await expect(paystack).toContainText("Answering");
  await expect(paystack).toContainText("Set for all");
  await expect(paystack).toContainText("₦41,280");
  await expect(paystack).toContainText("₦6,596.80");
  await expect(paystack.getByRole("list", { name: "Handles" })).toContainText("Checkout · main");
  await expect(page.getByText("Keys are set on the server, never on this page.")).toBeVisible();
  await checkPage(page);

  await page.getByRole("link", { name: "Payment processor" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Payment processor" })).toBeVisible();
});

test("the history shows each change in words, with who and why", async ({ page, api }) => {
  await api.signInAdminConsole("ifeoma");
  await page.goto("/admin/payment-processor/history");
  await expect(page.getByRole("heading", { level: 1, name: "Change history" })).toBeVisible();
  await expect(page.getByText("Off · Main Paystack")).toBeVisible();
  await expect(page.getByText("“Paused while partners confirm their bank details”")).toBeVisible();
  await expect(page.getByText("by ifeoma")).toBeVisible();
  await expect(page.getByRole("button", { name: "Show older changes" })).toHaveCount(0);
  await checkPage(page);
});

test("reconciliation lists what to check, in naira", async ({ page, api }) => {
  await api.signInAdminConsole("ifeoma");
  await page.goto("/admin/payment-processor/reconciliation");
  await expect(page.getByRole("heading", { level: 1, name: "Reconciliation" })).toBeVisible();
  await expect(page.getByText("Wrong amount")).toBeVisible();
  await expect(page.getByText("₦3,304")).toBeVisible();
  await expect(page.getByText("₦3,000")).toBeVisible();
  await expect(page.getByText("T823771940213")).toBeVisible();
  await checkPage(page);
});

test("as the migration leaves it: nothing in the history, nothing to check", async ({ page, api }) => {
  await api.scenario({ payments: "fresh" });
  await api.signInAdminConsole("ifeoma");

  await page.goto("/admin/payment-processor");
  await expect(page.locator(".kpi-card").filter({ hasText: "Last webhook" })).toContainText("None yet");
  await expect(page.getByRole("link", { name: /Reconciliation/ })).toContainText("Nothing to check");
  await checkPage(page);

  await page.goto("/admin/payment-processor/history");
  await expect(page.getByText("No changes yet")).toBeVisible();
  await checkPage(page);

  await page.goto("/admin/payment-processor/reconciliation");
  await expect(page.getByText("Nothing to check")).toBeVisible();
  await checkPage(page);
});

test("a failed load says so and tries again", async ({ page, api }) => {
  await api.scenario({ fail: [{ route: "GET /api/admin/payments/processor", status: 500, times: 1 }] });
  await api.signInAdminConsole("ifeoma");
  await page.goto("/admin/payment-processor");
  await expect(page.getByText("Couldn't load the payment setup")).toBeVisible();
  await checkPage(page);

  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByRole("region", { name: "Checkout" })).toBeVisible();
});
