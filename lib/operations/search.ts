/**
 * The search box on the console's Home: one field for the operator's
 * hostels, the console's places ("wifi password", "write a report") and the
 * guide.
 *
 * The rule that matters: a code is never matched by part. If what was typed
 * looks like a whole code, the only answer is "Look up this code", which goes
 * through the in-use-only lookup (backend/app/services/operator_codes.py).
 * So search can't be used to fish for unused codes, which an operator must
 * never see.
 *
 * Devices and People are offered as places when their switch is on. Searching
 * inside them (a phone's name, an access point) happens on their own pages,
 * which already hold the hostel's list.
 */

import type { OpsHostel } from "./api";
import { guideArticles } from "./guide";

export type Place = { title: string; subtitle: string; href: string; words: string[]; needs?: string };

/** The console's places, with the words someone might type for each. */
export const PLACES: Place[] = [
  {
    title: "Look up a code",
    subtitle: "Codes",
    href: "/operations/codes",
    words: ["code", "voucher", "lookup", "data left", "check code"],
  },
  {
    title: "Devices",
    subtitle: "Access points, router and switches",
    href: "/operations/devices",
    words: ["device", "access point", "restart", "reboot", "router", "switch", "offline", "light"],
    needs: "devices",
  },
  {
    title: "People online",
    subtitle: "People",
    href: "/operations/people",
    words: ["people", "phone", "laptop", "block", "unblock", "reconnect", "kick", "online", "connected"],
    needs: "clients",
  },
  {
    title: "Wi-Fi password",
    subtitle: "More › Wi-Fi",
    href: "/operations/wifi",
    words: ["wifi", "wi-fi", "password", "network", "ssid"],
  },
  {
    title: "Write a report",
    subtitle: "More › My reports",
    href: "/operations/reports",
    words: ["report", "write", "tell", "owner", "problem", "complain"],
  },
  {
    title: "Guide",
    subtitle: "More › Guide",
    href: "/operations/guide",
    words: ["guide", "help", "how", "what do i do"],
  },
];

export type SearchResults = {
  /** Set when the text looks like a whole code: the only result then. */
  code: string | null;
  hostels: OpsHostel[];
  places: Place[];
  guide: { title: string; href: string }[];
};

/**
 * Does this look like a whole code someone was given? Letters and digits only
 * (spaces and dashes aside), at least 6 of them, and at least one digit.
 * Ordinary words ("password", "restart") have no digits, so they never trip it.
 */
export function looksLikeCode(text: string): string | null {
  const compact = text.trim().replace(/[\s-]/g, "");
  if (compact.length < 6 || compact.length > 32) return null;
  if (!/^[A-Za-z0-9]+$/.test(compact) || !/\d/.test(compact)) return null;
  return compact;
}

function matches(haystack: string, needle: string): boolean {
  return haystack.toLowerCase().includes(needle);
}

export function search(text: string, hostels: OpsHostel[], live: readonly string[]): SearchResults {
  const query = text.trim().toLowerCase();
  const none: SearchResults = { code: null, hostels: [], places: [], guide: [] };
  if (!query) return none;

  const code = looksLikeCode(text);
  if (code) return { ...none, code };

  return {
    code: null,
    hostels: hostels.filter((hostel) => matches(hostel.name, query)),
    places: PLACES.filter((place) => !place.needs || live.includes(place.needs)).filter(
      (place) => matches(place.title, query) || place.words.some((word) => matches(word, query) || query.includes(word)),
    ),
    guide: guideArticles(live)
      .filter((article) => matches(article.title, query) || matches(article.intro, query))
      .map((article) => ({ title: article.title, href: `/operations/guide/${article.slug}` })),
  };
}

export function isEmpty(results: SearchResults): boolean {
  return !results.code && !results.hostels.length && !results.places.length && !results.guide.length;
}
