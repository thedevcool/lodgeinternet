/**
 * The operators' console's one door to the backend.
 *
 * Every console request goes through `opsFetch`, which sends the operator's
 * sign-in cookie (`lodge_ops`, HttpOnly, set by the backend) and says the
 * request comes from the console (`X-Lodge-Client: operations`). That header
 * is what makes the backend read the operator cookie at all
 * (backend/app/core/cookies.py), so an operator's session never acts on the
 * customer side or in the admin, and the reverse.
 *
 * `opsJson` reads the answer and turns the backend's error shape
 * (`{"error", "code"}`, standard B3) into one `OpsError`, so a page shows the
 * backend's own sentence and can branch on the code. A 401 is also announced
 * once (`OPS_SIGNED_OUT_EVENT`): the console's chrome hears it and goes back
 * to the sign-in page, so no screen is left half-empty after a session ends.
 *
 * The routes it talks to: backend/app/routers/operations_auth.py and
 * backend/app/routers/operations.py.
 */

import { apiUrl } from "@/lib/apiClient";

export const OPS_SIGNED_OUT_EVENT = "lodge:operator-signed-out";

/** A refusal from the backend, with its message written for the operator. */
export class OpsError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
  ) {
    super(message);
    this.name = "OpsError";
  }
}

/** Shown when the backend can't be reached at all (standard A9's offline state). */
export const UNREACHABLE = "Can't reach Lodge right now. Check your connection and try again.";

export async function opsFetch(path: string, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers);
  headers.set("X-Lodge-Client", "operations");
  if (init?.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  return fetch(apiUrl(path), { ...init, headers, credentials: "include" });
}

/**
 * Call a console route and return its JSON, or throw an `OpsError`.
 * `announce: false` for the calls that expect a 401 as an ordinary answer
 * (checking whether anyone is signed in, signing in).
 */
export async function opsJson<T>(path: string, init?: RequestInit & { announce?: boolean }): Promise<T> {
  const { announce = true, ...rest } = init ?? {};
  let response: Response;
  try {
    response = await opsFetch(path, rest);
  } catch {
    throw new OpsError(UNREACHABLE, 0, "UNREACHABLE");
  }
  const body = await response.json().catch(() => ({}));
  if (response.ok) return body as T;

  if (response.status === 401 && announce && typeof window !== "undefined") {
    window.dispatchEvent(new Event(OPS_SIGNED_OUT_EVENT));
  }
  const message = typeof body?.error === "string" && body.error ? body.error : "Something went wrong. Try again.";
  throw new OpsError(message, response.status, typeof body?.code === "string" ? body.code : "");
}

/** POST a JSON body. */
export function opsPost<T>(path: string, data: unknown = {}, init?: { announce?: boolean }): Promise<T> {
  return opsJson<T>(path, { method: "POST", body: JSON.stringify(data), ...init });
}

// ── What the routes answer ───────────────────────────────────────────────────

/** One of the operator's hostels. `actions`: the network switches on for its controller. */
export type OpsHostel = { id: string; name: string; controllerId: string | null; actions: string[] };

export type Operator = {
  id: number;
  username: string;
  name: string;
  email: string;
  guideSeen: boolean;
  hostels: OpsHostel[];
};

export type SessionAnswer = { success: true; expiresAt: number; operator: Operator };

export type InviteCheck = {
  success: true;
  email: string;
  name: string;
  /** Set for a new sign-in link: the username stays, only the password changes. */
  username: string | null;
  hostels: string[];
  expiresAt: string | null;
};

export type ControllerState = "up" | "down" | "unknown";

export type HostelCard = {
  id: string;
  name: string;
  controller: { state: ControllerState; since: string | null; checkedAt: string | null };
  /** The network switches on for this hostel's controller. Empty until the superadmin turns one on. */
  actions: string[];
};

export type LogEntry = {
  id: number;
  at: string;
  kind: string;
  hostel: string | null;
  action: string;
  target: string | null;
  result: "ok" | "failed" | "info";
};

export type Dashboard = {
  success: true;
  hostels: HostelCard[];
  attention: { kind: "controller_down"; hostelId: string; hostel: string; since: string | null }[];
  recent: LogEntry[];
};

// ── The network (backend/app/routers/operations_network.py) ─────────────────

/** A device on the hostel's network. `people` is set for access points only. */
export type NetworkDevice = {
  mac: string;
  name: string;
  kind: "access_point" | "switch" | "router" | "other";
  model: string;
  online: boolean;
  offlineSince: string | null;
  people: number | null;
};

/** A phone or laptop online now. */
export type Person = {
  mac: string;
  name: string;
  accessPoint: string | null;
  wireless: boolean;
  signal: "strong" | "fair" | "weak" | null;
  onForSeconds: number | null;
  usedBytes: number;
};

export type BlockedPerson = { mac: string; name: string; lastSeen: string | null };

export type WifiNetwork = { id: string; name: string; enabled: boolean; guest: boolean };

export type InternetLine = {
  name: string;
  connected: boolean;
  downMbps: number | null;
  upMbps: number | null;
  latencyMs: number | null;
  provider: string | null;
};

/** Each part is there only when its switch is on: `ssid` for networks, `wan` for the internet. */
export type NetworkAnswer = {
  success: true;
  networks?: WifiNetwork[];
  internet?: { routerOnline: boolean; lines: InternetLine[] } | null;
};

/**
 * One controller on Home's overview (GET /api/operations/overview): only
 * controllers with the `devices` switch on. Hostels on one controller come as
 * one entry. `devices` is null while the controller is down (never old
 * numbers) or when it couldn't be read (`error` says why).
 */
export type OverviewController = {
  id: string;
  hostels: { id: string; name: string }[];
  state: ControllerState;
  since: string | null;
  devices: NetworkDevice[] | null;
  error: string | null;
};

export type Overview = { success: true; controllers: OverviewController[] };

export type CodeLookup =
  | { success: true; inUse: false; codeMask: string }
  | {
      success: true;
      inUse: true;
      codeMask: string;
      hostel: string;
      planName: string;
      status: "in_use" | "expired";
      dataUsedGb: number | null;
      dataRemainingGb: number | null;
      dataTotalGb: number | null;
      daysRemaining: number | null;
      purchasedAt: string | null;
    };

export type OperatorReport = {
  id: number;
  hostel: string | null;
  title: string;
  body: string;
  createdAt: string;
  read: boolean;
};
