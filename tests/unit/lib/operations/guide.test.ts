/**
 * Guards lib/operations/guide.ts: the tour and guide never send anyone to a
 * screen that isn't there (P7). Steps and pages about restarting access
 * points, people online or the internet line appear only once the backend
 * says a hostel can do that.
 */
import { describe, expect, it } from "vitest";
import { guideArticle, guideArticles, listWords, tourCards } from "@/lib/operations/guide";

describe("the first-sign-in tour", () => {
  it("names the operator's hostels and the places on their tab bar", () => {
    const [first] = tourCards(["Unity Lodge", "Harmony House"], ["Home", "Codes", "More"], []);
    expect(first.body).toBe(
      "Everything for Unity Lodge and Harmony House lives here. The bar at the bottom has 3 places: Home, Codes and More. Each one does one job.",
    );
  });

  it("leaves out the restart card until restarting is live", () => {
    expect(tourCards(["Palm Court"], ["Home"], []).map((card) => card.key)).not.toContain("restart");
    expect(tourCards(["Palm Court"], ["Home"], ["devices"]).map((card) => card.key)).toContain("restart");
  });
});

describe("the guide", () => {
  it("hides pages that need a capability nobody has", () => {
    const slugs = guideArticles([]).map((article) => article.slug);
    expect(slugs).toEqual(["no-wifi-anywhere", "one-person", "code-not-working", "writing-a-report"]);
    expect(guideArticle("restart-or-wait", [])).toBeNull();
    expect(guideArticle("restart-or-wait", ["devices"])).not.toBeNull();
  });

  it("drops only the steps that need what isn't live", () => {
    const today = guideArticle("no-wifi-anywhere", [])!;
    const everything = guideArticle("no-wifi-anywhere", ["wan", "devices", "clients", "ssid"])!;
    expect(today.steps.length).toBeLessThan(everything.steps.length);
    expect(today.steps.every((step) => !step.needs)).toBe(true);
  });

  it("joins names the way people say them", () => {
    expect(listWords([])).toBe("");
    expect(listWords(["Ayoni"])).toBe("Ayoni");
    expect(listWords(["Ayoni", "Olanla", "Sam Hostel"])).toBe("Ayoni, Olanla and Sam Hostel");
  });
});
