/**
 * Admin › Payment processor: the shapes the backend sends
 * (backend: app/routers/admin_payments.py) and the two things the pages need
 * to show them: reading a route, and naira from kobo.
 *
 * The backend is the source of every word and number here (P1): feature
 * names, gateway names, ways to pay, the history's before and after. The pages
 * only lay them out. Step 2 of docs/payment-processor-plan.md: read-only.
 * Editing arrives with routing (step 4).
 */

import { adminFetch } from "./apiClient";

// ── Shapes ───────────────────────────────────────────────────────────────────

export type Method = { key: string; label: string };

export type Slot = {
  role: "main" | "sub" | "fallback";
  roleLabel: string;
  gateway: string;
  gatewayLabel: string;
  status: "on" | "off";
  methods: Method[];
};

export type FeatureRow = {
  key: string;
  label: string;
  description: string;
  /** Null when no connected gateway offers the feature yet (cash deposit). */
  status: "on" | "off" | null;
  slots: Slot[];
};

export type Processor = {
  features: FeatureRow[];
  figures: {
    paidToday: number;
    paidTodayByGateway: { gateway: string; label: string; count: number }[];
    toCheck: number;
    lastEventAt: string | null;
  };
};

export type GatewayRow = {
  key: string;
  label: string;
  accounts: { account: string; label: string; keySet: boolean }[];
  /** Null when it wasn't asked: no key is set. */
  answering: boolean | null;
  problem: string | null;
  checkedAt: string | null;
  balances: { account: string; label: string; currency: string; availableKobo: number }[];
  lastPaymentAt: string | null;
  lastEventAt: string | null;
  uses: { feature: string; featureLabel: string; role: Slot["role"]; roleLabel: string; status: Slot["status"] }[];
};

export type Change = {
  id: number;
  at: string | null;
  actor: string;
  feature: string;
  featureLabel: string;
  beforeText: string;
  afterText: string;
  reason: string;
};

export type Flag = {
  id: number;
  foundAt: string | null;
  gateway: string;
  gatewayLabel: string;
  kind: "missing" | "duplicate" | "wrong_amount";
  kindLabel: string;
  gatewayReference: string;
  expectedKobo: number | null;
  receivedKobo: number | null;
};

// ── Reading ──────────────────────────────────────────────────────────────────

/** GET one of the payment processor's routes; throws the backend's own message. */
export async function readPayments<T>(path: string): Promise<T> {
  const res = await adminFetch(path);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Could not load the payment setup. Try again.");
  return data as T;
}

// ── Words ────────────────────────────────────────────────────────────────────

/** Kobo as naira, at the last moment (P3): 4128000 → "₦41,280", 659680 → "₦6,596.80". */
export function nairaFromKobo(kobo: number | null | undefined): string {
  if (kobo === null || kobo === undefined || !Number.isFinite(kobo)) return "";
  const whole = kobo % 100 === 0;
  const naira = (kobo / 100).toLocaleString("en-NG", {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  });
  return `₦${naira}`;
}
