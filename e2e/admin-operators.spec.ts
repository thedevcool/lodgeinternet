/**
 * Admin › Operators and its Reports (/admin/operators, /admin/operators/reports).
 * Superadmin only. ifeoma is the superadmin; segun is an ordinary admin and
 * must be refused. Fixture operators, outages and reports:
 * e2e/fixtures/operations.json.
 */
import { checkPage } from "./support/checks";
import { expect, test } from "./support/test";

test("an ordinary admin is refused the Operators page", async ({ page, api }) => {
  await api.signInAdminConsole("segun");
  await page.goto("/admin/operators");
  await expect(page.getByRole("heading", { name: "Access Denied" })).toBeVisible();
  await expect(page.getByText("Tunde Bakare")).toHaveCount(0);
});

test("the superadmin sees the figures and everyone, and invites a new operator", async ({ page, api }) => {
  await api.signInAdminConsole("ifeoma");
  await page.goto("/admin/operators");
  await expect(page.getByRole("heading", { level: 1, name: "Operators" })).toBeVisible();
  await expect(page.locator(".kpi-card").filter({ hasText: "Operators" }).first()).toContainText("4");
  await expect(page.locator(".kpi-card").filter({ hasText: "Unread reports" })).toContainText("1");
  // The list is cards on a phone (the table beside them is hidden), so the first match is the card.
  await expect(page.getByText("Emeka Obi").first()).toBeVisible();
  await expect(page.getByText("Paused", { exact: true }).first()).toBeVisible();
  await checkPage(page);

  await page.getByRole("button", { name: "New operator" }).click();
  const invite = page.getByRole("dialog");
  await expect(invite.getByText("New operator")).toBeVisible();
  const send = invite.getByRole("button", { name: "Send invite" });
  await invite.getByLabel("Name").fill("Ifeoma Nwosu");
  await invite.getByLabel("Email address").fill("ifeoma.nwosu@example.com");
  // No controller picked yet: nothing to send. Each one shows the hostels that come with it.
  await expect(send).toBeDisabled();
  await expect(invite.getByText("Unity Lodge, Harmony House")).toBeVisible();
  await invite.getByRole("checkbox", { name: /^Palm\b/ }).check();
  await checkPage(page);
  await send.click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("ifeoma.nwosu@example.com").first()).toBeVisible();

  const sent = (await api.state()).log.find((r) => r.path === "/api/admin/operators/invite");
  expect(sent?.body).toEqual({ name: "Ifeoma Nwosu", email: "ifeoma.nwosu@example.com", controllers: ["ctl_palm"] });
  expect(sent?.client).toBe("admin");
});

test("pausing an operator asks first, and they can be restored", async ({ page, api }) => {
  await api.signInAdminConsole("ifeoma");
  await page.goto("/admin/operators");
  await page.getByText("Tunde Bakare").first().click();

  const sheet = page.getByRole("dialog");
  await expect(sheet.getByText("Unity (Unity Lodge, Harmony House)")).toBeVisible();
  await checkPage(page);
  await sheet.getByRole("button", { name: "Pause…" }).click();
  await expect(sheet.getByText("Pause this operator?")).toBeVisible();
  await sheet.getByRole("button", { name: "Pause", exact: true }).click();
  await expect(sheet.getByRole("button", { name: "Restore" })).toBeVisible();
  await sheet.getByRole("button", { name: "Restore" }).click();
  await expect(sheet.getByRole("button", { name: "Pause…" })).toBeVisible();

  const calls = (await api.state()).log.map((r) => `${r.method} ${r.path}`);
  expect(calls).toContain("POST /api/admin/operators/1/suspend");
  expect(calls).toContain("POST /api/admin/operators/1/reactivate");
});

test("reports: outages by period, the activity log, and operators' reports marked read", async ({ page, api }) => {
  await api.scenario({ controllers: "one-down" });
  await api.signInAdminConsole("ifeoma");
  await page.goto("/admin/operators/reports");

  await expect(page.getByRole("alert").filter({ hasText: "Unity's controller is down now" })).toBeVisible();
  const outages = page.locator(".kpi-card").filter({ hasText: "Outages" }).first();
  await expect(outages).toContainText("2");
  await page.getByRole("button", { name: "Year" }).click();
  await expect(outages).toContainText("9");
  await expect(page.getByText("Still down")).toBeVisible();
  await checkPage(page);

  await page.getByRole("button", { name: "Activity" }).click();
  await expect(page.getByText("came back after 4 min.")).toBeVisible();
  // A device's entries name the device, not a controller.
  await expect(page.getByText("came back on after 12 min.")).toBeVisible();
  await expect(page.getByText("Block C access point", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("This log can't be edited or deleted", { exact: false })).toBeVisible();
  await checkPage(page);

  await page.getByRole("button", { name: /From operators/ }).click();
  const fresh = page.getByRole("article").filter({ hasText: "Block C access point keeps going off" });
  await expect(fresh).toContainText("New");
  await checkPage(page);
  await fresh.getByRole("button", { name: "Mark as read" }).click();
  await expect(fresh).toContainText("Read");
  await expect(fresh.getByRole("button", { name: "Mark as read" })).toHaveCount(0);
});
