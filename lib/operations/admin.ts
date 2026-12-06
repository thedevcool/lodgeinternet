/**
 * What the superadmin's Operators pages get from the backend
 * (backend/app/routers/admin_operators.py), and the one helper that reads it.
 * The requests themselves go through `adminFetch` (lib/apiClient.ts), as
 * every admin page's do.
 */

import { adminFetch } from "@/lib/apiClient";

/** A controller an operator can be given, with the names of the hostels on it:
 * the operator looks after all of them (backend migration 0023). */
export type OperatorController = { id: string; name: string; hostels: string[] };

/** As the superadmin should read it: an invitation past its 3 days is "inviteExpired". */
export type OperatorStatus = "invited" | "inviteExpired" | "active" | "suspended";

export type AdminOperator = {
  id: number;
  email: string;
  name: string;
  username: string | null;
  status: OperatorStatus;
  controllers: OperatorController[];
  invitedAt: string | null;
  invitedBy: string | null;
  inviteExpiresAt: string | null;
  acceptedAt: string | null;
  lastSeenAt: string | null;
};

export type OperatorKpis = {
  total: number;
  active: number;
  invited: number;
  inviteExpired: number;
  suspended: number;
  controllersDown: number;
  outagesThisWeek: number;
  unreadReports: number;
  actionsToday: number;
};

export type OperatorsList = {
  operators: AdminOperator[];
  kpis: OperatorKpis;
  /** Every controller, for the picker. */
  controllers: OperatorController[];
};

/** "Ayoni (Ayoni, Olanla) · Sam (Sam Hostel)": an operator's controllers and
 * the hostels that come with them. */
export function scopeWords(controllers: OperatorController[]): string {
  return controllers
    .map((c) => (c.hostels.length ? `${c.name} (${c.hostels.join(", ")})` : `${c.name} (no hostels yet)`))
    .join(" · ");
}

export type ActivityEntry = {
  id: number;
  at: string;
  kind: "action" | "outage" | "admin" | "system";
  actor: string;
  operatorId: number | null;
  operatorName: string | null;
  hostel: string | null;
  controllerId: string | null;
  action: string;
  target: string | null;
  result: "ok" | "failed" | "info";
  errorCode: string | null;
  detail: Record<string, unknown> | null;
};

export type OperatorDetail = { operator: AdminOperator; recent: ActivityEntry[]; actionsLast30Days: number };

export type PeriodKey = "day" | "week" | "month" | "year";

export type OutageFigures = {
  outages: number;
  downtimeSeconds: number;
  recovered: number;
  averageRecoverySeconds: number | null;
  longestRecoverySeconds: number | null;
  uptimePercent: number;
};

export type OutagesReport = {
  generatedAt: string;
  periods: { key: PeriodKey; label: string; start: string; end: string }[];
  overall: Record<PeriodKey, OutageFigures>;
  downNow: number;
  controllers: {
    id: string;
    name: string;
    state: "up" | "down" | "unknown";
    since: string | null;
    checkedAt: string | null;
    periods: Record<PeriodKey, OutageFigures>;
  }[];
  outages: {
    id: number;
    controllerId: string;
    controllerName: string;
    startedAt: string;
    endedAt: string | null;
    durationSeconds: number | null;
    detectedBy: string;
    lastError: string | null;
  }[];
  nextBefore: number | null;
};

export type SelfReport = {
  id: number;
  operatorId: number;
  operatorName: string | null;
  hostel: string | null;
  title: string;
  body: string;
  createdAt: string;
  readAt: string | null;
  readBy: string | null;
};

/** Call an Operators route and return its JSON, or throw with the backend's own message. */
export async function adminOps<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body) headers.set("Content-Type", "application/json");
  let response: Response;
  try {
    response = await adminFetch(path, { ...init, headers });
  } catch {
    throw new Error("Can't reach the server. Check your connection and try again.");
  }
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof body?.error === "string" && body.error ? body.error : "Something went wrong. Try again.");
  return body as T;
}
