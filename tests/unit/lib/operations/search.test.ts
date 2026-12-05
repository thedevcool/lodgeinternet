/**
 * Guards lib/operations/search.ts, the search on the console's Home.
 *
 * The rule that matters: a code is never matched by part. Anything that looks
 * like a whole code offers only "Look up this code" (the in-use-only lookup),
 * so search can't be used to fish for unused codes. Ordinary words must not
 * trip that, or the operator could never search for a hostel or a place.
 */
import { describe, expect, it } from "vitest";
import { isEmpty, looksLikeCode, search } from "@/lib/operations/search";

const HOSTELS = [
  { id: "hst_unity", name: "Unity Lodge", controllerId: "ctl_unity", actions: [] },
  { id: "hst_palm", name: "Palm Court", controllerId: "ctl_palm", actions: [] },
];

describe("a whole code", () => {
  it("is recognised with spaces or dashes, and given back compact", () => {
    expect(looksLikeCode("48151623")).toBe("48151623");
    expect(looksLikeCode(" 4815-1623 ")).toBe("48151623");
    expect(looksLikeCode("AB12 CD34")).toBe("AB12CD34");
  });

  it("is the only result, even when other things would match", () => {
    const results = search("unity123", HOSTELS, []);
    expect(results).toEqual({ code: "unity123", hostels: [], places: [], guide: [] });
  });

  it("needs at least six characters, so part of a code is never looked up", () => {
    expect(looksLikeCode("4815")).toBeNull();
    expect(search("4815", HOSTELS, []).code).toBeNull();
  });
});

describe("ordinary words", () => {
  it("never look like a code", () => {
    for (const word of ["password", "restart", "Unity Lodge", "wifi password", "report"]) {
      expect(looksLikeCode(word)).toBeNull();
    }
  });

  it("find hostels and places", () => {
    const results = search("palm", HOSTELS, []);
    expect(results.hostels.map((hostel) => hostel.name)).toEqual(["Palm Court"]);

    expect(search("wifi password", HOSTELS, []).places.map((place) => place.href)).toContain("/operations/wifi");
    expect(search("write a report", HOSTELS, []).places.map((place) => place.href)).toContain("/operations/reports");
  });

  it("find guide pages, but only ones whose screens exist", () => {
    const today = search("access point", HOSTELS, []).guide.map((entry) => entry.href);
    expect(today).not.toContain("/operations/guide/access-point-offline");

    const withDevices = search("access point", HOSTELS, ["devices"]).guide.map((entry) => entry.href);
    expect(withDevices).toContain("/operations/guide/access-point-offline");
  });

  it("offer Devices and People only where their switch is on", () => {
    const places = (query: string, live: string[]) => search(query, HOSTELS, live).places.map((place) => place.href);
    expect(places("restart", [])).not.toContain("/operations/devices");
    expect(places("restart", ["devices"])).toContain("/operations/devices");
    expect(places("block", [])).not.toContain("/operations/people");
    expect(places("block", ["clients"])).toContain("/operations/people");
  });

  it("an empty box finds nothing", () => {
    expect(isEmpty(search("   ", HOSTELS, []))).toBe(true);
    expect(isEmpty(search("zzzz", HOSTELS, []))).toBe(true);
  });
});
