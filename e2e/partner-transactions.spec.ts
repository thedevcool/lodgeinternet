/**
 * My Transactions, the partner's view of Admin › Transactions. bisi is a
 * read-only partner on Unity Lodge; the stand-in gives her two sales last
 * month and one this month (e2e/mock-api.mjs `partnerSales`).
 *
 * The month filter is a shortcut for the From/To dates, so the server's
 * totals, her share included, cover exactly the month she picks.
 */
import { checkPage } from "./support/checks";
import { expect, test } from "./support/test";

/** Last month as the filter names it, "YYYY-MM", on the stand-in's UTC clock. */
function lastMonth(): { value: string; from: string; to: string } {
  const now = new Date();
  const first = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  const last = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0));
  const value = first.toISOString().slice(0, 7);
  return { value, from: `${value}-01`, to: last.toISOString().slice(0, 10) };
}

test("a partner filters their transactions by month, and the totals follow", async ({ page, api }) => {
  await api.signInAdminConsole("bisi");
  await page.goto("/admin/transactions");

  await expect(page.getByRole("button", { name: "My Transactions" })).toBeVisible();
  const count = page.locator(".kpi-card").filter({ hasText: "Transactions" });
  const profit = page.locator(".kpi-card").filter({ hasText: "Profit" });
  await expect(count).toContainText("3");
  await expect(profit).toContainText("₦3,500");

  const month = page.getByLabel("Filter transactions by month");
  const from = page.getByLabel("Date from");
  const to = page.getByLabel("Date to");
  await expect(month).toHaveValue("");

  const picked = lastMonth();
  await month.selectOption(picked.value);
  await expect(from).toHaveValue(picked.from);
  await expect(to).toHaveValue(picked.to);
  await expect(count).toContainText("2");
  await expect(profit).toContainText("₦2,000");
  await checkPage(page);

  const asked = (await api.state()).log.filter((r) => r.path === "/api/admin/transactions").at(-1);
  expect(new URLSearchParams(asked?.query).get("dateFrom")).toBe(picked.from);
  expect(new URLSearchParams(asked?.query).get("dateTo")).toBe(picked.to);

  // Dates picked by hand no longer name a month, so the filter says so.
  await from.fill(`${picked.value}-02`);
  await expect(month).toHaveValue("");

  // All Months clears the dates and brings everything back.
  await month.selectOption(picked.value);
  await month.selectOption("");
  await expect(from).toHaveValue("");
  await expect(to).toHaveValue("");
  await expect(count).toContainText("3");
});
