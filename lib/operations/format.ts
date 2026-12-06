/**
 * Words for the operators' console and the superadmin's Operators pages:
 * how long something has lasted, when it happened (Lagos time, as the
 * backend's report periods are), data amounts, and what a log entry means in
 * a sentence.
 *
 * Only formatting lives here. Every figure comes from the backend as it is
 * (P1); nothing here works anything out beyond putting it into words.
 */

const LAGOS = "Africa/Lagos";

/** 45 → "under a minute", 720 → "12 min", 11100 → "3 h 5 min", 187200 → "2 days 4 h". */
export function durationWords(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return "";
  const total = Math.max(0, Math.floor(seconds));
  if (total < 60) return "under a minute";
  const minutes = Math.floor(total / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const leftMinutes = minutes % 60;
  if (hours < 24) return leftMinutes ? `${hours} h ${leftMinutes} min` : `${hours} h`;
  const days = Math.floor(hours / 24);
  const leftHours = hours % 24;
  const dayWord = days === 1 ? "day" : "days";
  return leftHours ? `${days} ${dayWord} ${leftHours} h` : `${days} ${dayWord}`;
}

/** How long ago an ISO time was, as a duration: "12 min". Empty when unknown. */
export function sinceWords(iso: string | null | undefined, now: Date = new Date()): string {
  if (!iso) return "";
  const at = new Date(iso).getTime();
  if (Number.isNaN(at)) return "";
  return durationWords((now.getTime() - at) / 1000);
}

function lagosDay(date: Date): string {
  return date.toLocaleDateString("en-CA", { timeZone: LAGOS });
}

function clock(date: Date): string {
  // Browsers write the hour suffix as "pm", "PM" or "p.m."; the console says "pm".
  return date
    .toLocaleTimeString("en-GB", { timeZone: LAGOS, hour: "numeric", minute: "2-digit", hour12: true })
    .toLowerCase()
    .replace(/\s?([ap])\.?m\.?$/, " $1m");
}

/** "Today, 1:16 pm", "Yesterday, 6:44 am", "Thu 3 Dec, 11:02 pm" (Lagos time). */
export function whenWords(iso: string | null | undefined, now: Date = new Date()): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const day = lagosDay(date);
  if (day === lagosDay(now)) return `Today, ${clock(date)}`;
  if (day === lagosDay(new Date(now.getTime() - 86_400_000))) return `Yesterday, ${clock(date)}`;
  const weekday = date.toLocaleDateString("en-GB", { timeZone: LAGOS, weekday: "short" });
  const dayMonth = date.toLocaleDateString("en-GB", { timeZone: LAGOS, day: "numeric", month: "short" });
  return `${weekday} ${dayMonth}, ${clock(date)}`;
}

/** For "Online since …": the time when it's today, else the day. "6:02 am", "2 Dec". */
export function sinceStamp(iso: string | null | undefined, now: Date = new Date()): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return lagosDay(date) === lagosDay(now) ? clock(date) : dayWords(iso);
}

/** "Saturday 5 December" (Lagos time), for the top of Home. */
export function todayWords(now: Date = new Date()): string {
  return now.toLocaleDateString("en-GB", { timeZone: LAGOS, weekday: "long", day: "numeric", month: "long" });
}

/** "4 Dec" (Lagos time). */
export function dayWords(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-GB", { timeZone: LAGOS, day: "numeric", month: "short" });
}

/** 1.8 → "1.8 GB", 0.64 → "640 MB", 5 → "5 GB". */
export function dataWords(gb: number | null | undefined): string {
  if (gb === null || gb === undefined || !Number.isFinite(gb)) return "";
  if (gb < 1) return `${Math.round(gb * 1000)} MB`;
  return `${Number.isInteger(gb) ? gb : gb.toFixed(1)} GB`;
}

/** Bytes as data: "2.1 GB", "640 MB". Gigabytes of 1024³, as Omada counts them. */
export function bytesWords(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes < 0) return "";
  const gb = bytes / 1024 ** 3;
  if (gb >= 1) return `${Math.round(gb * 10) / 10} GB`;
  return `${Math.round(bytes / 1024 ** 2)} MB`;
}

/** The end of a device's address, which is how people tell two "Galaxy A15"s apart: "··C4:19". */
export function macTail(mac: string): string {
  const pairs = mac.toUpperCase().split(/[-:]/);
  return pairs.length === 6 ? `··${pairs[4]}:${pairs[5]}` : "··";
}

/** What an operator did, in a short phrase that reads after their name. */
const ACTIONS: Record<string, string> = {
  signed_in: "signed in",
  invite_accepted: "accepted the invitation and set a password",
  password_reset: "set a new password",
  wifi_password_viewed: "showed the Wi-Fi password",
  code_looked_up: "looked up a code",
  report_submitted: "sent a report",
  controller_down: "went down",
  controller_up: "came back up",
  device_down: "went off",
  device_up: "came back on",
  operator_invited: "invited an operator",
  invite_resent: "sent the invitation again",
  sign_in_link_sent: "sent a new sign-in link",
  operator_updated: "changed an operator's details",
  operator_suspended: "paused an operator",
  operator_reactivated: "restored an operator",
  operator_signed_out: "signed an operator out everywhere",
  invite_withdrawn: "withdrew an invitation",
  network_actions_changed: "changed the network actions for",
  device_restarted: "restarted",
  device_located: "blinked the light on",
  device_locate_stopped: "stopped the light on",
  client_reconnected: "reconnected the device",
  client_blocked: "blocked the device",
  client_unblocked: "unblocked the device",
  network_turned_on: "turned on the Wi-Fi network",
  network_turned_off: "turned off the Wi-Fi network",
};

/** Network actions are about one thing (a device, a network): its name follows the phrase. */
const NAMES_A_TARGET = new Set([
  "device_restarted",
  "device_located",
  "device_locate_stopped",
  "client_reconnected",
  "client_blocked",
  "client_unblocked",
  "network_turned_on",
  "network_turned_off",
]);

/** "looked up a code" → "Looked up a code", for a line that stands alone. */
export function sentence(text: string): string {
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

/**
 * One log entry as a phrase: "looked up a code ****29XM", "showed the
 * Wi-Fi password at Ayoni", "invited an operator emeka@…". The target is
 * added where it says what was acted on: a masked code, a report's title, the
 * operator an admin change was about.
 */
export function actionWords(entry: { action: string; target?: string | null; hostel?: string | null; kind?: string }): string {
  const phrase = ACTIONS[entry.action] ?? entry.action.replace(/_/g, " ");
  const parts = [phrase];
  // A controller's own entries are named by the controller; the hostel adds nothing.
  if (entry.target && (entry.action === "code_looked_up" || entry.kind === "admin" || NAMES_A_TARGET.has(entry.action))) {
    parts.push(entry.target);
  }
  if (entry.target && entry.action === "report_submitted") parts.push(`“${entry.target}”`);
  if (entry.kind !== "outage" && entry.hostel) parts.push(`at ${entry.hostel}`);
  return parts.join(" ");
}

const DEVICE_KINDS: Record<string, string> = { access_point: "access point", router: "router", switch: "switch" };

/**
 * An outage entry as the owner would say it: who it happened to, and what.
 * "Ayoni controller" / "came back after 12 min.", or for a device (the
 * minute-by-minute watch, 2026-12-06) "Block C access point" / "went off.".
 * How long it lasted comes from the backend's `detail` as it is.
 */
export function outageWords(entry: { action: string; target?: string | null; detail?: Record<string, unknown> | null }): {
  who: string;
  what: string;
} {
  const detail = entry.detail ?? {};
  if (entry.action === "device_down" || entry.action === "device_up") {
    const kind = typeof detail.kind === "string" ? (DEVICE_KINDS[detail.kind] ?? "device") : "device";
    const name = entry.target ?? "A";
    // "Main router" already says what it is: no "Main router router".
    const who = name.toLowerCase().includes(kind) ? name : `${name} ${kind}`;
    if (entry.action === "device_down") return { who, what: "went off." };
    const seconds = typeof detail.offSeconds === "number" ? detail.offSeconds : null;
    return { who, what: seconds !== null ? `came back on after ${durationWords(seconds)}.` : "came back on." };
  }
  const who = `${entry.target ?? "A"} controller`;
  if (entry.action === "controller_up") {
    const seconds = typeof detail.durationSeconds === "number" ? detail.durationSeconds : null;
    return { who, what: seconds !== null ? `came back after ${durationWords(seconds)}.` : "came back up." };
  }
  return { who, what: "went down." };
}
