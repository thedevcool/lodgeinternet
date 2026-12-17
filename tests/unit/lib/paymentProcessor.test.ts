import { describe, expect, it } from "vitest";

import { nairaFromKobo } from "@/lib/paymentProcessor";

describe("nairaFromKobo", () => {
  it("shows whole naira without kobo", () => {
    expect(nairaFromKobo(4128000)).toBe("₦41,280");
    expect(nairaFromKobo(330400)).toBe("₦3,304");
    expect(nairaFromKobo(0)).toBe("₦0");
  });

  it("shows the kobo when there are some", () => {
    expect(nairaFromKobo(659680)).toBe("₦6,596.80");
    expect(nairaFromKobo(5)).toBe("₦0.05");
  });

  it("shows nothing for an amount the backend didn't send", () => {
    expect(nairaFromKobo(null)).toBe("");
    expect(nairaFromKobo(undefined)).toBe("");
    expect(nairaFromKobo(Number.NaN)).toBe("");
  });
});
