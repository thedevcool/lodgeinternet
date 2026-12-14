import { describe, expect, it } from "vitest";

import { monthCovered, monthRange, recentMonths } from "@/lib/months";

describe("recentMonths", () => {
  it("lists this month first, then the ones before it", () => {
    const months = recentMonths(3, new Date(2026, 11, 13));
    expect(months.map((m) => m.value)).toEqual(["2026-12", "2026-11", "2026-10"]);
    expect(months[0].label).toContain("December");
    expect(months[0].label).toContain("2026");
  });

  it("crosses into the year before", () => {
    expect(recentMonths(3, new Date(2026, 0, 5)).map((m) => m.value)).toEqual(["2026-01", "2025-12", "2025-11"]);
  });

  it("never skips a short month when today is the 31st", () => {
    expect(recentMonths(2, new Date(2026, 2, 31)).map((m) => m.value)).toEqual(["2026-03", "2026-02"]);
  });

  it("gives 18 months by default", () => {
    expect(recentMonths(undefined, new Date(2026, 11, 1))).toHaveLength(18);
  });
});

describe("monthRange", () => {
  it("runs from the first day to the last", () => {
    expect(monthRange("2026-12")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(monthRange("2026-04")).toEqual({ from: "2026-04-01", to: "2026-04-30" });
  });

  it("knows February and leap years", () => {
    expect(monthRange("2026-02").to).toBe("2026-02-28");
    expect(monthRange("2028-02").to).toBe("2028-02-29");
  });
});

describe("monthCovered", () => {
  it("names the month when From/To are exactly that month", () => {
    expect(monthCovered("2026-11-01", "2026-11-30")).toBe("2026-11");
  });

  it("is empty for any other range, or none", () => {
    expect(monthCovered("2026-11-01", "2026-11-29")).toBe("");
    expect(monthCovered("2026-11-02", "2026-11-30")).toBe("");
    expect(monthCovered("2026-11-01", "")).toBe("");
    expect(monthCovered("", "")).toBe("");
  });
});
