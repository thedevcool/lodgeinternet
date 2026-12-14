/**
 * Month filters for the admin transactions page.
 *
 * The Split Counter has had an "All Months" dropdown (the last 18 months) for a
 * while; My Transactions, the partner's view, now has the same one. A month
 * there is a shortcut for the From/To dates the backend already filters on, so
 * the totals the server sends (the partner's share included) cover exactly
 * that month. The backend reads both dates as whole days in Lagos time,
 * inclusive (`partner_payouts.lagos_day_bounds`), so a month is simply its
 * first day to its last.
 *
 * Months are "YYYY-MM" strings and dates "YYYY-MM-DD", as `<input type="date">`
 * gives them. Everything works on the calendar parts, never on Date arithmetic
 * across time zones, so a phone set to any zone gets the same range.
 */

export interface MonthOption {
  value: string; // "2026-12"
  label: string; // "December 2026"
}

/** The given month and the ones before it, newest first. */
export function recentMonths(count = 18, today: Date = new Date()): MonthOption[] {
  const months: MonthOption[] = [];
  for (let back = 0; back < count; back++) {
    // Day 1, so stepping back from the 31st never skips a short month.
    const d = new Date(today.getFullYear(), today.getMonth() - back, 1);
    months.push({
      value: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`,
      label: d.toLocaleDateString("en-NG", { month: "long", year: "numeric" }),
    });
  }
  return months;
}

/** "2026-02" → { from: "2026-02-01", to: "2026-02-28" }. */
export function monthRange(month: string): { from: string; to: string } {
  const [year, monthNumber] = month.split("-").map(Number);
  // Day 0 of the next month is the last day of this one.
  const lastDay = new Date(year, monthNumber, 0).getDate();
  return { from: `${month}-01`, to: `${month}-${String(lastDay).padStart(2, "0")}` };
}

/** The month that From/To cover exactly, or "" when they are anything else.
 * The dropdown shows this, so picking dates by hand puts it back on
 * "All Months" rather than naming a month the dates no longer match. */
export function monthCovered(from: string, to: string): string {
  const month = from.slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(month)) return "";
  const range = monthRange(month);
  return range.from === from && range.to === to ? month : "";
}
