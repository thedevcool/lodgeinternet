"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ChevronLeft } from "lucide-react";
import ProtectedRoute from "@/components/admin/ProtectedRoute";
import { AdminPage, EmptyState, Panel } from "@/components/admin/ui";
import { sinceWords } from "@/lib/operations/format";
import { nairaFromKobo, readPayments, type GatewayRow } from "@/lib/paymentProcessor";

/**
 * /admin/payment-processor/gateways — each connected gateway: which keys are
 * set (never the keys), whether it answered just now, its balances, its last
 * payment and webhook, and which slots it fills (backend:
 * GET /api/admin/payments/gateways). Superadmin only (P6).
 *
 * The health line is information only. It never switches anything.
 */

export default function GatewaysPage() {
  const [gateways, setGateways] = useState<GatewayRow[] | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setError("");
    try {
      const data = await readPayments<{ gateways: GatewayRow[] }>("/api/admin/payments/gateways");
      setGateways(data.gateways);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Try again.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <ProtectedRoute requireSuperAdmin>
      <AdminPage
        eyebrow="PAYMENT PROCESSOR"
        title="Gateways"
        width="narrow"
        actions={
          <Link href="/admin/payment-processor" className="glass-button">
            <ChevronLeft size={16} aria-hidden /> Payment processor
          </Link>
        }
      >
        {error && !gateways ? (
          <Panel>
            <EmptyState title="Couldn't reach the gateways">
              <p>{error}</p>
              <button type="button" className="glass-button mt-3" onClick={() => void load()}>
                Try again
              </button>
            </EmptyState>
          </Panel>
        ) : !gateways ? (
          <div role="status" aria-busy aria-label="Loading" className="space-y-4">
            <div className="ui-skeleton h-72 rounded-[22px]" />
          </div>
        ) : gateways.length === 0 ? (
          <Panel>
            <EmptyState title="No gateway is connected." />
          </Panel>
        ) : (
          <>
            {gateways.map((gateway) => (
              <GatewayCard key={gateway.key} gateway={gateway} />
            ))}
            <p className="px-1 text-sm text-slate-500">
              Keys are set on the server, never on this page. The health line is information only: it never switches a
              gateway on or off.
            </p>
          </>
        )}
      </AdminPage>
    </ProtectedRoute>
  );
}

// ── One gateway ──────────────────────────────────────────────────────────────

function Health({ gateway }: { gateway: GatewayRow }) {
  if (gateway.answering === true) return <span className="status-chip text-xs">Answering</span>;
  if (gateway.answering === false) return <span className="rounded-full bg-rose-100 px-2.5 py-1 text-xs font-semibold text-rose-700">Not answering</span>;
  return <span className="slate-chip text-xs">Not asked</span>;
}

function keysWords(gateway: GatewayRow): string {
  const set = gateway.accounts.filter((account) => account.keySet);
  if (set.length === 0) return "Not set";
  if (set.length === gateway.accounts.length) return gateway.accounts.length > 1 ? "Set for all" : "Set";
  return `Set for ${set.map((account) => account.label).join(", ")}`;
}

function GatewayCard({ gateway }: { gateway: GatewayRow }) {
  const lastPayment = sinceWords(gateway.lastPaymentAt);
  const lastWebhook = sinceWords(gateway.lastEventAt);
  const rows: [string, string][] = [
    ["Keys", keysWords(gateway)],
    ["Last payment", lastPayment ? `${lastPayment} ago` : "None yet"],
    ["Last webhook", lastWebhook ? `${lastWebhook} ago` : "None yet"],
    ...gateway.balances.map((balance): [string, string] => [`Available · ${balance.label}`, nairaFromKobo(balance.availableKobo)]),
  ];

  return (
    <section className="glass-panel space-y-3" aria-label={gateway.label}>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold text-slate-900">{gateway.label}</h2>
          <p className="text-sm text-slate-500">{gateway.accounts.map((account) => account.label).join(" and ")}</p>
        </div>
        <Health gateway={gateway} />
      </div>
      {gateway.problem && <p className="text-sm text-rose-700">{gateway.problem}</p>}
      <dl className="overflow-hidden rounded-2xl bg-white/60">
        {rows.map(([label, value]) => (
          <div key={label} className="flex min-h-[40px] items-center gap-3 border-b border-slate-900/5 px-3 last:border-b-0">
            <dt className="flex-1 text-sm text-slate-500">{label}</dt>
            <dd className="text-right text-sm font-semibold text-slate-900">{value}</dd>
          </div>
        ))}
      </dl>
      {gateway.uses.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label="Handles">
          {gateway.uses.map((use) => (
            <li
              key={`${use.feature}:${use.role}`}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${use.status === "on" ? "bg-blue-600/10 text-blue-700" : "bg-slate-100 text-slate-500"}`}
            >
              {use.featureLabel} · {use.roleLabel.toLowerCase()}
              {use.status === "on" ? "" : " (off)"}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
