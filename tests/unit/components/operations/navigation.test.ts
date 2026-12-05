/**
 * Guards which places the operators' console offers: the tab bar
 * (components/operations/OpsTabBar.tsx) and the hostels a network page can
 * switch between (components/operations/HostelSwitcher.tsx). The rule: a
 * network switch that is off shows nothing, not a tab, not a hostel (P7).
 */
import { describe, expect, it } from "vitest";
import { activeOpsTab, opsTabs } from "@/components/operations/OpsTabBar";
import { hostelsWith, shownHostelId } from "@/components/operations/HostelSwitcher";
import { ALL_HOSTELS } from "@/store/operatorStore";

const UNITY = { id: "hst_unity", actions: ["devices", "clients"] };
const PALM = { id: "hst_palm", actions: [] as string[] };

describe("the tab bar", () => {
  it("has Devices and People only where their switch is on", () => {
    expect(opsTabs([]).map((tab) => tab.label)).toEqual(["Home", "Codes", "More"]);
    expect(opsTabs(["devices"]).map((tab) => tab.label)).toEqual(["Home", "Devices", "Codes", "More"]);
    expect(opsTabs(["clients", "wan"]).map((tab) => tab.label)).toEqual(["Home", "People", "Codes", "More"]);
  });

  it("knows which tab a page belongs to", () => {
    expect(activeOpsTab("/operations/devices")).toBe("devices");
    expect(activeOpsTab("/operations/people")).toBe("people");
    expect(activeOpsTab("/operations/wifi")).toBe("more");
    expect(activeOpsTab("/operations")).toBe("home");
  });
});

describe("the hostels a network page shows", () => {
  it("are the ones where its switch is on", () => {
    expect(hostelsWith([UNITY, PALM], "devices")).toEqual([UNITY]);
    expect(hostelsWith([UNITY, PALM])).toEqual([UNITY, PALM]);
  });

  it("start from the pick, or the first one that has the switch", () => {
    expect(shownHostelId("hst_unity", [UNITY], false)).toBe("hst_unity");
    expect(shownHostelId("hst_palm", [UNITY], false)).toBe("hst_unity");
    expect(shownHostelId(ALL_HOSTELS, [UNITY], false)).toBe("hst_unity");
    expect(shownHostelId(ALL_HOSTELS, [UNITY, PALM], true)).toBe(ALL_HOSTELS);
  });
});
