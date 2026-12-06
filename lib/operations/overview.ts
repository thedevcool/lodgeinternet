/**
 * The numbers behind Home's overview rings (components/operations/Overview.tsx),
 * kept apart from the screen so they can be tested on their own.
 *
 * The big ring has one segment per device: the access points first, then a
 * wider gap, then the router and switches. Offline devices come first in each
 * group, as they do on the Devices tab, because they are the ones to act on.
 * The small rings, one per access point, fill with how busy each one is next
 * to the busiest one on the same controller (the owner's pick, 2026-12-06).
 *
 * Home shows at most `OFFLINE_LINES` offline devices and `AP_TILES` small
 * rings, then says how many more there are: one controller can have 51
 * devices, and a line or tile for each buried the card (owner's call,
 * 2026-12-06). The Devices tab has them all.
 *
 * Nothing here is a price or a rule: it only arranges what the backend sent.
 */
import type { NetworkDevice, OverviewController } from "./api";

export type Segment = {
  device: NetworkDevice;
  /** Where the segment starts and how long it is, along the circle. */
  start: number;
  length: number;
};

export type ApTile = { device: NetworkDevice; people: number; share: number };

/** Offline devices given a line each under the ring, at most. */
export const OFFLINE_LINES = 3;
/** Small access-point rings on Home, at most: two rows of four. */
export const AP_TILES = 8;

// ── Order ────────────────────────────────────────────────────────────────────

function byState(a: NetworkDevice, b: NetworkDevice): number {
  if (a.online !== b.online) return a.online ? 1 : -1;
  return (b.people ?? 0) - (a.people ?? 0) || a.name.localeCompare(b.name);
}

export function accessPoints(devices: NetworkDevice[]): NetworkDevice[] {
  return devices.filter((d) => d.kind === "access_point").sort(byState);
}

export function coreDevices(devices: NetworkDevice[]): NetworkDevice[] {
  return devices.filter((d) => d.kind !== "access_point").sort(byState);
}

// ── The big ring ─────────────────────────────────────────────────────────────

/**
 * The segments around a circle of `circumference`. Gaps shrink when there
 * are many devices, so the gaps never eat more than a quarter of the ring.
 */
export function ringSegments(devices: NetworkDevice[], circumference: number): Segment[] {
  const groups = [accessPoints(devices), coreDevices(devices)].filter((group) => group.length > 0);
  const count = groups.reduce((sum, group) => sum + group.length, 0);
  if (count === 0) return [];
  const small = Math.min(3, (circumference * 0.25) / count);
  const big = small * 3;
  // A single device is a whole ring with one gap, so it still reads as a ring.
  const gaps = small * (count - groups.length) + big * groups.length;
  const length = (circumference - gaps) / count;

  const segments: Segment[] = [];
  let at = big / 2;
  for (const group of groups) {
    group.forEach((device, index) => {
      segments.push({ device, start: at, length });
      at += length + (index < group.length - 1 ? small : big);
    });
  }
  return segments;
}

// ── The small rings ──────────────────────────────────────────────────────────

/** One per access point, offline first, then busiest first. */
export function apTiles(devices: NetworkDevice[]): ApTile[] {
  const aps = accessPoints(devices);
  const busiest = Math.max(0, ...aps.filter((d) => d.online).map((d) => d.people ?? 0));
  return aps.map((device) => {
    const people = device.people ?? 0;
    return { device, people, share: device.online && busiest > 0 ? people / busiest : 0 };
  });
}

/** The small rings Home shows (offline first, then busiest), and how many
 * access points are left out. */
export function homeTiles(devices: NetworkDevice[]): { tiles: ApTile[]; more: number } {
  const tiles = apTiles(devices);
  return { tiles: tiles.slice(0, AP_TILES), more: Math.max(0, tiles.length - AP_TILES) };
}

// ── The offline lines ────────────────────────────────────────────────────────

/** The offline devices that get a line under the ring, and how many more are
 * offline. The router and switches come first: with one of them off, a whole
 * block or the whole hostel is off, not one access point's corner. */
export function offlineLines(devices: NetworkDevice[]): { shown: NetworkDevice[]; more: number } {
  const offline = [...coreDevices(devices), ...accessPoints(devices)].filter((d) => !d.online);
  return { shown: offline.slice(0, OFFLINE_LINES), more: Math.max(0, offline.length - OFFLINE_LINES) };
}

// ── The figures beside the ring ──────────────────────────────────────────────

export function overviewCounts(devices: NetworkDevice[]) {
  const aps = devices.filter((d) => d.kind === "access_point");
  const core = devices.filter((d) => d.kind !== "access_point");
  return {
    online: devices.filter((d) => d.online).length,
    total: devices.length,
    aps: { online: aps.filter((d) => d.online).length, total: aps.length },
    core: { online: core.filter((d) => d.online).length, total: core.length },
    // People connected through the access points. Phones on a cable aren't on Wi-Fi.
    onWifi: aps.reduce((sum, d) => sum + (d.people ?? 0), 0),
  };
}

/** "Ayoni", or "Unity Lodge · Harmony House" when hostels share the controller. */
export function overviewTitle(entry: OverviewController): string {
  return entry.hostels.map((hostel) => hostel.name).join(" · ");
}

/** The controllers to show for the hostel picked on Home (or all of them). */
export function overviewFor(entries: OverviewController[], hostelId: string, all: string): OverviewController[] {
  if (hostelId === all) return entries;
  return entries.filter((entry) => entry.hostels.some((hostel) => hostel.id === hostelId));
}
