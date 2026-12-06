/**
 * Guards lib/operations/format.ts: the words the console and the Operators
 * reports put on figures the backend sends. Times are Lagos time (UTC+1, no
 * daylight saving), as the backend's report periods are.
 */
import { describe, expect, it } from "vitest";
import {
  actionWords,
  bytesWords,
  dataWords,
  durationWords,
  macTail,
  outageWords,
  sentence,
  sinceStamp,
  sinceWords,
  todayWords,
  whenWords,
} from "@/lib/operations/format";

// Saturday 5 December 2026, 1:30 pm in Lagos.
const NOW = new Date("2026-12-05T12:30:00Z");

describe("how long", () => {
  it("rounds down to the words people say", () => {
    expect(durationWords(45)).toBe("under a minute");
    expect(durationWords(720)).toBe("12 min");
    expect(durationWords(3600)).toBe("1 h");
    expect(durationWords(11100)).toBe("3 h 5 min");
    expect(durationWords(86_400)).toBe("1 day");
    expect(durationWords(187_200)).toBe("2 days 4 h");
  });

  it("says nothing for an unknown length, rather than a made-up one", () => {
    expect(durationWords(null)).toBe("");
    expect(durationWords(undefined)).toBe("");
    expect(sinceWords(null, NOW)).toBe("");
  });

  it("counts from a time to now", () => {
    expect(sinceWords("2026-12-05T12:18:00Z", NOW)).toBe("12 min");
  });
});

describe("when, in Lagos time", () => {
  it("names today and yesterday, and the day beyond that", () => {
    expect(whenWords("2026-12-05T12:16:00Z", NOW)).toBe("Today, 1:16 pm");
    expect(whenWords("2026-12-04T05:44:00Z", NOW)).toBe("Yesterday, 6:44 am");
    expect(whenWords("2026-12-03T22:02:00Z", NOW)).toBe("Thu 3 Dec, 11:02 pm");
  });

  it("puts a UTC evening on the next Lagos day", () => {
    // 23:30 UTC on the 4th is 00:30 on the 5th in Lagos: today.
    expect(whenWords("2026-12-04T23:30:00Z", NOW)).toBe("Today, 12:30 am");
  });

  it("gives the time for today and the date otherwise", () => {
    expect(sinceStamp("2026-12-05T05:02:00Z", NOW)).toBe("6:02 am");
    expect(sinceStamp("2026-12-02T09:00:00Z", NOW)).toBe("2 Dec");
  });

  it("writes the date at the top of Home", () => {
    expect(todayWords(NOW)).toBe("Saturday 5 December");
  });
});

describe("data", () => {
  it("shows under a gigabyte in megabytes", () => {
    expect(dataWords(7.6)).toBe("7.6 GB");
    expect(dataWords(20)).toBe("20 GB");
    expect(dataWords(0.64)).toBe("640 MB");
    expect(dataWords(null)).toBe("");
  });
});

describe("a device's data and address", () => {
  it("shows bytes as Omada counts them, in GB from 1 GB up", () => {
    expect(bytesWords(2_254_857_830)).toBe("2.1 GB");
    expect(bytesWords(1024 ** 3)).toBe("1 GB");
    expect(bytesWords(220_200_960)).toBe("210 MB");
    expect(bytesWords(0)).toBe("0 MB");
    expect(bytesWords(null)).toBe("");
  });

  it("shows only the end of an address, whichever way it's written", () => {
    expect(macTail("A4-83-E7-12-C4-19")).toBe("··C4:19");
    expect(macTail("a4:83:e7:12:c4:19")).toBe("··C4:19");
    expect(macTail("not-a-mac")).toBe("··");
  });
});

describe("what a log entry says", () => {
  it("names the device or network a network action was about", () => {
    expect(actionWords({ action: "device_restarted", target: "Block A", hostel: "Unity Lodge", kind: "action" })).toBe(
      "restarted Block A at Unity Lodge",
    );
    expect(actionWords({ action: "client_blocked", target: "··C4:19", hostel: "Unity Lodge", kind: "action" })).toBe(
      "blocked the device ··C4:19 at Unity Lodge",
    );
    expect(actionWords({ action: "network_turned_off", target: "Lodge-Unity", hostel: "Unity Lodge", kind: "action" })).toBe(
      "turned off the Wi-Fi network Lodge-Unity at Unity Lodge",
    );
    expect(actionWords({ action: "network_actions_changed", target: "Unity", hostel: null, kind: "admin" })).toBe(
      "changed the network actions for Unity",
    );
  });

  it("names a looked-up code by its masked form only", () => {
    expect(actionWords({ action: "code_looked_up", target: "****1623", hostel: "Unity Lodge", kind: "action" })).toBe(
      "looked up a code ****1623 at Unity Lodge",
    );
  });

  it("quotes a report's title", () => {
    expect(actionWords({ action: "report_submitted", target: "Line slow", hostel: null, kind: "action" })).toBe(
      "sent a report “Line slow”",
    );
  });

  it("leaves the hostel off a controller's own entries", () => {
    expect(actionWords({ action: "controller_down", hostel: "Unity Lodge", kind: "outage" })).toBe("went down");
  });

  it("falls back to plain words for an action it doesn't know yet", () => {
    expect(actionWords({ action: "ssid_renamed" })).toBe("ssid renamed");
    expect(sentence("looked up a code")).toBe("Looked up a code");
  });
});

describe("outageWords", () => {
  it("names a controller, and how long it was down when the backend says", () => {
    expect(outageWords({ action: "controller_down", target: "Ayoni" })).toEqual({ who: "Ayoni controller", what: "went down." });
    expect(outageWords({ action: "controller_up", target: "Ayoni", detail: { durationSeconds: 720 } })).toEqual({
      who: "Ayoni controller",
      what: "came back after 12 min.",
    });
    expect(outageWords({ action: "controller_up", target: "Ayoni", detail: {} }).what).toBe("came back up.");
  });

  it("names a device by its name and kind, never as a controller, and never says the kind twice", () => {
    expect(outageWords({ action: "device_down", target: "Block C", detail: { kind: "access_point" } })).toEqual({
      who: "Block C access point",
      what: "went off.",
    });
    expect(outageWords({ action: "device_up", target: "Main router", detail: { kind: "router", offSeconds: 3900 } })).toEqual({
      who: "Main router",
      what: "came back on after 1 h 5 min.",
    });
    expect(outageWords({ action: "device_up", target: "Hall switch", detail: { kind: "switch" } }).what).toBe("came back on.");
  });
});
