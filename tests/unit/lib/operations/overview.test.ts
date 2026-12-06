/**
 * The overview's arithmetic (lib/operations/overview.ts): the order of the
 * ring's segments, that they and their gaps fill the circle exactly, how busy
 * each access point reads, the figures beside the ring, and how much of a
 * big controller Home shows before "see all".
 */
import { describe, expect, it } from "vitest";
import type { NetworkDevice, OverviewController } from "@/lib/operations/api";
import {
  AP_TILES,
  OFFLINE_LINES,
  apTiles,
  homeTiles,
  offlineLines,
  overviewCounts,
  overviewFor,
  overviewTitle,
  ringSegments,
} from "@/lib/operations/overview";

function device(name: string, kind: NetworkDevice["kind"], online: boolean, people: number | null = null): NetworkDevice {
  return { mac: `mac-${name}`, name, kind, model: "", online, offlineSince: null, people };
}

const UNITY = [
  device("Main router", "router", true),
  device("Block A", "access_point", true, 21),
  device("Block C", "access_point", false, 0),
  device("Hall switch", "switch", true),
  device("Gatehouse", "access_point", true, 14),
  device("Block B", "access_point", true, 18),
];

describe("the big ring", () => {
  it("puts access points first, offline first then busiest, then the router and switches", () => {
    expect(ringSegments(UNITY, 377).map((s) => s.device.name)).toEqual([
      "Block C", "Block A", "Block B", "Gatehouse", "Hall switch", "Main router",
    ]);
  });

  it("fills the circle exactly, segments and gaps together", () => {
    const circumference = 2 * Math.PI * 60;
    const segments = ringSegments(UNITY, circumference);
    const last = segments[segments.length - 1];
    // Half a wide gap before the first, half after the last: a whole circle.
    expect(last.start + last.length + segments[0].start).toBeCloseTo(circumference, 6);
    expect(new Set(segments.map((s) => s.length.toFixed(6))).size).toBe(1);
  });

  it("keeps the gaps to a quarter of the ring however many devices there are", () => {
    const many = Array.from({ length: 200 }, (_, i) => device(`AP ${i}`, "access_point", true, 1));
    const segments = ringSegments(many, 377);
    expect(segments[0].length * segments.length).toBeGreaterThanOrEqual(377 * 0.74);
  });

  it("is empty when the controller lists nothing", () => {
    expect(ringSegments([], 377)).toEqual([]);
  });
});

describe("the small rings", () => {
  it("fill with how busy each access point is next to the busiest", () => {
    expect(apTiles(UNITY).map((t) => [t.device.name, t.people, Number(t.share.toFixed(2))])).toEqual([
      ["Block C", 0, 0],
      ["Block A", 21, 1],
      ["Block B", 18, 0.86],
      ["Gatehouse", 14, 0.67],
    ]);
  });

  it("stay empty when nobody is online anywhere", () => {
    expect(apTiles([device("Block A", "access_point", true, 0)])[0].share).toBe(0);
  });
});

describe("the figures beside the ring", () => {
  it("count devices on, by kind, and people on Wi-Fi", () => {
    expect(overviewCounts(UNITY)).toEqual({
      online: 5,
      total: 6,
      aps: { online: 3, total: 4 },
      core: { online: 2, total: 2 },
      onWifi: 53,
    });
  });
});

describe("which controllers show", () => {
  const entry = (id: string, hostels: string[]): OverviewController => ({
    id,
    hostels: hostels.map((name) => ({ id: name.toLowerCase(), name })),
    state: "up",
    since: null,
    devices: [],
    error: null,
  });
  const entries = [entry("unity", ["Unity", "Harmony"]), entry("ayoni", ["Ayoni"])];

  it("are all of them, or the one behind the hostel picked", () => {
    expect(overviewFor(entries, "all", "all").map((e) => e.id)).toEqual(["unity", "ayoni"]);
    expect(overviewFor(entries, "harmony", "all").map((e) => e.id)).toEqual(["unity"]);
  });

  it("name every hostel a shared controller serves", () => {
    expect(overviewTitle(entries[0])).toBe("Unity · Harmony");
  });
});

describe("a controller with many devices", () => {
  // 51 devices, as on one of the owner's controllers: 46 access points (6 of
  // them off), a router, and 4 switches (1 off).
  const BIG = [
    device("Main router", "router", true),
    ...Array.from({ length: 4 }, (_, i) => device(`Switch ${i + 1}`, "switch", i !== 2)),
    ...Array.from({ length: 46 }, (_, i) => device(`Room ${101 + i}`, "access_point", i >= 6, i >= 6 ? i : 0)),
  ];

  it("gives a line to three offline devices, router and switches first, and counts the rest", () => {
    const { shown, more } = offlineLines(BIG);
    expect(shown.map((d) => d.name)).toEqual(["Switch 3", "Room 101", "Room 102"]);
    expect(shown).toHaveLength(OFFLINE_LINES);
    expect(more).toBe(4);
  });

  it("shows eight small rings, offline first then busiest, and counts the rest", () => {
    const { tiles, more } = homeTiles(BIG);
    expect(tiles).toHaveLength(AP_TILES);
    expect(tiles.map((t) => t.device.name)).toEqual([
      "Room 101", "Room 102", "Room 103", "Room 104", "Room 105", "Room 106", "Room 146", "Room 145",
    ]);
    expect(more).toBe(46 - AP_TILES);
  });

  it("leaves nothing out of a small controller", () => {
    expect(offlineLines(UNITY)).toEqual({ shown: [UNITY[2]], more: 0 });
    expect(homeTiles(UNITY).more).toBe(0);
  });
});
